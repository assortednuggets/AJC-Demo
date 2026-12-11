/**
 * Interactive Google Cloud Architecture Blueprint ("Manual Wireframe Map") metadata.
 * Every node maps directly to a real file, config, and captured telemetry artifact
 * in the HydroOps LSTM Agent GCP Observability build.
 */
window.BLUEPRINT_NODES = [
  {
    id: "client",
    x: 24, y: 120, w: 148, h: 98,
    zone: "ingress",
    layer: "all",
    icon: "client",
    color: "#1a73e8",
    title: "HydroOps Client",
    subtitle: "HTTPS / JSON Prompt",
    repoFile: "scripts/capture_telemetry.py",
    gcpRole: "External caller (Web UI / Flood Ops API / Field Contractor) sending forecast or data-ingestion requests with client_id and user_tier metadata.",
    buildRelation: "Invokes POST /agent/run on FastAPI with catchment ID, rainfall/warming perturbation, and client attribution tags used downstream in BigQuery cost analytics.",
    costNote: "Firebase Hosting serves this static portfolio UI at $0.00/mo with zero public LLM endpoint exposure (immune to bot/token abuse).",
    snippetTitle: "Request Payload (POST /agent/run)",
    snippet: `POST /agent/run HTTP/1.1
{
  "client_id": "env-agency-uk",
  "user_tier": "enterprise",
  "basin_id": "39001",
  "rain_scale_pct": 25.0,
  "temp_shift_c": 1.0,
  "prompt": "Run Storm Ciara flood-risk briefing..."
}`,
  },
  {
    id: "guardrail",
    x: 204, y: 48, w: 184, h: 102,
    zone: "guardrails",
    layer: "guardrails",
    icon: "shield",
    color: "#d93025",
    title: "Model Armor + DLP",
    subtitle: "Inline Guardrail Shield",
    repoFile: "app/guardrails/model_armor_dlp.py",
    gcpRole: "Inline security layer combining Cloud DLP (PII detection/redaction) and Model Armor (prompt injection & safety policy enforcement).",
    buildRelation: "Runs as the first LangGraph node (`guardrail_node`) before any LLM or MCP tool executes. Redacts EMAIL_ADDRESS, PHONE_NUMBER, and API_KEY infoTypes and short-circuits injection attempts while emitting structured audit logs.",
    costNote: "Blocking injections before planner LLM + MCP calls prevents wasted Gemini tokens and eliminates data-exfiltration risk.",
    snippetTitle: "Inline Guardrail Span & Audit Log",
    snippet: `with tracer.start_as_current_span("guardrail.model_armor_and_dlp") as span:
    span.set_attribute("gcp.dlp.findings_count", len(findings))
    span.set_attribute("gcp.model_armor.injection_score", score)
    span.set_attribute("gcp.model_armor.action", action)
    if action == "BLOCK":
        return "blocked"  # short-circuits LLM & MCP tools`,
  },
  {
    id: "cloudrun",
    x: 204, y: 184, w: 184, h: 122,
    zone: "compute",
    layer: "tracing",
    icon: "server",
    color: "#1a73e8",
    title: "Cloud Run / GKE",
    subtitle: "FastAPI + LangGraph + OTel",
    repoFile: "app/agent/graph.py · infra/cloudrun/service.yaml",
    gcpRole: "Serverless container runtime hosting the FastAPI + LangGraph agent, instrumented with OpenTelemetry GenAI Semantic Conventions (OpenLLMetry / OpenInference / ADK).",
    buildRelation: "Runs `StateGraph` (guardrail → planner → mcp_tools → synthesizer), attaches `CloudTraceSpanExporter`, and exposes `/metrics` for Managed Prometheus (GMP). Includes GKE Deployment + PodMonitoring YAML in `infra/gke/`.",
    costNote: "Cloud Run scales to zero (`minScale: 0`, $0 idle). Avoids ~$73+/mo idle GKE control-plane cost for a portfolio demo while keeping full GKE parity in IaC.",
    snippetTitle: "OTel GenAI SemConv (LangGraph) + Google ADK Equivalent",
    snippet: `# LangGraph / OpenLLMetry (used in app/agent/graph.py)
with tracer.start_as_current_span("gen_ai.chat.planner") as span:
    span.set_attribute("gen_ai.system", "gcp.vertex_ai")
    span.set_attribute("gen_ai.request.model", "gemini-2.5-flash")
    span.set_attribute("gen_ai.usage.input_tokens", in_tok)
    span.set_attribute("gen_ai.usage.output_tokens", out_tok)

# Google ADK Equivalent (1-line native GCP OTel)
# export OTEL_EXPORTER_OTLP_ENDPOINT=https://telemetry.googleapis.com`,
  },
  {
    id: "lstm_mcp",
    x: 204, y: 344, w: 184, h: 108,
    zone: "compute",
    layer: "tracing",
    icon: "brain",
    color: "#0f766e",
    title: "MCP Tools + UK-LSTM",
    subtitle: "Real 332 KB ONNX + EA Data",
    repoFile: "app/tools/lstm_onnx.py · app/tools/mcp_hydrology.py",
    gcpRole: "Remote/local MCP tool plane executing hydrologic data ingestion (CAMELS-GB v2 / EA API / DEFRA WFD) and real CPU inference on the fine-tuned UK-LSTM ONNX model.",
    buildRelation: "Actually executes `assets/uk_lstm/uk_lstm.onnx` via `onnxruntime` (~15–30 ms on CPU) with exact scaler parity to Demo #03, emitting `mcp.tool.*` child spans and latency histograms.",
    costNote: "CPU-only `onnxruntime` on 332 KB weights costs $0 GPU overhead while demonstrating real fine-tuned model + data ingestion observability.",
    snippetTitle: "Real UK-LSTM ONNX MCP Tool Span",
    snippet: `with tracer.start_as_current_span("mcp.tool.invoke_finetuned_lstm") as span:
    forecast = engine.run_forecast(basin_id="39001", rain_scale_pct=25.0)
    span.set_attribute("ml.model.name", "uk_lstm.onnx")
    span.set_attribute("ml.inference.latency_ms", forecast.inference_ms)
    span.set_attribute("hydrology.peak_shift_pct", forecast.peak_shift_pct)`,
  },
  {
    id: "cloud_trace",
    x: 452, y: 48, w: 192, h: 102,
    zone: "observability",
    layer: "tracing",
    icon: "trace",
    color: "#1a73e8",
    title: "Cloud Trace",
    subtitle: "Trace Explorer (OTLP Spans)",
    repoFile: "app/telemetry/otel_setup.py",
    gcpRole: "Managed distributed tracing visualizing end-to-end agent execution trees across LLM calls, guardrails, and MCP tool invocations.",
    buildRelation: "Configured with `CloudTraceSpanExporter(project_id='adrian-cole-demo')`. All 32 spans from the 6 demo runs were exported LIVE to `adrian-cole-demo` Cloud Trace.",
    costNote: "GCP Free Tier covers 2.5M spans/month ($0.00 for this demo).",
    snippetTitle: "Cloud Trace OTel Exporter Setup",
    snippet: `provider = TracerProvider(resource=Resource.create({
    "service.name": "hydroops-lstm-agent",
    "cloud.provider": "gcp",
    "cloud.platform": "gcp_cloud_run",
}))
provider.add_span_processor(
    BatchSpanProcessor(CloudTraceSpanExporter(project_id="adrian-cole-demo"))
)`,
  },
  {
    id: "gcs",
    x: 452, y: 184, w: 192, h: 102,
    zone: "observability",
    layer: "gcs",
    icon: "disk",
    color: "#c26401",
    title: "Cloud Storage (GCS)",
    subtitle: "Payloads >256 KiB Offload",
    repoFile: "app/telemetry/gcs_offload.py",
    gcpRole: "Recommended backing store for large or multimodal prompt/tool payloads—avoids Cloud Logging's 256 KiB entry limit and supports granular GDPR deletion.",
    buildRelation: "In Scenario C, the DEFRA WFD Cycle 3 GeoJSON bundle exceeds the 200 KiB safety threshold, so `maybe_offload_payload()` writes it to `gs://adrian-cole-demo-agent-payloads/traces/<trace_id>/...` and logs only the URI + SHA-256.",
    costNote: "Standard GCS storage is ~$0.02/GB/mo with a 30-day Object Lifecycle delete rule (<$0.01/mo).",
    snippetTitle: ">256 KiB Automatic GCS Offload",
    snippet: `if len(raw_bytes) >= 200 * 1024:  # Cloud Logging hard limit = 256 KiB
    gcs_uri = f"gs://{bucket}/traces/{trace_id}/{span_id}.json"
    blob.upload_from_string(raw_bytes, content_type="application/json")
    span.set_attribute("gcs.payload.uri", gcs_uri)
    span.set_attribute("gcs.payload.sha256", sha256)`,
  },
  {
    id: "monitoring_gmp",
    x: 452, y: 318, w: 192, h: 102,
    zone: "observability",
    layer: "metrics",
    icon: "gauge",
    color: "#188038",
    title: "Cloud Monitoring + GMP",
    subtitle: "AI Dashboards & PromQL",
    repoFile: "app/telemetry/metrics.py · infra/gke/pod_monitoring.yaml",
    gcpRole: "Automatically derives AI resource dashboards (tokens, p95 latency, error rates) and scrapes FastAPI `/metrics` via Managed Service for Prometheus (GMP).",
    buildRelation: "Exposes real `prometheus_client` histograms (`hydroops_mcp_tool_duration_seconds`, `hydroops_llm_tokens_total`) and defines PromQL alert policies in `infra/monitoring/alert_policy.json`.",
    costNote: "GMP eliminates managing Prometheus servers; 150 MiB/mo metrics free tier ($0.00).",
    snippetTitle: "PromQL Alert Query (GMP)",
    snippet: `histogram_quantile(
  0.95,
  sum(rate(hydroops_mcp_tool_duration_seconds_bucket[5m]))
    by (le, tool_name)
) > 1.5`,
  },
  {
    id: "logging_errors",
    x: 452, y: 450, w: 192, h: 100,
    zone: "observability",
    layer: "metrics",
    icon: "logs",
    color: "#d93025",
    title: "Cloud Logging + Errors",
    subtitle: "trace_id Logs & Stack Traces",
    repoFile: "app/telemetry/logging_setup.py",
    gcpRole: "Ingests structured JSON logs with automatic `logging.googleapis.com/trace` correlation and groups Python exceptions in Cloud Error Reporting.",
    buildRelation: "All 28 structured logs were exported LIVE to `adrian-cole-demo` Cloud Logging. Scenario D emits a `ReportedErrorEvent` stack trace for `IngestionTimeoutError`.",
    costNote: "Cloud Logging free tier includes 50 GiB/month per project ($0.00).",
    snippetTitle: "Trace-Correlated Error Reporting JSON",
    snippet: `{
  "severity": "ERROR",
  "logging.googleapis.com/trace": "projects/adrian-cole-demo/traces/<trace_id>",
  "jsonPayload": {
    "@type": "type.googleapis.com/google.devtools.clouderrorreporting.v1beta1.ReportedErrorEvent",
    "serviceContext": { "service": "hydroops-lstm-agent", "version": "1.0.0" },
    "message": "Traceback ... IngestionTimeoutError: HTTP 504"
  }
}`,
  },
  {
    id: "vertex_eval",
    x: 716, y: 120, w: 196, h: 112,
    zone: "analytics",
    layer: "analytics",
    icon: "spark",
    color: "#6d28d9",
    title: "Vertex AI Evaluation",
    subtitle: "Groundedness & Tool-Use",
    repoFile: "eval/vertex_eval.py",
    gcpRole: "Runs managed offline and online evaluations (groundedness, tool-use accuracy, coherence, safety) directly against logged agent traces and GCS payloads.",
    buildRelation: "Scores every captured HydroOps run on a 1–5 rubric, catching Scenario D's tool-use drop (2.3/5) while confirming 4.9/5 groundedness on real UK-LSTM runs.",
    costNote: "Running evaluations in offline batch on sampled traces costs pennies instead of evaluating every live request.",
    snippetTitle: "Vertex AI Evaluation Rubric",
    snippet: `# Offline evaluation against logged traces
metrics = ["groundedness", "tool_use_accuracy", "coherence", "safety"]
# Scenario A (Thames ONNX): composite 4.95 / 5.0 (PASS)
# Scenario D (EA 504 Error): tool_use_accuracy 2.3 / 5.0 (WARN_DEGRADED)`,
  },
  {
    id: "bigquery",
    x: 716, y: 318, w: 196, h: 116,
    zone: "analytics",
    layer: "analytics",
    icon: "warehouse",
    color: "#1a73e8",
    title: "BigQuery Analytics",
    subtitle: "Log Sink, Cost & Drift SQL",
    repoFile: "infra/bigquery/cost_drift_queries.sql",
    gcpRole: "Long-term warehouse (via Cloud Logging Log Sinks / Log Analytics) for querying historical agent trajectories, per-client cost attribution, and drift at scale.",
    buildRelation: "Partitioned & clustered table (`agent_telemetry.agent_runs`) aggregating token burn, p95 latency, GCS offload volume, and USD cost by `client_id` and `model`.",
    costNote: "BigQuery Sandbox / free tier includes 10 GB storage + 1 TB queries/month ($0.00).",
    snippetTitle: "BigQuery Cost Attribution SQL",
    snippet: `SELECT client_id, model, COUNT(*) AS runs,
       SUM(input_tokens + output_tokens) AS tokens,
       ROUND(SUM(estimated_cost_usd), 6) AS cost_usd,
       ROUND(AVG(eval_tool_accuracy), 2) AS avg_tool_acc
FROM \`adrian-cole-demo.agent_telemetry.agent_runs\`
GROUP BY client_id, model ORDER BY cost_usd DESC;`,
  },
];

