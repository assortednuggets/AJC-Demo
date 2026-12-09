/**
 * UK-LSTM Interactive Dashboard — Leaflet Map + Chart.js Hydrograph +
 * Client-Side ONNX LSTM Scenario Engine + DEFRA WFD & EA Hydrology APIs.
 */

const WFD_OGC_ITEMS_URL =
  "https://environment.data.gov.uk/geoservices/datasets/3320bd17-849a-4358-8310-93b2a7c6e58d/ogc/features/v1/collections/Simplified_WFD_River_Water_Body_Catchments_Cycle_3_Classification_2019/items";
const EA_HYDROLOGY_STATIONS_URL = "https://environment.data.gov.uk/hydrology/id/stations";

const OVERLAY_CONFIG = {
  NSE: {
    label: "Test NSE (2015–2022)",
    min: 0.4,
    max: 0.95,
    gradient: "linear-gradient(90deg, #ef4444, #f59e0b, #22c55e, #06b6d4)",
    colors: ["#ef4444", "#f59e0b", "#84cc16", "#22c55e", "#06b6d4"],
    format: (v) => (v == null ? "—" : v.toFixed(2)),
  },
  KGE: {
    label: "Test KGE (2015–2022)",
    min: 0.4,
    max: 0.95,
    gradient: "linear-gradient(90deg, #ef4444, #f59e0b, #22c55e, #38bdf8)",
    colors: ["#ef4444", "#f59e0b", "#84cc16", "#22c55e", "#38bdf8"],
    format: (v) => (v == null ? "—" : v.toFixed(2)),
  },
  baseflow_index: {
    label: "Baseflow Index (BFI)",
    min: 0.2,
    max: 0.9,
    gradient: "linear-gradient(90deg, #f97316, #eab308, #14b8a6, #2563eb)",
    colors: ["#f97316", "#eab308", "#10b981", "#14b8a6", "#2563eb"],
    format: (v) => (v == null ? "—" : v.toFixed(2)),
  },
  runoff_ratio: {
    label: "Runoff Ratio (Q/P)",
    min: 0.2,
    max: 0.85,
    gradient: "linear-gradient(90deg, #fde047, #38bdf8, #1d4ed8)",
    colors: ["#fde047", "#7dd3fc", "#38bdf8", "#2563eb", "#1d4ed8"],
    format: (v) => (v == null ? "—" : v.toFixed(2)),
  },
  aridity: {
    label: "Aridity Index (PET/P)",
    min: 0.25,
    max: 0.95,
    gradient: "linear-gradient(90deg, #0284c7, #22c55e, #f59e0b, #dc2626)",
    colors: ["#0284c7", "#22c55e", "#eab308", "#f59e0b", "#dc2626"],
    format: (v) => (v == null ? "—" : v.toFixed(2)),
  },
  urban_perc_2022: {
    label: "Urban Land Cover % (2022)",
    min: 0,
    max: 35,
    gradient: "linear-gradient(90deg, #16a34a, #facc15, #f97316, #dc2626)",
    colors: ["#16a34a", "#84cc16", "#facc15", "#f97316", "#dc2626"],
    format: (v) => (v == null ? "—" : `${v.toFixed(1)}%`),
  },
};

const WFD_STATUS_COLORS = {
  High: "#2563eb",
  Good: "#22c55e",
  Moderate: "#facc15",
  Poor: "#f97316",
  Bad: "#ef4444",
};

const state = {
  modelMeta: null,
  geojson: null,
  basinCache: new Map(),
  activeBasinId: null,
  activeBasinData: null,
  scenarioResult: null,
  scenario: {
    rainScalePct: 0,
    tempShiftC: 0,
    petScalePct: 0,
    urbanShiftPct: 0,
  },
  overlayKey: "NSE",
  opacity: 0.68,
  wfdVisible: false,
  map: null,
  basemapLayer: null,
  catchmentLayer: null,
  wfdLayer: null,
  eaMarker: null,
  chart: null,
  onnxEngine: new window.OnnxHydrologyEngine(),
  scenarioDebounce: null,
};

