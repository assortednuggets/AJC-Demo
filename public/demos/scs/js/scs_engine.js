/**
 * GridCN HUC12 — JavaScript Weighted-Q SCS Curve Number & NRCS Unit Hydrograph Engine
 * Exact 1:1 port of the verified Python engine (gridcn/runoff.py, routing.py, unit_hydrograph.py, storms.py, scenario.py).
 */

const KM_TO_FT = 3280.839895013123;

// Full 33-point NRCS Dimensionless Unit Hydrograph (NEH Part 630, Ch. 16, Table 16-1, PRF=484)
const NRCS_DUH_T = [
  0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0,
  1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.0,
  2.2, 2.4, 2.6, 2.8, 3.0, 3.2, 3.4, 3.6, 3.8, 4.0, 4.5, 5.0,
];
const NRCS_DUH_Q = [
  0.000, 0.030, 0.100, 0.190, 0.310, 0.470, 0.660, 0.820, 0.930, 0.990, 1.000,
  0.990, 0.930, 0.860, 0.780, 0.680, 0.560, 0.460, 0.390, 0.330, 0.280,
  0.207, 0.147, 0.107, 0.077, 0.055, 0.040, 0.029, 0.021, 0.015, 0.011, 0.005, 0.000,
];

// NRCS 24-hour cumulative rainfall fraction curves
const NRCS_24H_HOURS = [
  0.0, 2.0, 4.0, 6.0, 7.0, 8.0, 8.5, 9.0, 9.5, 10.0, 10.5, 11.0, 11.5,
  11.75, 12.0, 12.5, 13.0, 13.5, 14.0, 16.0, 20.0, 24.0,
];
const NRCS_24H_FRAC = {
  IA: [
    0.000, 0.050, 0.116, 0.206, 0.268, 0.425, 0.480, 0.520, 0.550, 0.577,
    0.601, 0.624, 0.645, 0.655, 0.664, 0.683, 0.701, 0.719, 0.736, 0.800,
    0.906, 1.000,
  ],
  I: [
    0.000, 0.035, 0.076, 0.125, 0.156, 0.194, 0.219, 0.254, 0.303, 0.515,
    0.583, 0.624, 0.654, 0.669, 0.682, 0.706, 0.727, 0.748, 0.767, 0.830,
    0.926, 1.000,
  ],
  II: [
    0.000, 0.022, 0.048, 0.080, 0.098, 0.120, 0.133, 0.147, 0.163, 0.181,
    0.204, 0.235, 0.283, 0.357, 0.663, 0.735, 0.772, 0.799, 0.820, 0.880,
    0.952, 1.000,
  ],
  III: [
    0.000, 0.020, 0.043, 0.072, 0.089, 0.115, 0.130, 0.148, 0.167, 0.189,
    0.216, 0.250, 0.298, 0.339, 0.500, 0.702, 0.751, 0.785, 0.811, 0.886,
    0.957, 1.000,
  ],
};

// HYSOG250m integer codes -> HSG letter (undrained default per TR-55)
const HYSOG_TO_LETTER = {
  1: "A", 2: "B", 3: "C", 4: "D",
  11: "D", 12: "D", 13: "D", 14: "D",
};
const HYSOG_TO_LETTER_DRAINED = {
  1: "A", 2: "B", 3: "C", 4: "D",
  11: "A", 12: "B", 13: "C", 14: "D",
};

const NLCD_LABELS = {
  11: "Open Water",
  12: "Perennial Ice/Snow",
  21: "Developed, Open Space",
  22: "Developed, Low Intensity",
  23: "Developed, Medium Intensity",
  24: "Developed, High Intensity",
  31: "Barren Land / Clearcut",
  41: "Deciduous Forest",
  42: "Evergreen Forest",
  43: "Mixed Forest",
  52: "Shrub / Scrub",
  71: "Grassland / Herbaceous",
  81: "Pasture / Hay",
  82: "Cultivated Crops",
  90: "Woody Wetlands",
  95: "Emergent Wetlands",
};

