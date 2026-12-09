# Hydrologic & Geospatial Modeling Portfolio (Firebase Hosting)

Static portfolio website showcasing:
1. **UK Catchment LSTM Rainfall-Runoff Simulator** (`public/demos/uk-lstm/`) — Regional NeuralHydrology CudaLSTM trained on 200 CAMELS-GB v2 catchments (median Test NSE `0.881`), exported to a 332 KB client-side ONNX model (`onnxruntime-web`) with live climate/land-use scenarios, DEFRA WFD Cycle 3 OGC overlay, and EA Hydrology API telemetry.
2. **NRCS SCS Curve Number (Weighted-Q) Runoff Simulator** (`public/demos/scs/`) — Interactive Google-Map + live hydrograph demo.
3. **Post-Fire Debris Flow Hazard Assessment** (`public/debris-flow.html` → `public/demos/debris_flow/dungeness_dashboard.html`) — Interactive Dungeness debris-flow hazard dashboard.
4. **Peatland Restoration Soil Moisture Monitoring** (`public/peatland.html`) — Fullscreen high-resolution OPTRAM image gallery (9 maps).

## Local Preview
```bash
python3 -m http.server 8766 --directory public
# Open http://localhost:8766/
```

## Deploy to Google Firebase Hosting
1. **Install Firebase CLI** (one time):
   ```bash
   npm install -g firebase-tools
   ```
2. **Sign in & select your Firebase project**:
   ```bash
   firebase login
   firebase use --add
   ```
   *(Or copy `.firebaserc.example` to `.firebaserc` and replace `YOUR-FIREBASE-PROJECT-ID` with your Firebase project ID from https://console.firebase.google.com.)*
3. **Deploy**:
   ```bash
   firebase deploy --only hosting
   ```
Firebase will print your live `https://<project-id>.web.app` URL immediately.