window.BLUEPRINT_EDGES = [
  { from: "client", to: "guardrail", label: "1. Prompt", color: "#d93025", layer: "guardrails" },
  { from: "guardrail", to: "cloudrun", label: "2. Sanitized", color: "#1a73e8", layer: "guardrails" },
  { from: "cloudrun", to: "lstm_mcp", label: "3. MCP + ONNX", color: "#0f766e", layer: "tracing" },
  { from: "cloudrun", to: "cloud_trace", label: "OTLP Spans", color: "#1a73e8", layer: "tracing" },
  { from: "lstm_mcp", to: "gcs", label: ">256 KiB Offload", color: "#c26401", layer: "gcs" },
  { from: "cloudrun", to: "monitoring_gmp", label: "/metrics Scrape", color: "#188038", layer: "metrics" },
  { from: "cloudrun", to: "logging_errors", label: "JSON + trace_id", color: "#d93025", layer: "metrics" },
  { from: "guardrail", to: "logging_errors", label: "Audit Log", color: "#d93025", layer: "guardrails", dashed: true },
  { from: "cloud_trace", to: "vertex_eval", label: "Traces", color: "#6d28d9", layer: "analytics" },
  { from: "gcs", to: "vertex_eval", label: "Payloads", color: "#6d28d9", layer: "analytics" },
  { from: "logging_errors", to: "bigquery", label: "Log Sink", color: "#1a73e8", layer: "analytics" },
  { from: "vertex_eval", to: "bigquery", label: "Eval Scores", color: "#6d28d9", layer: "analytics" },
];

