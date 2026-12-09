/**
 * GridCN HUC12 — Interactive Google-Map Web Demo Controller
 */

const GOOGLE_TILES = {
  hybrid: L.tileLayer("https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}", {
    maxZoom: 20,
    attribution: "Map data &copy; Google",
  }),
  satellite: L.tileLayer("https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}", {
    maxZoom: 20,
    attribution: "Map data &copy; Google",
  }),
  terrain: L.tileLayer("https://mt1.google.com/vt/lyrs=p&x={x}&y={y}&z={z}", {
    maxZoom: 20,
    attribution: "Map data &copy; Google",
  }),
  roadmap: L.tileLayer("https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}", {
    maxZoom: 20,
    attribution: "Map data &copy; Google",
  }),
};

const STATE = {
  data: null,
  activeHucId: null,
  decoded: {}, // hucId -> { cn, hsg, nlcd, clearcut }
  drawnPolygons: [], // array of Leaflet L.Polygon (WGS84 rings)
  isDrawing: false,
  drawPoints: [],
  drawPreviewLayer: null,
  lastResult: null,
};

let map, activeBasemap, hucLayer, clearcutLayer, drawnLayerGroup, rasterOverlay, chartInstance;

// Web Mercator projection helper (WGS84 lat/lon -> EPSG:3857 meters)
function latLngTo3857(lat, lng) {
  const x = (lng * 20037508.34) / 180.0;
  let y = Math.log(Math.tan(((90.0 + lat) * Math.PI) / 360.0)) / (Math.PI / 180.0);
  y = (y * 20037508.34) / 180.0;
  return [x, y];
}

// Ray-casting point-in-polygon in 2D
function pointInRing(px, py, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// Build combined scenario mask (commercial clearcut + user-drawn polygons)
function buildCombinedScenarioMask(hucMeta, arrays) {
  const n = arrays.cn.length;
  const mask = new Uint8Array(n);
  const useClearcut = document.getElementById("chkClearcut").checked;

  if (useClearcut && arrays.clearcut) {
    for (let i = 0; i < n; i++) {
      if (arrays.clearcut[i] === 1) mask[i] = 1;
    }
  }

  if (STATE.drawnPolygons.length > 0) {
    const [left, bottom, right, top] = hucMeta.bounds_3857;
    const w = hucMeta.width;
    const h = hucMeta.height;
    const dx = (right - left) / w;
    const dy = (top - bottom) / h;

    const rings3857 = STATE.drawnPolygons.map((poly) =>
      poly.getLatLngs()[0].map((ll) => latLngTo3857(ll.lat, ll.lng))
    );

    for (let r = 0; r < h; r++) {
      const py = top - (r + 0.5) * dy;
      const rowOff = r * w;
      for (let c = 0; c < w; c++) {
        const idx = rowOff + c;
        if (arrays.cn[idx] === 0 || mask[idx] === 1) continue;
        const px = left + (c + 0.5) * dx;
        for (let p = 0; p < rings3857.length; p++) {
          if (pointInRing(px, py, rings3857[p])) {
            mask[idx] = 1;
            break;
          }
        }
      }
    }
  }
  return mask;
}

// Color helpers for raster overlays
function lerpColor(c1, c2, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * k),
    Math.round(c1[1] + (c2[1] - c1[1]) * k),
    Math.round(c1[2] + (c2[2] - c1[2]) * k),
  ];
}

function cnColor(cn) {
  // Viridis-like 30..100 ramp
  const t = Math.max(0, Math.min(1, (cn - 30) / 70));
  if (t < 0.33) return lerpColor([68, 1, 84], [49, 104, 142], t / 0.33);
  if (t < 0.66) return lerpColor([49, 104, 142], [53, 183, 121], (t - 0.33) / 0.33);
  return lerpColor([53, 183, 121], [253, 231, 37], (t - 0.66) / 0.34);
}

function deltaCnColor(d) {
  if (d === 0) return null; // transparent for unchanged pixels so satellite imagery shines through!
  if (d > 0) {
    const t = Math.min(1, d / 30);
    return lerpColor([254, 217, 118], [220, 38, 38], t);
  }
  const t = Math.min(1, Math.abs(d) / 30);
  return lerpColor([147, 197, 253], [29, 78, 216], t);
}

function peColor(pe, maxPe) {
  const t = maxPe > 0 ? Math.min(1, pe / maxPe) : 0;
  if (t < 0.5) return lerpColor([224, 242, 254], [14, 165, 233], t * 2);
  return lerpColor([14, 165, 233], [30, 58, 138], (t - 0.5) * 2);
}

