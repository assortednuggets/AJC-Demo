/**
 * Peatland Restoration OPTRAM Image Gallery & Fullscreen Lightbox
 */

const PEATLAND_IMAGES = [
  {
    section: "full",
    thumb: "assets/peatland/thumbs/01_trapezoid_model_corrected.jpg",
    full: "assets/peatland/01_trapezoid_model_corrected.png",
    title: "01. Calibrated OPTRAM Optical Trapezoid Model",
    desc: "Wet and dry edges fitted across Sentinel-2 SWIR Transformed Reflectance (STR) vs. NDVI space.",
  },
  {
    section: "full",
    thumb: "assets/peatland/thumbs/02_soil_moisture_progression_grid.jpg",
    full: "assets/peatland/02_soil_moisture_progression_grid.png",
    title: "02. Multi-Year Soil Moisture Progression (2018–2024)",
    desc: "Annual composite surface soil moisture grids tracking spatial wetting and drying across the peatland.",
  },
  {
    section: "full",
    thumb: "assets/peatland/thumbs/03_satellite_vs_soil_moisture_grid.jpg",
    full: "assets/peatland/03_satellite_vs_soil_moisture_grid.png",
    title: "03. True-Color Satellite vs. Derived Soil Moisture",
    desc: "Side-by-side comparison of Sentinel-2 optical imagery against OPTRAM soil moisture estimates.",
  },
  {
    section: "full",
    thumb: "assets/peatland/thumbs/04_soil_moisture_change_map.jpg",
    full: "assets/peatland/04_soil_moisture_change_map.png",
    title: "04. Spatial Soil Moisture Change Map",
    desc: "Net soil moisture shift highlighting rewetting zones and drainage-affected areas across the study site.",
  },
  {
    section: "full",
    thumb: "assets/peatland/thumbs/05_corrected_time_series.jpg",
    full: "assets/peatland/05_corrected_time_series.png",
    title: "05. Corrected Soil Moisture Time Series (79 Scenes)",
    desc: "Scene-by-scene median and mean soil moisture trajectory from 2018 through 2024.",
  },
  {
    section: "summer",
    thumb: "assets/peatland/thumbs/sz_01_summer_zoomed_progression_grid.jpg",
    full: "assets/peatland/summer_zoomed/01_summer_zoomed_progression_grid.png",
    title: "06. Summer Zoomed Soil Moisture Progression",
    desc: "High-detail summer dry-season moisture retention across the core peatland restoration area.",
  },
  {
    section: "summer",
    thumb: "assets/peatland/thumbs/sz_02_summer_zoomed_sat_vs_sm_grid.jpg",
    full: "assets/peatland/summer_zoomed/02_summer_zoomed_sat_vs_sm_grid.png",
    title: "07. Summer Zoomed Satellite vs. Soil Moisture",
    desc: "Fine-scale comparison of vegetation vigor and surface moisture during peak summer drawdown.",
  },
  {
    section: "summer",
    thumb: "assets/peatland/thumbs/sz_03_summer_zoomed_change_map.jpg",
    full: "assets/peatland/summer_zoomed/03_summer_zoomed_change_map.png",
    title: "08. Summer Zoomed Soil Moisture Change Map",
    desc: "Localized summer rewetting signal within the restoration footprint.",
  },
  {
    section: "summer",
    thumb: "assets/peatland/thumbs/sz_04_summer_time_series_zoomed.jpg",
    full: "assets/peatland/summer_zoomed/04_summer_time_series_zoomed.png",
    title: "09. Summer Restoration Zone Time Series",
    desc: "Multi-year summer soil moisture response inside the zoomed restoration boundary.",
  },
];

let currentIdx = 0;

function openLightbox(idx) {
  currentIdx = (idx + PEATLAND_IMAGES.length) % PEATLAND_IMAGES.length;
  const item = PEATLAND_IMAGES[currentIdx];
  document.getElementById("lbImg").src = item.full;
  document.getElementById("lbImg").alt = item.title;
  document.getElementById("lbTitle").textContent = item.title;
  document.getElementById("lbDesc").textContent = item.desc;
  document.getElementById("lbDownload").href = item.full;
  document.getElementById("lightbox").classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeLightbox() {
  document.getElementById("lightbox").classList.add("hidden");
  document.body.style.overflow = "";
}

function renderGallery() {
  const fullGrid = document.getElementById("gridFullSite");
  const summerGrid = document.getElementById("gridSummerZoom");

  PEATLAND_IMAGES.forEach((item, idx) => {
    const card = document.createElement("article");
    card.className = "gallery-item";
    card.id = `img-${idx}`;
    card.innerHTML = `
      <img src="${item.thumb}" alt="${item.title}" loading="lazy" />
      <div class="gallery-caption">
        <h3>${item.title}</h3>
        <p>${item.desc}</p>
      </div>
    `;
    card.addEventListener("click", () => openLightbox(idx));
    if (item.section === "full") fullGrid.appendChild(card);
    else summerGrid.appendChild(card);
  });

  // Support deep link e.g. peatland.html#img-4
  const match = window.location.hash.match(/^#img-(\d+)$/);
  if (match) {
    const idx = Number(match[1]);
    if (idx >= 0 && idx < PEATLAND_IMAGES.length) openLightbox(idx);
  }
}

document.getElementById("lbClose").addEventListener("click", closeLightbox);
document.getElementById("lbPrev").addEventListener("click", () => openLightbox(currentIdx - 1));
document.getElementById("lbNext").addEventListener("click", () => openLightbox(currentIdx + 1));
document.getElementById("lightbox").addEventListener("click", (e) => {
  if (e.target.id === "lightbox") closeLightbox();
});
document.addEventListener("keydown", (e) => {
  if (document.getElementById("lightbox").classList.contains("hidden")) return;
  if (e.key === "Escape") closeLightbox();
  else if (e.key === "ArrowLeft") openLightbox(currentIdx - 1);
  else if (e.key === "ArrowRight") openLightbox(currentIdx + 1);
});

renderGallery();