// ---------------- Utility Helpers ----------------
function lerpColor(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

function getOverlayColor(key, value) {
  if (value == null || !Number.isFinite(value)) return "#64748b";
  const cfg = OVERLAY_CONFIG[key];
  const t = Math.max(0, Math.min(1, (value - cfg.min) / (cfg.max - cfg.min)));
  const idx = t * (cfg.colors.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.min(cfg.colors.length - 1, lo + 1);
  return lerpColor(cfg.colors[lo], cfg.colors[hi], idx - lo);
}

// Convert specific discharge (mm/day) -> volumetric flow (m³/s)
function mmDayToM3s(mmDay, areaKm2) {
  if (mmDay == null || !Number.isFinite(mmDay)) return null;
  return (mmDay * areaKm2) / 86.4;
}

function isScenarioActive() {
  const s = state.scenario;
  return s.rainScalePct !== 0 || s.tempShiftC !== 0 || s.petScalePct !== 0 || s.urbanShiftPct !== 0;
}

function createBasemap(kind) {
  const urls = {
    hybrid: "https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",
    satellite: "https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}",
    terrain: "https://mt1.google.com/vt/lyrs=p&x={x}&y={y}&z={z}",
    dark: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    osm: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  };
  return L.tileLayer(urls[kind] || urls.hybrid, {
    maxZoom: 18,
    attribution: kind === "osm" ? "© OpenStreetMap" : kind === "dark" ? "© CARTO" : "© Google Maps",
  });
}

// ---------------- Map Rendering ----------------
function initMap() {
  state.map = L.map("map", {
    center: [54.4, -2.6],
    zoom: 6,
    zoomControl: true,
  });
  state.basemapLayer = createBasemap("hybrid").addTo(state.map);
}

function updateLegend() {
  const cfg = OVERLAY_CONFIG[state.overlayKey];
  const legend = document.getElementById("mapLegend");
  legend.innerHTML = `
    <div class="legend-title">${cfg.label}</div>
    <div class="legend-bar" style="background:${cfg.gradient}"></div>
    <div class="legend-ticks">
      <span>${cfg.format(cfg.min)}</span>
      <span>${cfg.format((cfg.min + cfg.max) / 2)}</span>
      <span>${cfg.format(cfg.max)}</span>
    </div>
  `;
}

function styleCatchmentFeature(feature) {
  const p = feature.properties;
  const isActive = p.gauge_id === state.activeBasinId;
  return {
    fillColor: getOverlayColor(state.overlayKey, p[state.overlayKey]),
    fillOpacity: isActive ? Math.min(0.92, state.opacity + 0.18) : state.opacity,
    color: isActive ? "#ffffff" : "#0f172a",
    weight: isActive ? 2.8 : 1.0,
    opacity: 0.95,
  };
}

function renderCatchmentsLayer() {
  if (state.catchmentLayer) {
    state.map.removeLayer(state.catchmentLayer);
  }
  state.catchmentLayer = L.geoJSON(state.geojson, {
    style: styleCatchmentFeature,
    onEachFeature: (feature, layer) => {
      const p = feature.properties;
      layer.bindTooltip(
        `<strong>${p.gauge_name}</strong> (${p.gauge_id})<br/>NSE: ${p.NSE ?? "—"} • KGE: ${p.KGE ?? "—"} • Area: ${p.area_km2} km²`,
        { sticky: true }
      );
      layer.on("click", () => {
        selectBasin(p.gauge_id, false);
      });
    },
  }).addTo(state.map);
  updateLegend();
}

function restyleCatchments() {
  if (state.catchmentLayer) {
    state.catchmentLayer.setStyle(styleCatchmentFeature);
  }
  updateLegend();
}

// ---------------- DEFRA WFD OGC API Overlay ----------------
async function toggleWfdOverlay() {
  const btn = document.getElementById("btnToggleWfd");
  state.wfdVisible = !state.wfdVisible;
  btn.classList.toggle("active", state.wfdVisible);

  if (!state.wfdVisible) {
    if (state.wfdLayer) {
      state.map.removeLayer(state.wfdLayer);
      state.wfdLayer = null;
    }
    return;
  }

  btn.textContent = "Loading WFD…";
  try {
    // Query Defra OGC API Features by active catchment bounds (or current map bounds)
    let bounds = state.map.getBounds();
    if (state.catchmentLayer && state.activeBasinId) {
      state.catchmentLayer.eachLayer((l) => {
        if (l.feature && l.feature.properties.gauge_id === state.activeBasinId) {
          bounds = l.getBounds().pad(0.35);
        }
      });
    }
    const bbox = [
      bounds.getWest().toFixed(4),
      bounds.getSouth().toFixed(4),
      bounds.getEast().toFixed(4),
      bounds.getNorth().toFixed(4),
    ].join(",");

    let wfdData = null;
    try {
      const resp = await fetch(`${WFD_OGC_ITEMS_URL}?f=application/json&bbox=${bbox}&limit=80`);
      if (resp.ok) {
        wfdData = await resp.json();
      }
    } catch (_) {
      // Fallback to local sample if CORS/offline
    }
    if (!wfdData || !wfdData.features || wfdData.features.length === 0) {
      const fb = await fetch("data/wfd_sample.json");
      wfdData = await fb.json();
    }

    if (state.wfdLayer) state.map.removeLayer(state.wfdLayer);
    state.wfdLayer = L.geoJSON(wfdData, {
      style: (feat) => {
        const cls = feat.properties.overall_water_body_class;
        return {
          color: WFD_STATUS_COLORS[cls] || "#a855f7",
          weight: 1.6,
          dashArray: "4 3",
          fillColor: WFD_STATUS_COLORS[cls] || "#a855f7",
          fillOpacity: 0.16,
        };
      },
      onEachFeature: (feat, layer) => {
        const pr = feat.properties;
        layer.bindPopup(`
          <div class="pixel-popup">
            <h3>WFD: ${pr.water_body_name || pr.water_body_id}</h3>
            <table>
              <tr><td>Water Body ID</td><td>${pr.water_body_id || "—"}</td></tr>
              <tr><td>Overall Status</td><td>${pr.overall_water_body_class || "—"}</td></tr>
              <tr><td>Ecological</td><td>${pr.ecological_class || "—"}</td></tr>
              <tr><td>Chemical</td><td>${pr.chemical_class || "—"}</td></tr>
              <tr><td>Hydrological Regime</td><td>${pr.hydrological_regime_class || "—"}</td></tr>
              <tr><td>River Basin District</td><td>${pr.river_basin_district || "—"}</td></tr>
            </table>
          </div>
        `);
      },
    }).addTo(state.map);
  } finally {
    btn.textContent = state.wfdVisible ? "WFD Overlay: ON" : "WFD Cycle 3 Overlay";
  }
}

// ---------------- DEFRA EA Hydrology API Live Telemetry ----------------
async function fetchEaLiveTelemetry() {
  const card = document.getElementById("eaTelemetryCard");
  const badge = document.getElementById("eaStatusBadge");
  const body = document.getElementById("eaTelemetryBody");
  card.classList.remove("hidden");

  if (!state.activeBasinData) return;
  const { lat, lon, gauge_name } = state.activeBasinData.meta;
  badge.textContent = "Querying EA API…";
  badge.className = "badge-warn";
  body.innerHTML = `Searching Environment Agency Hydrology API within 20 km of <strong>${gauge_name}</strong> (${lat.toFixed(3)}, ${lon.toFixed(3)})…`;

  try {
    const stUrl = `${EA_HYDROLOGY_STATIONS_URL}?lat=${lat}&long=${lon}&dist=20&observedProperty=waterFlow&_limit=5`;
    const stResp = await fetch(stUrl);
    if (!stResp.ok) throw new Error(`HTTP ${stResp.status}`);
    const stJson = await stResp.json();
    const items = stJson.items || [];

    if (items.length === 0) {
      badge.textContent = "No EA station nearby";
      badge.className = "badge-muted";
      body.innerHTML = `No Environment Agency (England) telemetry stations found within 20 km of <strong>${gauge_name}</strong>. (Note: EA API covers England; Scottish/Welsh gauges are operated by SEPA/NRW.)`;
      return;
    }

    const st = items[0];
    const measures = Array.isArray(st.measures) ? st.measures : st.measures ? [st.measures] : [];
    const flowMeasure = measures.find((m) => String(m["@id"] || "").includes("flow")) || measures[0];

    let latestHtml = "No recent readings returned.";
    if (flowMeasure && flowMeasure["@id"]) {
      const readUrl = `${flowMeasure["@id"]}/readings?latest`;
      const rResp = await fetch(readUrl);
      if (rResp.ok) {
        const rJson = await rResp.json();
        const rItems = rJson.items || [];
        if (rItems.length > 0) {
          const r = rItems[0];
          latestHtml = `Latest reading: <strong>${Number(r.value).toFixed(2)} m³/s</strong> at <code>${r.dateTime}</code>`;
        }
      }
    }

    if (state.eaMarker) state.map.removeLayer(state.eaMarker);
    if (st.lat && st.long) {
      state.eaMarker = L.circleMarker([st.lat, st.long], {
        radius: 7,
        color: "#fff",
        weight: 2,
        fillColor: "#38bdf8",
        fillOpacity: 0.95,
      })
        .bindPopup(`<strong>EA Station: ${st.label}</strong><br/>${latestHtml}`)
        .addTo(state.map);
    }

    badge.textContent = "EA Live Connected";
    badge.className = "badge-ok";
    body.innerHTML = `
      <strong>Nearest EA Gauge:</strong> ${st.label || "Unnamed"} (River: ${st.riverName || "—"}, Notation: <code>${st.notation || "—"}</code>)<br/>
      ${latestHtml}
    `;
  } catch (err) {
    badge.textContent = "EA API Error";
    badge.className = "badge-warn";
    body.innerHTML = `Could not reach Environment Agency Hydrology API (${err.message}).`;
  }
}

// ---------------- Basin Loading & ONNX Scenario Execution ----------------
async function selectBasin(gaugeId, zoomToBasin = true) {
  state.activeBasinId = gaugeId;
  document.getElementById("basinSelect").value = gaugeId;
  restyleCatchments();

  if (zoomToBasin && state.catchmentLayer) {
    state.catchmentLayer.eachLayer((l) => {
      if (l.feature && l.feature.properties.gauge_id === gaugeId) {
        state.map.fitBounds(l.getBounds().pad(0.6), { maxZoom: 10 });
      }
    });
  }

  let data = state.basinCache.get(gaugeId);
  if (!data) {
    const resp = await fetch(`data/basins/${gaugeId}.json`);
    data = await resp.json();
    state.basinCache.set(gaugeId, data);
  }
  state.activeBasinData = data;
  state.scenarioResult = null;

  if (isScenarioActive() && state.onnxEngine.ready) {
    await runOnnxScenario();
  } else {
    renderDashboard();
  }
}

async function runOnnxScenario() {
  if (!state.activeBasinData || !state.onnxEngine.ready) return;
  const badge = document.getElementById("inferenceBadge");
  badge.textContent = "Running ONNX LSTM…";
  badge.className = "badge-warn";

  try {
    state.scenarioResult = await state.onnxEngine.runScenario(state.activeBasinData, state.scenario);
    badge.textContent = `ONNX Live: ${state.scenarioResult.elapsedMs} ms`;
    badge.className = "badge-ok";
  } catch (err) {
    badge.textContent = "ONNX Error";
    badge.className = "badge-warn";
    console.error("ONNX inference error:", err);
  }
  renderDashboard();
}

function scheduleScenarioRun() {
  clearTimeout(state.scenarioDebounce);
  if (!isScenarioActive()) {
    state.scenarioResult = null;
    document.getElementById("inferenceBadge").textContent = "Baseline (PyTorch Test)";
    document.getElementById("inferenceBadge").className = "badge-ok";
    renderDashboard();
    return;
  }
  state.scenarioDebounce = setTimeout(runOnnxScenario, 80);
}

// ---------------- Dashboard KPIs, Chart & Table ----------------
function getWindowIndices(dates) {
  const [startStr, endStr] = document.getElementById("periodSelect").value.split("|");
  const idx = [];
  for (let i = 0; i < dates.length; i++) {
    if (dates[i] >= startStr && dates[i] <= endStr) idx.push(i);
  }
  return idx;
}

function renderDashboard() {
  const b = state.activeBasinData;
  if (!b) return;

  const unit = document.getElementById("unitSelect").value;
  const area = b.meta.area_km2;
  const conv = (v) => (unit === "m3s" ? mmDayToM3s(v, area) : v);
  const unitLabel = unit === "m3s" ? "m³/s" : "mm/d";

  const idx = getWindowIndices(b.dates);
  const labels = idx.map((i) => b.dates[i]);
  const obs = idx.map((i) => conv(b.q_obs[i]));
  const sim = idx.map((i) => conv(b.q_sim[i]));
  const precip = idx.map((i) =>
    state.scenarioResult ? Number(state.scenarioResult.precipMod[i].toFixed(2)) : b.precip[i]
  );
  const scen = state.scenarioResult ? idx.map((i) => conv(state.scenarioResult.qSimMm[i])) : null;

  // Window stats
  const validSim = sim.filter((v) => v != null && Number.isFinite(v));
  const basePeak = validSim.length ? Math.max(...validSim) : 0;
  const baseMean = validSim.length ? validSim.reduce((a, c) => a + c, 0) / validSim.length : 0;

  let scenPeak = basePeak;
  let scenMean = baseMean;
  if (scen) {
    const validScen = scen.filter((v) => v != null && Number.isFinite(v));
    scenPeak = validScen.length ? Math.max(...validScen) : basePeak;
    scenMean = validScen.length ? validScen.reduce((a, c) => a + c, 0) / validScen.length : baseMean;
  }

  const dPeakPct = basePeak > 0 ? ((scenPeak - basePeak) / basePeak) * 100 : 0;
  const dMeanPct = baseMean > 0 ? ((scenMean - baseMean) / baseMean) * 100 : 0;
  const fmtDelta = (pct) => {
    if (!scen) return `<span class="delta-flat">Baseline LSTM</span>`;
    const cls = pct > 0.5 ? "delta-up" : pct < -0.5 ? "delta-down" : "delta-flat";
    const sign = pct > 0 ? "+" : "";
    return `<span class="${cls}">${sign}${pct.toFixed(1)}% vs baseline</span>`;
  };

  // KPI cards
  const nse = b.metrics.NSE;
  const nseRating = nse == null ? "—" : nse >= 0.8 ? "Excellent" : nse >= 0.65 ? "Good" : nse >= 0.5 ? "Satisfactory" : "Challenging";
  document.getElementById("kpiNse").textContent = nse != null ? nse.toFixed(3) : "—";
  document.getElementById("kpiNseSub").textContent = `${nseRating} • Regional LSTM`;

  document.getElementById("kpiKge").textContent = b.metrics.KGE != null ? b.metrics.KGE.toFixed(3) : "—";
  document.getElementById("kpiKgeSub").textContent = `Pearson r = ${b.metrics.Pearson_r != null ? b.metrics.Pearson_r.toFixed(3) : "—"}`;

  document.getElementById("kpiPeak").textContent = `${(scen ? scenPeak : basePeak).toFixed(1)} ${unitLabel}`;
  document.getElementById("kpiPeakSub").innerHTML = fmtDelta(dPeakPct);

  document.getElementById("kpiMean").textContent = `${(scen ? scenMean : baseMean).toFixed(2)} ${unitLabel}`;
  document.getElementById("kpiMeanSub").innerHTML = fmtDelta(dMeanPct);

  document.getElementById("kpiFhv").textContent = b.metrics.FHV != null ? `${b.metrics.FHV > 0 ? "+" : ""}${b.metrics.FHV.toFixed(1)}%` : "—";
  document.getElementById("kpiFhvSub").textContent = `BFI: ${b.meta.baseflow_index ?? "—"} • Q/P: ${b.meta.runoff_ratio ?? "—"}`;

  document.getElementById("kpiArea").textContent = `${area.toFixed(1)} km²`;
  document.getElementById("kpiAreaSub").textContent = `Urban ${b.meta.urban_perc_2022}% • Forest ${(
    (b.meta.dwood_perc_2022 || 0) + (b.meta.ewood_perc_2022 || 0)
  ).toFixed(1)}%`;

  // Seasonal table & attribute chips
  document.getElementById("basinMetaBadge").textContent = `NRFA ${b.gauge_id} • ${b.meta.gauge_name}`;
  const sMeta = [
    ["Winter", "DJF", b.metrics.seasonal_nse.DJF, "Wet / High Flow"],
    ["Spring", "MAM", b.metrics.seasonal_nse.MAM, "Recession / Snowmelt"],
    ["Summer", "JJA", b.metrics.seasonal_nse.JJA, "Low Flow / High PET"],
    ["Autumn", "SON", b.metrics.seasonal_nse.SON, "Soil Wetting-Up"],
  ];
  document.getElementById("seasonalTableBody").innerHTML = sMeta
    .map(
      ([name, code, val, reg]) =>
        `<tr><td><strong>${name}</strong></td><td>${code}</td><td>${val != null ? val.toFixed(3) : "—"}</td><td>${reg}</td></tr>`
    )
    .join("");

  const chips = [
    ["Mean Elev", `${b.meta.elev_mean_m ?? "—"} m`],
    ["Mean Precip", `${b.meta.p_mean_mm ?? "—"} mm/d`],
    ["Aridity (PET/P)", `${b.meta.aridity ?? "—"}`],
    ["Sand / Clay", `${b.meta.sand_perc ?? "—"}% / ${b.meta.clay_perc ?? "—"}%`],
    ["Grass / Crop", `${b.meta.grass_perc_2022 ?? "—"}% / ${b.meta.crop_perc_2022 ?? "—"}%`],
    ["Urban (2022)", `${b.meta.urban_perc_2022 ?? "—"}%`],
  ];
  document.getElementById("attrChips").innerHTML = chips
    .map(([k, v]) => `<div class="attr-chip"><span>${k}</span><strong>${v}</strong></div>`)
    .join("");

  // Chart.js Hydrograph + Inverted Hyetograph
  renderChart(labels, precip, obs, sim, scen, unitLabel);
}

function renderChart(labels, precip, obs, sim, scen, unitLabel) {
  const ctx = document.getElementById("hydrographChart").getContext("2d");
  const datasets = [
    {
      type: "bar",
      label: "Precipitation (mm/d)",
      data: precip,
      yAxisID: "yRain",
      backgroundColor: "rgba(56, 189, 248, 0.35)",
      borderWidth: 0,
      barPercentage: 1.0,
      categoryPercentage: 1.0,
      order: 4,
    },
    {
      type: "line",
      label: `Observed (${unitLabel})`,
      data: obs,
      yAxisID: "yFlow",
      borderColor: "#e2e8f0",
      borderWidth: 1.4,
      pointRadius: 0,
      tension: 0.1,
      order: 3,
    },
    {
      type: "line",
      label: `Baseline LSTM (${unitLabel})`,
      data: sim,
      yAxisID: "yFlow",
      borderColor: "#34d399",
      borderWidth: 1.7,
      pointRadius: 0,
      tension: 0.1,
      order: 2,
    },
  ];

  if (scen) {
    datasets.push({
      type: "line",
      label: `ONNX Scenario LSTM (${unitLabel})`,
      data: scen,
      yAxisID: "yFlow",
      borderColor: "#f97316",
      borderWidth: 2.0,
      borderDash: [5, 3],
      pointRadius: 0,
      tension: 0.1,
      order: 1,
    });
  }

  const maxP = Math.max(10, ...precip.filter((v) => v != null));

  if (state.chart) {
    state.chart.data.labels = labels;
    state.chart.data.datasets = datasets;
    state.chart.options.scales.yFlow.title.text = `Discharge (${unitLabel})`;
    state.chart.options.scales.yRain.suggestedMax = maxP * 2.8;
    state.chart.update("none");
    return;
  }

  state.chart = new Chart(ctx, {
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          labels: { color: "#cbd5e1", boxWidth: 12, font: { size: 11 } },
        },
      },
      scales: {
        x: {
          ticks: { color: "#94a3b8", maxTicksLimit: 8, font: { size: 10 } },
          grid: { color: "rgba(51, 65, 85, 0.35)" },
        },
        yFlow: {
          position: "left",
          beginAtZero: true,
          title: { display: true, text: `Discharge (${unitLabel})`, color: "#cbd5e1", font: { size: 11 } },
          ticks: { color: "#94a3b8", font: { size: 10 } },
          grid: { color: "rgba(51, 65, 85, 0.35)" },
        },
        yRain: {
          position: "right",
          reverse: true,
          beginAtZero: true,
          suggestedMax: maxP * 2.8,
          title: { display: true, text: "Rain (mm/d)", color: "#38bdf8", font: { size: 10 } },
          ticks: { color: "#38bdf8", maxTicksLimit: 4, font: { size: 10 } },
          grid: { drawOnChartArea: false },
        },
      },
    },
  });
}