const HSG_COLORS = {
  A: [34, 197, 94],
  B: [234, 179, 8],
  C: [249, 115, 22],
  D: [220, 38, 38],
};

const NLCD_COLORS = {
  11: [70, 107, 159],
  21: [222, 197, 197],
  22: [217, 146, 130],
  23: [235, 0, 0],
  24: [171, 0, 0],
  31: [179, 172, 159],
  41: [104, 171, 95],
  42: [28, 95, 44],
  43: [181, 197, 143],
  52: [204, 184, 121],
  71: [223, 223, 194],
  81: [220, 217, 57],
  82: [171, 108, 40],
  90: [184, 217, 235],
  95: [108, 159, 184],
};

function renderRasterOverlay(hucMeta, arrays, scen, runoffMod) {
  if (rasterOverlay) {
    map.removeLayer(rasterOverlay);
    rasterOverlay = null;
  }
  const mode = document.getElementById("overlaySelect").value;
  const opacity = Number(document.getElementById("opacitySlider").value) / 100.0;
  updateLegend(mode, runoffMod);

  if (mode === "none") return;

  const w = hucMeta.width;
  const h = hucMeta.height;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(w, h);
  const px = img.data;

  let maxPe = 1.0;
  if (mode === "scenario_pe") {
    for (let cn = 1; cn <= 100; cn++) {
      if (runoffMod.finalPeByCn[cn] > maxPe) maxPe = runoffMod.finalPeByCn[cn];
    }
  }

  for (let i = 0; i < arrays.cn.length; i++) {
    const base = arrays.cn[i];
    if (base === 0 || base > 100) continue;

    let rgb = null;
    if (mode === "baseline_cn") {
      rgb = cnColor(base);
    } else if (mode === "delta_cn") {
      const d = scen.modifiedCn[i] - base;
      rgb = deltaCnColor(d);
    } else if (mode === "scenario_pe") {
      const pe = runoffMod.finalPeByCn[scen.modifiedCn[i]];
      rgb = peColor(pe, maxPe);
    } else if (mode === "hsg") {
      const letter = HYSOG_TO_LETTER[arrays.hsg[i]];
      rgb = HSG_COLORS[letter] || [148, 163, 184];
    } else if (mode === "nlcd" && arrays.nlcd) {
      rgb = NLCD_COLORS[arrays.nlcd[i]] || [148, 163, 184];
    }

    if (rgb) {
      const p4 = i * 4;
      px[p4] = rgb[0];
      px[p4 + 1] = rgb[1];
      px[p4 + 2] = rgb[2];
      px[p4 + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  rasterOverlay = L.imageOverlay(canvas.toDataURL(), hucMeta.bounds_wgs84, {
    opacity,
    interactive: false,
  }).addTo(map);
}

function updateLegend(mode, runoffMod) {
  const el = document.getElementById("mapLegend");
  if (mode === "none") {
    el.classList.add("hidden");
    return;
  }
  el.classList.remove("hidden");

  if (mode === "delta_cn") {
    el.innerHTML = `
      <div class="legend-title">Scenario ΔCN (Modified − Baseline)</div>
      <div class="legend-bar" style="background:linear-gradient(90deg,#1d4ed8,#93c5fd 48%,#fed976 52%,#dc2626)"></div>
      <div class="legend-ticks"><span>−30 (Lower)</span><span>0 (Clear)</span><span>+30 (Higher)</span></div>
    `;
  } else if (mode === "baseline_cn") {
    el.innerHTML = `
      <div class="legend-title">Baseline Curve Number (CN)</div>
      <div class="legend-bar" style="background:linear-gradient(90deg,#440154,#31688e,#35b779,#fde725)"></div>
      <div class="legend-ticks"><span>30 (Low)</span><span>65</span><span>100 (Water/Imp)</span></div>
    `;
  } else if (mode === "scenario_pe") {
    let maxPe = 0;
    for (let cn = 1; cn <= 100; cn++) if (runoffMod.finalPeByCn[cn] > maxPe) maxPe = runoffMod.finalPeByCn[cn];
    el.innerHTML = `
      <div class="legend-title">Per-Cell Excess Runoff Pe (mm)</div>
      <div class="legend-bar" style="background:linear-gradient(90deg,#e0f2fe,#0ea5e9,#1e3a8a)"></div>
      <div class="legend-ticks"><span>0 mm</span><span>${(maxPe / 2).toFixed(0)} mm</span><span>${maxPe.toFixed(0)} mm</span></div>
    `;
  } else if (mode === "hsg") {
    el.innerHTML = `
      <div class="legend-title">Hydrologic Soil Group (HYSOG)</div>
      <div class="legend-swatches">
        <div class="legend-swatch"><span class="swatch-box" style="background:#22c55e"></span>A (Low runoff)</div>
        <div class="legend-swatch"><span class="swatch-box" style="background:#eab308"></span>B (Moderate)</div>
        <div class="legend-swatch"><span class="swatch-box" style="background:#f97316"></span>C (Mod-High)</div>
        <div class="legend-swatch"><span class="swatch-box" style="background:#dc2626"></span>D (High runoff)</div>
      </div>
    `;
  } else if (mode === "nlcd") {
    el.innerHTML = `
      <div class="legend-title">NLCD 2021 Land Cover</div>
      <div class="legend-swatches">
        <div class="legend-swatch"><span class="swatch-box" style="background:#1c5f2c"></span>Evergreen Forest</div>
        <div class="legend-swatch"><span class="swatch-box" style="background:#ccb879"></span>Shrub / Scrub</div>
        <div class="legend-swatch"><span class="swatch-box" style="background:#b3ac9f"></span>Barren</div>
        <div class="legend-swatch"><span class="swatch-box" style="background:#d99282"></span>Developed</div>
      </div>
    `;
  }
}

function getDecodedHuc(hucId) {
  if (!STATE.decoded[hucId]) {
    const rec = STATE.data.huc12s[hucId];
    STATE.decoded[hucId] = {
      cn: decodeBase64Uint8(rec.cn_b64),
      hsg: decodeBase64Uint8(rec.hsg_b64),
      nlcd: decodeBase64Uint8(rec.nlcd_b64),
      clearcut: decodeBase64Uint8(rec.clearcut_b64),
    };
  }
  return STATE.decoded[hucId];
}

function runSimulation() {
  if (!STATE.data || !STATE.activeHucId) return;
  const t0 = performance.now();

  const hucMeta = STATE.data.huc12s[STATE.activeHucId];
  const arrays = getDecodedHuc(STATE.activeHucId);

  const stormType = document.getElementById("stormTypeSelect").value;
  const totalRainMm = Number(document.getElementById("rainSlider").value);
  const amc = document.getElementById("amcSelect").value;
  const iaRatio = Number(document.getElementById("iaSelect").value);
  const lagMethod = document.getElementById("lagSelect").value;
  const targetNlcd = Number(document.getElementById("targetNlcdSelect").value);
  const onlyForest = document.getElementById("chkOnlyForest").checked;

  // 1. Apply soil-aware land-use change scenario
  const scenarioMask = buildCombinedScenarioMask(hucMeta, arrays);
  const scen = applySoilAwareScenario({
    baselineCn: arrays.cn,
    hsgGrid: arrays.hsg,
    nlcdGrid: arrays.nlcd,
    scenarioMask,
    targetNlcdCode: targetNlcd,
    cnLookup: STATE.data.cn_lookup,
    onlyForest,
  });

  // 2. Build 24-hr NRCS design storm (30-min intervals, 5-min internal dt)
  const storm = buildNrcsDesignStorm24h(totalRainMm, stormType, 1800);

  // 3. Per-cell Weighted-Q SCS runoff
  const rBase = scsRunoffVolumeGrid({
    timeIncrementS: storm.timeIncrementS,
    rainDepth: storm.rainDepth,
    cnGrid: arrays.cn,
    cellAreaM2: hucMeta.cell_area_m2,
    dtS: 300,
    iaRatio,
    amc,
  });
  const rMod = scsRunoffVolumeGrid({
    timeIncrementS: storm.timeIncrementS,
    rainDepth: storm.rainDepth,
    cnGrid: scen.modifiedCn,
    cellAreaM2: hucMeta.cell_area_m2,
    dtS: 300,
    iaRatio,
    amc,
  });

  // 4. Lag time & full 33-point NRCS Unit Hydrograph convolution
  let lagBaseS, lagModS;
  if (lagMethod === "nrcs_cn") {
    lagBaseS = nrcsWatershedLagCn(hucMeta.flowpath_km, scen.meanCnBase, hucMeta.slope_mkm);
    lagModS = nrcsWatershedLagCn(hucMeta.flowpath_km, scen.meanCnMod, hucMeta.slope_mkm);
  } else {
    const tcS = kirpichTc(hucMeta.flowpath_km, hucMeta.slope_mkm);
    lagBaseS = 0.6 * tcS;
    lagModS = lagBaseS;
  }

  const hBase = scsUnitHydrograph(rBase, lagBaseS);
  const hMod = scsUnitHydrograph(rMod, lagModS);

  const elapsedMs = performance.now() - t0;
  STATE.lastResult = {
    hucMeta,
    arrays,
    scen,
    storm,
    rBase,
    rMod,
    hBase,
    hMod,
    params: { stormType, totalRainMm, amc, iaRatio, lagMethod, targetNlcd, onlyForest },
  };

  renderRasterOverlay(hucMeta, arrays, scen, rMod);
  updateDashboard(STATE.lastResult, elapsedMs);
}

function fmtDeltaSpan(val, suffix = "%") {
  if (Math.abs(val) < 0.05) return `<span class="delta-flat">0.0${suffix}</span>`;
  const cls = val > 0 ? "delta-up" : "delta-down";
  const sign = val > 0 ? "+" : "";
  return `<span class="${cls}">${sign}${val.toFixed(1)}${suffix}</span>`;
}

function updateDashboard(res, elapsedMs) {
  const { hucMeta, scen, storm, rBase, rMod, hBase, hMod } = res;

  document.getElementById("computeTimeBadge").textContent = `Computed in ${elapsedMs.toFixed(1)} ms`;

  const dPeakPct = hBase.peakFlow > 0 ? ((hMod.peakFlow - hBase.peakFlow) / hBase.peakFlow) * 100 : 0;
  const dVolPct = rBase.totalVolumeM3 > 0 ? ((rMod.totalVolumeM3 - rBase.totalVolumeM3) / rBase.totalVolumeM3) * 100 : 0;
  const dCn = scen.meanCnMod - scen.meanCnBase;
  const dTpMin = (hMod.peakTimeS - hBase.peakTimeS) / 60.0;
  const modAreaKm2 = (scen.modCount * hucMeta.cell_area_m2) / 1e6;

  // Weighted-Q vs Composite CN difference on baseline
  const wqGainPct =
    rBase.compositeDepthMm > 0
      ? ((rBase.meanDepthMm - rBase.compositeDepthMm) / rBase.compositeDepthMm) * 100
      : 0;

  document.getElementById("kpiPeak").innerHTML = `${hBase.peakFlow.toFixed(1)} → ${hMod.peakFlow.toFixed(1)} <small>m³/s</small>`;
  document.getElementById("kpiPeakSub").innerHTML = `Change: ${fmtDeltaSpan(dPeakPct)} (${(hMod.peakFlow - hBase.peakFlow >= 0 ? "+" : "")}${(hMod.peakFlow - hBase.peakFlow).toFixed(2)} m³/s)`;

  document.getElementById("kpiRunoff").innerHTML = `${rBase.meanDepthMm.toFixed(1)} → ${rMod.meanDepthMm.toFixed(1)} <small>mm</small>`;
  document.getElementById("kpiRunoffSub").innerHTML = `Vol: ${(rMod.totalVolumeM3 / 1e6).toFixed(2)}M m³ (${fmtDeltaSpan(dVolPct)})`;

  document.getElementById("kpiCn").innerHTML = `${scen.meanCnBase.toFixed(2)} → ${scen.meanCnMod.toFixed(2)}`;
  document.getElementById("kpiCnSub").innerHTML = `ΔCN: ${fmtDeltaSpan(dCn, "")} • Lag: ${(hBase.lagTimeS / 3600).toFixed(2)}→${(hMod.lagTimeS / 3600).toFixed(2)} hr`;

  document.getElementById("kpiTp").innerHTML = `${(hBase.peakTimeS / 3600).toFixed(2)} → ${(hMod.peakTimeS / 3600).toFixed(2)} <small>hr</small>`;
  document.getElementById("kpiTpSub").innerHTML = `Timing shift: ${dTpMin >= 0 ? "+" : ""}${dTpMin.toFixed(0)} min`;

  document.getElementById("kpiModArea").innerHTML = `${modAreaKm2.toFixed(2)} <small>km²</small>`;
  document.getElementById("kpiModAreaSub").innerHTML = `${scen.percentModified.toFixed(1)}% of ${hucMeta.area_km2.toFixed(1)} km² basin`;

  document.getElementById("kpiWqDiff").innerHTML = `${rBase.meanDepthMm.toFixed(1)} vs ${rBase.compositeDepthMm.toFixed(1)} <small>mm</small>`;
  document.getElementById("kpiWqSub").innerHTML = `Weighted-Q captures ${wqGainPct >= 0 ? "+" : ""}${wqGainPct.toFixed(1)}% vs avg CN`;

  // Mass balance check
  const mbPct = rMod.totalVolumeM3 > 0 ? (hMod.totalVol / rMod.totalVolumeM3) * 100 : 100;
  document.getElementById("massBalanceBadge").textContent = `Mass Balance: ${mbPct.toFixed(2)}%`;
  document.getElementById("watershedMetaBadge").textContent =
    `HUC12 ${hucMeta.huc12_id} • L=${hucMeta.flowpath_km} km • Slope=${hucMeta.slope_mkm} m/km`;

  // Update HSG breakdown table
  const tbody = document.getElementById("hsgTableBody");
  const groups = [
    ["A (Low runoff)", "A"],
    ["B (Moderate)", "B"],
    ["C (Mod-High)", "C"],
    ["D (High / Undrained)", "D"],
  ];
  tbody.innerHTML = groups
    .map(([label, key]) => {
      const cnt = scen.hsgCounts[key] || 0;
      const area = (cnt * hucMeta.cell_area_m2) / 1e6;
      const cnAssigned = scen.targetRow[key] ?? scen.targetRow.default ?? "—";
      return `<tr>
        <td>${label}</td>
        <td><strong>${cnAssigned}</strong></td>
        <td>${area.toFixed(2)}</td>
        <td>${cnt.toLocaleString()}</td>
      </tr>`;
    })
    .join("");

  updateChart(storm, hBase, hMod);
}

function updateChart(storm, hBase, hMod) {
  // Sample onto 30-min (1800 s) display grid for crisp, responsive Chart.js rendering
  const stepS = 1800;
  const maxTimeS = Math.max(hBase.timesS[hBase.timesS.length - 1], hMod.timesS[hMod.timesS.length - 1], 24 * 3600);
  const nPts = Math.min(96, Math.ceil(maxTimeS / stepS) + 1); // up to 48 hours
  const labels = [];
  const qBaseArr = [];
  const qModArr = [];
  const rainArr = [];

  for (let i = 0; i < nPts; i++) {
    const tS = i * stepS;
    labels.push((tS / 3600).toFixed(1));
    const idxB = Math.round(tS / hBase.dtS);
    const idxM = Math.round(tS / hMod.dtS);
    qBaseArr.push(idxB < hBase.discharge.length ? Number(hBase.discharge[idxB].toFixed(2)) : 0);
    qModArr.push(idxM < hMod.discharge.length ? Number(hMod.discharge[idxM].toFixed(2)) : 0);
    rainArr.push(i < storm.rainDepth.length ? Number(storm.rainDepth[i].toFixed(2)) : 0);
  }

  const maxRain = Math.max(5, ...rainArr);

  if (chartInstance) {
    chartInstance.data.labels = labels;
    chartInstance.data.datasets[0].data = qBaseArr;
    chartInstance.data.datasets[1].data = qModArr;
    chartInstance.data.datasets[2].data = rainArr;
    chartInstance.options.scales.yRain.max = maxRain * 3.5;
    chartInstance.update("none");
    return;
  }

  const ctx = document.getElementById("hydrographChart").getContext("2d");
  chartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Baseline Discharge (m³/s)",
          data: qBaseArr,
          borderColor: "#38bdf8",
          backgroundColor: "rgba(56, 189, 248, 0.12)",
          borderWidth: 2.2,
          pointRadius: 0,
          tension: 0.25,
          yAxisID: "yFlow",
          order: 2,
        },
        {
          label: "Scenario Discharge (m³/s)",
          data: qModArr,
          borderColor: "#f87171",
          backgroundColor: "rgba(248, 113, 113, 0.18)",
          borderWidth: 2.4,
          borderDash: [6, 4],
          pointRadius: 0,
          fill: "-1",
          tension: 0.25,
          yAxisID: "yFlow",
          order: 1,
        },
        {
          type: "bar",
          label: "Rainfall (mm / 30 min)",
          data: rainArr,
          backgroundColor: "rgba(96, 165, 250, 0.35)",
          borderColor: "rgba(96, 165, 250, 0.7)",
          borderWidth: 1,
          yAxisID: "yRain",
          order: 3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { labels: { color: "#cbd5e1", font: { size: 11 } } },
        tooltip: {
          backgroundColor: "#0f172a",
          borderColor: "#334155",
          borderWidth: 1,
          titleColor: "#f1f5f9",
          bodyColor: "#cbd5e1",
          callbacks: {
            title: (items) => `Time: ${items[0].label} hr`,
          },
        },
      },
      scales: {
        x: {
          title: { display: true, text: "Time (hours)", color: "#94a3b8", font: { size: 11 } },
          ticks: { color: "#94a3b8", maxTicksLimit: 10 },
          grid: { color: "rgba(51,65,85,0.4)" },
        },
        yFlow: {
          position: "left",
          beginAtZero: true,
          title: { display: true, text: "Discharge (m³/s)", color: "#cbd5e1", font: { size: 11 } },
          ticks: { color: "#cbd5e1" },
          grid: { color: "rgba(51,65,85,0.4)" },
        },
        yRain: {
          position: "right",
          reverse: true,
          beginAtZero: true,
          max: maxRain * 3.5,
          title: { display: true, text: "Rainfall (mm)", color: "#60a5fa", font: { size: 11 } },
          ticks: { color: "#60a5fa" },
          grid: { drawOnChartArea: false },
        },
      },
    },
  });
}

