/**
 * Client-side NeuralHydrology CudaLSTM inference engine powered by ONNX Runtime Web.
 * Runs the exported PyTorch LSTM directly in the browser with exact scaler parity.
 */
class OnnxHydrologyEngine {
  constructor() {
    this.session = null;
    this.meta = null;
    this.ready = false;
  }

  async init(modelUrl, modelMeta) {
    this.meta = modelMeta;
    // Configure WASM paths from CDN matching loaded ort version
    if (typeof ort !== "undefined" && ort.env && ort.env.wasm) {
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";
    }
    this.session = await ort.InferenceSession.create(modelUrl, {
      executionProviders: ["wasm"],
    });
    this.ready = true;
    return true;
  }

  /**
   * Run live LSTM inference for a basin under climate & land-use perturbations.
   * @param {Object} basinData - Loaded JSON from data/basins/<id>.json
   * @param {Object} scenario  - { rainScalePct, tempShiftC, petScalePct, urbanShiftPct }
   * @returns {Promise<{ qSimMm: Float32Array, precipMod: Float32Array, elapsedMs: number }>}
   */
  async runScenario(basinData, scenario) {
    if (!this.ready || !this.session || !this.meta) {
      throw new Error("ONNX engine not initialized");
    }

    const t0 = performance.now();
    const { scaler, dynamic_inputs, static_attributes, target_variable } = this.meta;
    const T = basinData.dates.length;
    const nDyn = dynamic_inputs.length;
    const nStat = static_attributes.length;

    const rainMult = 1 + (scenario.rainScalePct || 0) / 100;
    const petMult = 1 + (scenario.petScalePct || 0) / 100;
    const tempShift = scenario.tempShiftC || 0;
    const urbanShift = scenario.urbanShiftPct || 0;

    // 1. Build normalized dynamic input tensor [1, T, 3]
    const pCenter = scaler.x_center[dynamic_inputs[0]];
    const pScale = scaler.x_scale[dynamic_inputs[0]];
    const petCenter = scaler.x_center[dynamic_inputs[1]];
    const petScale = scaler.x_scale[dynamic_inputs[1]];
    const tCenter = scaler.x_center[dynamic_inputs[2]];
    const tScale = scaler.x_scale[dynamic_inputs[2]];

    const dynArr = new Float32Array(T * nDyn);
    const precipMod = new Float32Array(T);

    for (let i = 0; i < T; i++) {
      const pRaw = basinData.precip[i] == null ? pCenter : basinData.precip[i];
      const petRaw = basinData.pet[i] == null ? petCenter : basinData.pet[i];
      const tRaw = basinData.temp[i] == null ? tCenter : basinData.temp[i];

      const pAdj = Math.max(0, pRaw * rainMult);
      const petAdj = Math.max(0, petRaw * petMult);
      const tAdj = tRaw + tempShift;

      precipMod[i] = pAdj;
      const base = i * nDyn;
      dynArr[base] = (pAdj - pCenter) / pScale;
      dynArr[base + 1] = (petAdj - petCenter) / petScale;
      dynArr[base + 2] = (tAdj - tCenter) / tScale;
    }

    // 2. Build normalized static input tensor [1, nStat]
    const statRaw = basinData.static_raw.slice();
    const urbanIdx = static_attributes.indexOf("urban_perc_2022");
    const grassIdx = static_attributes.indexOf("grass_perc_2022");
    if (urbanIdx >= 0 && urbanShift !== 0) {
      const prevUrban = statRaw[urbanIdx];
      const nextUrban = Math.max(0, Math.min(100, prevUrban + urbanShift));
      const actualDelta = nextUrban - prevUrban;
      statRaw[urbanIdx] = nextUrban;
      if (grassIdx >= 0) {
        statRaw[grassIdx] = Math.max(0, Math.min(100, statRaw[grassIdx] - actualDelta));
      }
    }

    const statArr = new Float32Array(nStat);
    for (let j = 0; j < nStat; j++) {
      const name = static_attributes[j];
      const mean = scaler.attr_means[name];
      const std = scaler.attr_stds[name] || 1.0;
      statArr[j] = (statRaw[j] - mean) / std;
    }

    // 3. Execute ONNX model
    const xDynTensor = new ort.Tensor("float32", dynArr, [1, T, nDyn]);
    const xStatTensor = new ort.Tensor("float32", statArr, [1, nStat]);
    const results = await this.session.run({ x_dyn: xDynTensor, x_stat: xStatTensor });
    const yNorm = results.y_hat.data;

    // 4. Denormalize & clip target discharge_spec >= 0
    const qCenter = scaler.x_center[target_variable];
    const qScale = scaler.x_scale[target_variable];
    const qSimMm = new Float32Array(T);
    for (let i = 0; i < T; i++) {
      const val = yNorm[i] * qScale + qCenter;
      qSimMm[i] = val > 0 ? val : 0;
    }

    return {
      qSimMm,
      precipMod,
      elapsedMs: Math.round(performance.now() - t0),
    };
  }
}

window.OnnxHydrologyEngine = OnnxHydrologyEngine;