// ---------------- Exports ----------------
function downloadText(filename, content, mime = "text/csv;charset=utf-8;") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportHydroCsv() {
  const b = state.activeBasinData;
  if (!b) return;
  const idx = getWindowIndices(b.dates);
  const rows = ["date,precip_mm,q_obs_mm,q_sim_baseline_mm,q_sim_scenario_mm"];
  for (const i of idx) {
    const p = state.scenarioResult ? state.scenarioResult.precipMod[i].toFixed(2) : (b.precip[i] ?? "");
    const sc = state.scenarioResult ? state.scenarioResult.qSimMm[i].toFixed(3) : "";
    rows.push(`${b.dates[i]},${p},${b.q_obs[i] ?? ""},${b.q_sim[i] ?? ""},${sc}`);
  }
  downloadText(`uk_lstm_${b.gauge_id}_hydrograph.csv`, rows.join("\n"));
}

function exportSummaryCsv() {
  if (!state.modelMeta) return;
  const rows = ["gauge_id,gauge_name,area_km2,lat,lon,test_nse,test_kge"];
  for (const b of state.modelMeta.basins) {
    rows.push(`${b.gauge_id},"${b.gauge_name}",${b.area_km2},${b.lat},${b.lon},${b.NSE ?? ""},${b.KGE ?? ""}`);
  }
  downloadText("uk_lstm_camels_gb_v2_metrics.csv", rows.join("\n"));
}