// Click ANYWHERE inside the active HUC12 to inspect exact pixel hydrology!
function handleMapClick(e) {
  if (STATE.isDrawing) {
    STATE.drawPoints.push(e.latlng);
    updateDrawPreview();
    return;
  }

  if (!STATE.lastResult) return;
  const { hucMeta, arrays, scen, params } = STATE.lastResult;
  const [left, bottom, right, top] = hucMeta.bounds_3857;
  const [px, py] = latLngTo3857(e.latlng.lat, e.latlng.lng);

  const col = Math.floor(((px - left) / (right - left)) * hucMeta.width);
  const row = Math.floor(((top - py) / (top - bottom)) * hucMeta.height);

  if (row < 0 || row >= hucMeta.height || col < 0 || col >= hucMeta.width) return;
  const idx = row * hucMeta.width + col;
  const baseCn = arrays.cn[idx];
  if (baseCn === 0 || baseCn > 100) return;

  const modCn = scen.modifiedCn[idx];
  const hsgCode = arrays.hsg[idx];
  const hsgLetter = HYSOG_TO_LETTER[hsgCode] || "Unknown";
  const nlcdCode = arrays.nlcd ? arrays.nlcd[idx] : 0;
  const nlcdName = NLCD_LABELS[nlcdCode] || `Code ${nlcdCode}`;
  const isMod = scen.appliedMask[idx] === 1;

  const baseDet = computePixelRunoffDetails(baseCn, params.totalRainMm, params.iaRatio, params.amc);
  const modDet = computePixelRunoffDetails(modCn, params.totalRainMm, params.iaRatio, params.amc);
  const dPe = modDet.peMm - baseDet.peMm;

  const html = `
    <div class="pixel-popup">
      <h3>Pixel Inspector — ${hucMeta.name}</h3>
      <table>
        <tr><td>Location</td><td>${e.latlng.lat.toFixed(4)}°N, ${e.latlng.lng.toFixed(4)}°W</td></tr>
        <tr><td>NLCD Land Cover</td><td>${nlcdCode} — ${nlcdName}</td></tr>
        <tr><td>Soil Group (HSG)</td><td>Group ${hsgLetter} (HYSOG ${hsgCode})</td></tr>
        <tr><td>Baseline → Scenario CN</td><td>${baseCn} → ${modCn} (${modCn - baseCn >= 0 ? "+" : ""}${modCn - baseCn})</td></tr>
        <tr><td>Status</td><td>${isMod ? "Modified by Scenario" : "Unchanged"}</td></tr>
        <tr><td>Retention S (mod)</td><td>${modDet.sMm.toFixed(1)} mm (Ia = ${modDet.iaMm.toFixed(1)} mm)</td></tr>
        <tr><td>Cell Runoff Pe</td><td>${baseDet.peMm.toFixed(1)} → ${modDet.peMm.toFixed(1)} mm (${dPe >= 0 ? "+" : ""}${dPe.toFixed(1)})</td></tr>
      </table>
    </div>
  `;
  L.popup().setLatLng(e.latlng).setContent(html).openOn(map);
}