const FOREST_NLCD_SET = new Set([41, 42, 43]);

function decodeBase64Uint8(b64) {
  if (!b64) return null;
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

function interp1d(x, xp, fp) {
  if (x <= xp[0]) return fp[0];
  const last = xp.length - 1;
  if (x >= xp[last]) return fp[last];
  let lo = 0, hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xp[mid] <= x) lo = mid;
    else hi = mid;
  }
  const t = (x - xp[lo]) / (xp[hi] - xp[lo]);
  return fp[lo] + t * (fp[hi] - fp[lo]);
}

function adjustCnAmcValue(cn, amc) {
  if (amc === "II") return cn;
  if (amc === "I") return Math.min(100, Math.max(1, (4.2 * cn) / (10.0 - 0.058 * cn)));
  if (amc === "III") return Math.min(100, Math.max(1, (23.0 * cn) / (10.0 + 0.13 * cn)));
  return cn;
}

function buildNrcsDesignStorm24h(totalDepthMm, stormType = "IA", timeIncrementS = 1800) {
  const nSteps = Math.round((24 * 3600) / timeIncrementS);
  const fracTable = NRCS_24H_FRAC[stormType] || NRCS_24H_FRAC.IA;
  const rainDepth = new Float64Array(nSteps);
  let prevFrac = 0;
  for (let i = 0; i < nSteps; i++) {
    const hr = ((i + 1) * timeIncrementS) / 3600.0;
    const f = interp1d(hr, NRCS_24H_HOURS, fracTable);
    rainDepth[i] = Math.max(0, (f - prevFrac) * totalDepthMm);
    prevFrac = f;
  }
  return {
    name: `NRCS Type ${stormType} 24h (${totalDepthMm.toFixed(0)} mm)`,
    timeIncrementS,
    rainDepth,
    totalDepthMm,
  };
}

function kirpichTc(flowpathKm, slopeMkm) {
  const lengthFt = flowpathKm * KM_TO_FT;
  const slopeDimless = slopeMkm / 1000.0;
  const tcMin = 0.0078 * Math.pow(lengthFt, 0.77) * Math.pow(slopeDimless, -0.385);
  return tcMin * 60.0;
}

function nrcsWatershedLagCn(flowpathKm, meanCn, slopeMkm) {
  const lengthFt = flowpathKm * KM_TO_FT;
  const slopePct = slopeMkm / 10.0; // m/km -> %
  const sIn = 1000.0 / meanCn - 10.0;
  const lagHr = (Math.pow(lengthFt, 0.8) * Math.pow(sIn + 1.0, 0.7)) / (1900.0 * Math.sqrt(slopePct));
  return lagHr * 3600.0;
}

/**
 * Soil-aware land-use change scenario builder.
 */
function applySoilAwareScenario({
  baselineCn,
  hsgGrid,
  nlcdGrid,
  scenarioMask,
  targetNlcdCode,
  cnLookup,
  onlyForest = true,
  drainedDualSoils = false,
}) {
  const n = baselineCn.length;
  const modifiedCn = new Uint8Array(baselineCn);
  const appliedMask = new Uint8Array(n);
  const hsgMap = drainedDualSoils ? HYSOG_TO_LETTER_DRAINED : HYSOG_TO_LETTER;
  const targetRow = cnLookup[String(targetNlcdCode)] || {};
  const fallbackCn = targetRow.default ?? targetRow.C ?? 78;

  const hsgCounts = { A: 0, B: 0, C: 0, D: 0, fallback: 0 };
  let sumBase = 0, sumMod = 0, validCount = 0, modCount = 0;

  for (let i = 0; i < n; i++) {
    const base = baselineCn[i];
    if (base === 0 || base > 100) continue;
    validCount++;
    sumBase += base;

    let mod = base;
    if (scenarioMask[i] === 1) {
      const allow = !onlyForest || !nlcdGrid || FOREST_NLCD_SET.has(nlcdGrid[i]);
      if (allow) {
        const letter = hsgGrid ? hsgMap[hsgGrid[i]] : null;
        if (letter && targetRow[letter] !== undefined) {
          mod = targetRow[letter];
          hsgCounts[letter]++;
        } else {
          mod = fallbackCn;
          hsgCounts.fallback++;
        }
        modifiedCn[i] = mod;
        appliedMask[i] = 1;
        modCount++;
      }
    }
    sumMod += mod;
  }

  return {
    modifiedCn,
    appliedMask,
    validCount,
    modCount,
    meanCnBase: validCount > 0 ? sumBase / validCount : 0,
    meanCnMod: validCount > 0 ? sumMod / validCount : 0,
    percentModified: validCount > 0 ? (modCount / validCount) * 100.0 : 0,
    hsgCounts,
    targetRow,
  };
}