function exportChartPng() {
  if (!state.chart) return;
  const a = document.createElement("a");
  a.href = state.chart.toBase64Image("image/png", 1.0);
  a.download = `uk_lstm_${state.activeBasinId || "chart"}.png`;
  a.click();
}

// ---------------- Wiring & Bootstrap ----------------
function bindEvents() {
  document.getElementById("basemapSelect").addEventListener("change", (e) => {
    if (state.basemapLayer) state.map.removeLayer(state.basemapLayer);
    state.basemapLayer = createBasemap(e.target.value).addTo(state.map);
    state.basemapLayer.bringToBack();
  });

  document.getElementById("overlaySelect").addEventListener("change", (e) => {
    state.overlayKey = e.target.value;
    restyleCatchments();
  });

  document.getElementById("opacitySlider").addEventListener("input", (e) => {
    state.opacity = Number(e.target.value) / 100;
    document.getElementById("opacityVal").textContent = `${e.target.value}%`;
    restyleCatchments();
  });

  document.getElementById("basinSelect").addEventListener("change", (e) => {
    selectBasin(e.target.value, true);
  });

  document.getElementById("periodSelect").addEventListener("change", renderDashboard);
  document.getElementById("unitSelect").addEventListener("change", renderDashboard);

  const wireSlider = (id, valId, key, fmt) => {
    document.getElementById(id).addEventListener("input", (e) => {
      const v = Number(e.target.value);
      state.scenario[key] = v;
      document.getElementById(valId).textContent = fmt(v);
      scheduleScenarioRun();
    });
  };
  wireSlider("rainScaleSlider", "rainScaleVal", "rainScalePct", (v) => `${v > 0 ? "+" : ""}${v}%`);
  wireSlider("tempShiftSlider", "tempShiftVal", "tempShiftC", (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)} °C`);
  wireSlider("petScaleSlider", "petScaleVal", "petScalePct", (v) => `${v > 0 ? "+" : ""}${v}%`);
  wireSlider("urbanShiftSlider", "urbanShiftVal", "urbanShiftPct", (v) => `${v > 0 ? "+" : ""}${v}%`);

  document.getElementById("btnResetScenario").addEventListener("click", () => {
    state.scenario = { rainScalePct: 0, tempShiftC: 0, petScalePct: 0, urbanShiftPct: 0 };
    document.getElementById("rainScaleSlider").value = 0;
    document.getElementById("tempShiftSlider").value = 0;
    document.getElementById("petScaleSlider").value = 0;
    document.getElementById("urbanShiftSlider").value = 0;
    document.getElementById("rainScaleVal").textContent = "0%";
    document.getElementById("tempShiftVal").textContent = "0.0 °C";
    document.getElementById("petScaleVal").textContent = "0%";
    document.getElementById("urbanShiftVal").textContent = "0%";
    scheduleScenarioRun();
  });

  document.getElementById("btnToggleWfd").addEventListener("click", toggleWfdOverlay);
  document.getElementById("btnFetchEa").addEventListener("click", fetchEaLiveTelemetry);
  document.getElementById("btnExportHydroCsv").addEventListener("click", exportHydroCsv);
  document.getElementById("btnExportSummaryCsv").addEventListener("click", exportSummaryCsv);
  document.getElementById("btnExportChartPng").addEventListener("click", exportChartPng);
}

async function bootstrap() {
  initMap();
  bindEvents();

  const [metaResp, geoResp] = await Promise.all([
    fetch("data/model_meta.json"),
    fetch("data/catchments.geojson"),
  ]);
  state.modelMeta = await metaResp.json();
  state.geojson = await geoResp.json();

  const sm = state.modelMeta.summary_metrics;
  document.getElementById("modelSummaryPill").textContent =
    `${state.modelMeta.n_basins} UK Basins • Median Test NSE ${sm.median_nse} • KGE ${sm.median_kge}`;

  // Populate basin dropdown sorted by NSE descending
  const sortedBasins = [...state.modelMeta.basins].sort((a, b) => (b.NSE ?? -99) - (a.NSE ?? -99));
  const sel = document.getElementById("basinSelect");
  sel.innerHTML = sortedBasins
    .map(
      (b) =>
        `<option value="${b.gauge_id}">${b.gauge_name} (${b.gauge_id}) — NSE ${b.NSE ?? "—"} | ${b.area_km2} km²</option>`
    )
    .join("");

  renderCatchmentsLayer();

  // Select top-performing catchment initially
  if (sortedBasins.length > 0) {
    await selectBasin(sortedBasins[0].gauge_id, false);
  }

  // Load ONNX model in background
  const onnxBadge = document.getElementById("onnxStatusBadge");
  try {
    await state.onnxEngine.init("data/uk_lstm.onnx", state.modelMeta);
    onnxBadge.textContent = "ONNX Web Ready";
    onnxBadge.className = "badge-ok";
    document.getElementById("inferenceBadge").textContent = "Baseline (PyTorch Test)";
  } catch (err) {
    onnxBadge.textContent = "ONNX Offline";
    onnxBadge.className = "badge-warn";
    console.error("Failed to load ONNX model:", err);
  }
}

bootstrap();