// Custom Polygon Drawing Controls
function updateDrawPreview() {
  if (STATE.drawPreviewLayer) map.removeLayer(STATE.drawPreviewLayer);
  if (STATE.drawPoints.length === 0) return;
  if (STATE.drawPoints.length >= 3) {
    STATE.drawPreviewLayer = L.polygon(STATE.drawPoints, {
      color: "#fbbf24",
      weight: 2,
      fillOpacity: 0.25,
      dashArray: "5,5",
    }).addTo(map);
  } else {
    STATE.drawPreviewLayer = L.polyline(STATE.drawPoints, { color: "#fbbf24", weight: 2 }).addTo(map);
  }
}

function startDrawing() {
  STATE.isDrawing = true;
  STATE.drawPoints = [];
  document.getElementById("btnDrawPolygon").classList.add("active");
  document.getElementById("drawBanner").classList.remove("hidden");
  map.getContainer().style.cursor = "crosshair";
}

function stopDrawing(save) {
  if (save && STATE.drawPoints.length >= 3) {
    const poly = L.polygon(STATE.drawPoints, {
      color: "#fbbf24",
      weight: 2.5,
      fillColor: "#f59e0b",
      fillOpacity: 0.18,
    }).addTo(drawnLayerGroup);
    STATE.drawnPolygons.push(poly);
    document.getElementById("btnClearDrawn").disabled = false;
  }
  STATE.isDrawing = false;
  STATE.drawPoints = [];
  if (STATE.drawPreviewLayer) {
    map.removeLayer(STATE.drawPreviewLayer);
    STATE.drawPreviewLayer = null;
  }
  document.getElementById("btnDrawPolygon").classList.remove("active");
  document.getElementById("drawBanner").classList.add("hidden");
  map.getContainer().style.cursor = "";
  if (save) runSimulation();
}