window.PROMQL_PRESETS = [
  {
    id: "p95_mcp",
    title: "p95 MCP Tool Latency (s)",
    query: 'histogram_quantile(0.95, sum(rate(hydroops_mcp_tool_duration_seconds_bucket[5m])) by (le, tool_name))',
    filterPrefix: "hydroops_mcp_tool_duration_seconds",
    note: "Tracks real UK-LSTM ONNX inference (~30 ms) vs upstream EA API timeout spikes (~320 ms).",
  },
  {
    id: "llm_tokens",
    title: "LLM Token Burn by Model",
    query: 'sum by (model, token_type) (increase(hydroops_llm_tokens_total[1h]))',
    filterPrefix: "hydroops_llm_tokens_total",
    note: "Feeds Cloud Monitoring AI dashboards and FinOps token-budget alerts.",
  },
  {
    id: "guardrails",
    title: "Model Armor & Cloud DLP Verdicts",
    query: 'sum by (service, verdict) (increase(hydroops_guardrail_events_total[1h]))',
    filterPrefix: "hydroops_guardrail_events_total",
    note: "Alerts security teams on spikes in prompt-injection blocks or PII redaction events.",
  },
  {
    id: "gcs_offload",
    title: "GCS Offloaded Payload Bytes (>256 KiB)",
    query: 'sum(increase(hydroops_gcs_offload_bytes_total[24h]))',
    filterPrefix: "hydroops_gcs_offload_bytes_total",
    note: "Audits volume of large/multimodal payloads safely diverted from Cloud Logging to GCS.",
  },
];