/**
 * Fast exact Weighted-Q SCS runoff computation using CN frequency histogram (exact equivalence to per-cell math!).
 * Because integer CN values are in 1..100, binning cells by CN gives identical float64 math to iterating all
 * 10,000+ pixels per step, while running 100x faster (~1 ms in the browser!).
 */
function scsRunoffVolumeGrid({
  timeIncrementS,
  rainDepth,
  cnGrid,
  cellAreaM2,
  dtS = 300.0,
  iaRatio = 0.20,
  amc = "II",
}) {
  // Build exact CN counts for valid cells (1..100)
  const cnCounts = new Uint32Array(101);
  let validCount = 0;
  let cnSum = 0;
  for (let i = 0; i < cnGrid.length; i++) {
    const v = cnGrid[i];
    if (v > 0 && v <= 100) {
      cnCounts[v]++;
      validCount++;
      cnSum += v;
    }
  }

  const substeps = Math.max(1, Math.round(timeIncrementS / dtS));
  const dtActual = timeIncrementS / substeps;
  const nFine = rainDepth.length * substeps;
  const timesS = new Float64Array(nFine);
  const incVolM3 = new Float64Array(nFine);

  // Precompute S and Ia for each unique CN present
  const activeCns = [];
  const activeCounts = [];
  const activeS = [];
  const activeIa = [];
  for (let cn = 1; cn <= 100; cn++) {
    if (cnCounts[cn] > 0) {
      const cnAdj = adjustCnAmcValue(cn, amc);
      const s = (25400.0 - 254.0 * cnAdj) / cnAdj;
      activeCns.push(cn);
      activeCounts.push(cnCounts[cn]);
      activeS.push(s);
      activeIa.push(iaRatio * s);
    }
  }

  const m = activeCns.length;
  const pePrev = new Float64Array(m);
  const depthToVol = cellAreaM2 / 1000.0;

  let cumRain = 0.0;
  let totalVol = 0.0;
  let k = 0;

  for (let c = 0; c < rainDepth.length; c++) {
    const dP = rainDepth[c] / substeps;
    for (let sIdx = 0; sIdx < substeps; sIdx++) {
      cumRain += dP;
      let stepDepthTimesCells = 0.0;
      if (cumRain > 0) {
        for (let j = 0; j < m; j++) {
          const ia = activeIa[j];
          if (cumRain > ia) {
            const pEff = cumRain - ia;
            const peCurr = (pEff * pEff) / (pEff + activeS[j]);
            stepDepthTimesCells += (peCurr - pePrev[j]) * activeCounts[j];
            pePrev[j] = peCurr;
          }
        }
      }
      const vol = stepDepthTimesCells * depthToVol;
      timesS[k] = k * dtActual;
      incVolM3[k] = vol;
      totalVol += vol;
      k++;
    }
  }

  const totalAreaM2 = validCount * cellAreaM2;
  const meanDepthMm = totalAreaM2 > 0 ? (totalVol / totalAreaM2) * 1000.0 : 0.0;

  // Also compute Composite-CN runoff depth for educational comparison
  const meanCn = validCount > 0 ? adjustCnAmcValue(cnSum / validCount, amc) : 70;
  const sComp = (25400.0 - 254.0 * meanCn) / meanCn;
  const iaComp = iaRatio * sComp;
  const compositeDepthMm = cumRain > iaComp ? Math.pow(cumRain - iaComp, 2) / (cumRain - iaComp + sComp) : 0.0;

  // Lookup final Pe per integer CN (for instant per-pixel runoff map rendering!)
  const finalPeByCn = new Float64Array(101);
  for (let j = 0; j < m; j++) finalPeByCn[activeCns[j]] = pePrev[j];

  return {
    timesS,
    dtS: dtActual,
    incVolM3,
    totalVolumeM3: totalVol,
    meanDepthMm,
    compositeDepthMm,
    validCount,
    areaKm2: totalAreaM2 / 1e6,
    finalPeByCn,
  };
}