function selectHuc12(hucId, fitBounds = true) {
  map.closePopup();
  STATE.activeHucId = hucId;
  document.getElementById("hucSelect").value = hucId;
  styleHucLayer();
  if (fitBounds) {
    const rec = STATE.data.huc12s[hucId];
    map.fitBounds(rec.bounds_wgs84, { padding: [30, 30] });
  }
  runSimulation();
}

function styleHucLayer() {
  if (!hucLayer) return;
  hucLayer.eachLayer((layer) => {
    const id = layer.feature.properties.huc12_id;
    const isActive = id === STATE.activeHucId;
    layer.setStyle({
      color: isActive ? "#ffffff" : "#38bdf8",
      weight: isActive ? 3 : 1.5,
      fillColor: isActive ? "#ffffff" : "#0284c7",
      fillOpacity: isActive ? 0.03 : 0.08,
    });
    if (isActive) layer.bringToFront();
  });
}

// Export Helpers
function downloadText(filename, text, mime = "text/csv") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportHydrographCsv() {
  if (!STATE.lastResult) return;
  const { hucMeta, hBase, hMod } = STATE.lastResult;
  const n = Math.max(hBase.timesS.length, hMod.timesS.length);
  const lines = ["time_hr,baseline_m3_s,scenario_m3_s,delta_m3_s"];
  for (let i = 0; i < n; i++) {
    const tHr = ((i * hBase.dtS) / 3600).toFixed(4);
    const qb = i < hBase.discharge.length ? hBase.discharge[i] : 0;
    const qm = i < hMod.discharge.length ? hMod.discharge[i] : 0;
    lines.push(`${tHr},${qb.toFixed(4)},${qm.toFixed(4)},${(qm - qb).toFixed(4)}`);
  }
  downloadText(`GridCN_HUC12_${hucMeta.huc12_id}_hydrograph.csv`, lines.join("\n"));
}

function exportSummaryCsv() {
  if (!STATE.lastResult) return;
  const { hucMeta, scen, storm, rBase, rMod, hBase, hMod, params } = STATE.lastResult;
  const dPeakPct = hBase.peakFlow > 0 ? ((hMod.peakFlow - hBase.peakFlow) / hBase.peakFlow) * 100 : 0;
  const dVolPct = rBase.totalVolumeM3 > 0 ? ((rMod.totalVolumeM3 - rBase.totalVolumeM3) / rBase.totalVolumeM3) * 100 : 0;
  const header =
    "huc12_id,name,area_km2,storm,amc,ia_ratio,lag_method,cn_base,cn_mod,pct_modified,qp_base_m3_s,qp_mod_m3_s,delta_qp_pct,runoff_base_mm,runoff_mod_mm,delta_vol_pct";
  const row = [
    hucMeta.huc12_id,
    `"${hucMeta.name}"`,
    hucMeta.area_km2.toFixed(2),
    `"${storm.name}"`,
    params.amc,
    params.iaRatio,
    params.lagMethod,
    scen.meanCnBase.toFixed(2),
    scen.meanCnMod.toFixed(2),
    scen.percentModified.toFixed(2),
    hBase.peakFlow.toFixed(3),
    hMod.peakFlow.toFixed(3),
    dPeakPct.toFixed(2),
    rBase.meanDepthMm.toFixed(3),
    rMod.meanDepthMm.toFixed(3),
    dVolPct.toFixed(2),
  ].join(",");
  downloadText(`GridCN_HUC12_${hucMeta.huc12_id}_summary.csv`, `${header}\n${row}\n`);
}