/**
 * Full 33-point NRCS Dimensionless Unit Hydrograph convolution (exact mass conservation).
 */
function scsUnitHydrograph(runoff, lagTimeS) {
  const dtS = runoff.dtS;
  const tpS = 0.5 * dtS + lagTimeS;
  const tEnd = NRCS_DUH_T[NRCS_DUH_T.length - 1] * tpS;
  const nUh = Math.max(2, Math.ceil(tEnd / dtS) + 1);

  const qShape = new Float64Array(nUh);
  let sumQ = 0.0;
  for (let i = 0; i < nUh; i++) {
    const tr = (i * dtS) / tpS;
    const q = tr <= 5.0 ? interp1d(tr, NRCS_DUH_T, NRCS_DUH_Q) : 0.0;
    qShape[i] = q;
    sumQ += q;
  }
  const norm = sumQ * dtS;
  for (let i = 0; i < nUh; i++) qShape[i] /= norm;

  const incVol = runoff.incVolM3;
  const nIn = incVol.length;
  const nOut = nIn + nUh - 1;
  const discharge = new Float64Array(nOut);
  const timesS = new Float64Array(nOut);

  for (let i = 0; i < nIn; i++) {
    const v = incVol[i];
    if (v === 0) continue;
    for (let j = 0; j < nUh; j++) {
      discharge[i + j] += v * qShape[j];
    }
  }

  let peakFlow = 0.0, peakTimeS = 0.0, totalVol = 0.0;
  for (let i = 0; i < nOut; i++) {
    timesS[i] = i * dtS;
    const q = discharge[i];
    totalVol += q * dtS;
    if (q > peakFlow) {
      peakFlow = q;
      peakTimeS = timesS[i];
    }
  }

  return { timesS, discharge, dtS, lagTimeS, tpS, peakFlow, peakTimeS, totalVol };
}

/**
 * Compute per-cell S, Ia, and Pe for a single clicked pixel (for Map Pixel Inspector).
 */
function computePixelRunoffDetails(cnVal, totalRainMm, iaRatio, amc) {
  if (!cnVal || cnVal <= 0 || cnVal > 100) return { cnAdj: 0, sMm: 0, iaMm: 0, peMm: 0 };
  const cnAdj = adjustCnAmcValue(cnVal, amc);
  const sMm = (25400.0 - 254.0 * cnAdj) / cnAdj;
  const iaMm = iaRatio * sMm;
  const peMm = totalRainMm > iaMm ? Math.pow(totalRainMm - iaMm, 2) / (totalRainMm - iaMm + sMm) : 0.0;
  return { cnAdj, sMm, iaMm, peMm };
}

// Export for Node.js verification tests as well as browser globals
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    NLCD_LABELS,
    HYSOG_TO_LETTER,
    HYSOG_TO_LETTER_DRAINED,
    decodeBase64Uint8,
    adjustCnAmcValue,
    buildNrcsDesignStorm24h,
    kirpichTc,
    nrcsWatershedLagCn,
    applySoilAwareScenario,
    scsRunoffVolumeGrid,
    scsUnitHydrograph,
    computePixelRunoffDetails,
  };
}