function exportChartPng() {
  if (!chartInstance) return;
  const url = chartInstance.toBase64Image("image/png", 1.0);
  const a = document.createElement("a");
  a.href = url;
  a.download = `GridCN_HUC12_${STATE.activeHucId}_hydrograph.png`;
  a.click();
}

// Initialize Application
async function init() {
  map = L.map("map", { center: [47.95, -123.15], zoom: 11, zoomControl: true });
  activeBasemap = GOOGLE_TILES.hybrid.addTo(map);
  drawnLayerGroup = L.layerGroup().addTo(map);

  map.on("click", handleMapClick);
  map.on("dblclick", () => {
    if (STATE.isDrawing && STATE.drawPoints.length >= 3) stopDrawing(true);
  });

  const resp = await fetch("data/dungeness_huc12_data.json");
  STATE.data = await resp.json();

  // Populate HUC12 dropdown
  const hucSelect = document.getElementById("hucSelect");
  Object.values(STATE.data.huc12s).forEach((rec) => {
    const opt = document.createElement("option");
    opt.value = rec.huc12_id;
    opt.textContent = `${rec.huc12_id} — ${rec.name} (${rec.area_km2.toFixed(1)} km²)`;
    hucSelect.appendChild(opt);
  });

  // Add clickable HUC12 boundary polygons
  hucLayer = L.geoJSON(STATE.data.boundaries_geojson, {
    onEachFeature: (feature, layer) => {
      const p = feature.properties;
      layer.bindTooltip(`<strong>${p.name}</strong><br>HUC12 ${p.huc12_id} (${p.area_km2} km²)<br><em>Click to select</em>`, {
        sticky: true,
      });
      layer.on("click", (ev) => {
        if (STATE.isDrawing) {
          L.DomEvent.stopPropagation(ev);
          STATE.drawPoints.push(ev.latlng);
          updateDrawPreview();
          return;
        }
        if (p.huc12_id !== STATE.activeHucId) {
          L.DomEvent.stopPropagation(ev);
          selectHuc12(p.huc12_id, true);
        }
      });
    },
  }).addTo(map);

  // Add clickable Commercial Clearcut parcel layer
  clearcutLayer = L.geoJSON(STATE.data.clearcut_geojson, {
    style: { color: "#f59e0b", weight: 1.5, fillColor: "#f59e0b", fillOpacity: 0.12 },
    onEachFeature: (feature, layer) => {
      const p = feature.properties;
      layer.bindTooltip(`Commercial Forest Parcel #${p.id}<br>${p.acres} acres (${p.zoning})`, { sticky: true });
    },
  }).addTo(map);

  // Wire UI Events
  hucSelect.addEventListener("change", (e) => selectHuc12(e.target.value, true));
  document.getElementById("basemapSelect").addEventListener("change", (e) => {
    map.removeLayer(activeBasemap);
    activeBasemap = GOOGLE_TILES[e.target.value].addTo(map);
  });
  document.getElementById("overlaySelect").addEventListener("change", () => runSimulation());
  document.getElementById("opacitySlider").addEventListener("input", (e) => {
    document.getElementById("opacityVal").textContent = `${e.target.value}%`;
    if (rasterOverlay) rasterOverlay.setOpacity(Number(e.target.value) / 100.0);
  });
  document.getElementById("chkClearcut").addEventListener("change", (e) => {
    if (e.target.checked) clearcutLayer.addTo(map);
    else map.removeLayer(clearcutLayer);
    runSimulation();
  });
  ["targetNlcdSelect", "chkOnlyForest", "stormTypeSelect", "amcSelect", "iaSelect", "lagSelect"].forEach((id) =>
    document.getElementById(id).addEventListener("change", runSimulation)
  );
  document.getElementById("rainSlider").addEventListener("input", (e) => {
    document.getElementById("rainVal").textContent = `${e.target.value} mm`;
    runSimulation();
  });

  document.getElementById("btnDrawPolygon").addEventListener("click", () => {
    if (STATE.isDrawing) stopDrawing(false);
    else startDrawing();
  });
  document.getElementById("btnFinishDraw").addEventListener("click", () => stopDrawing(true));
  document.getElementById("btnCancelDraw").addEventListener("click", () => stopDrawing(false));
  document.getElementById("btnClearDrawn").addEventListener("click", () => {
    drawnLayerGroup.clearLayers();
    STATE.drawnPolygons = [];
    document.getElementById("btnClearDrawn").disabled = true;
    runSimulation();
  });

  document.getElementById("btnExportHydroCsv").addEventListener("click", exportHydrographCsv);
  document.getElementById("btnExportSummaryCsv").addEventListener("click", exportSummaryCsv);
  document.getElementById("btnExportChartPng").addEventListener("click", exportChartPng);

  // Load default HUC12 (171100200305 — Middle Dungeness, 43.7% clearcut overlap)
  selectHuc12(STATE.data.default_huc12, true);
}

init().catch((err) => {
  console.error(err);
  document.getElementById("computeTimeBadge").textContent = "Error loading data";
});
