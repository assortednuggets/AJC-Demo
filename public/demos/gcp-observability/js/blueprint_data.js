/**
 * Interactive Google Cloud Architecture Blueprint metadata.
 * Written in plain, scannable language for CV / hiring-manager reviewers,
 * with developer file paths and collapsible "View code" toggles for technical visitors.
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
    subtitle: "User Request",
    hoverText: "Sends a question, catchment choice and weather scenario into the system, tagged with who asked.",
    drawerTitle: "Ingress: Sending a Request",
    drawerSubtitle: "Web App / API Caller",
    flowPath: "Question & settings → Tagged with client name → Sent to safety checks",
    partsTable: [
      ["Request", "Sends the prompt, river catchment and weather changes."],
      ["Client tag", "Labels who made the request so costs can be tracked per team."],
      ["Hosting", "This portfolio page runs as a static site with no open AI endpoint to abuse."],
    ],
    recordedLine: "Client name · user tier · catchment chosen",
    repoFile: "scripts/capture_telemetry.py",
    costNote: "Firebase Hosting serves this demo at £0 a month with zero risk of bot or token abuse.",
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
    subtitle: "Safety & Privacy Shield",
    hoverText: "Checks every prompt for attacks and masks personal details before the AI sees them.",
    drawerTitle: "Guardrails: Safety & Privacy Checks",
    drawerSubtitle: "Model Armor & Cloud DLP",
    flowPath: "Incoming prompt → Mask personal data → Screen for attacks → Allow or block",
    partsTable: [
      ["Personal data", "Emails, phone numbers and API keys are masked before logging or AI use."],
      ["Attack screening", "Prompt-injection attempts are scored and blocked immediately."],
      ["Audit trail", "Every allow, mask or block decision is saved in the security log."],
    ],
    recordedLine: "Decision (Allow / Mask / Block) · attack score · personal data count",
    repoFile: "app/guardrails/model_armor_dlp.py",
    costNote: "Stopping attacks before the AI runs saves wasted model tokens and protects private data.",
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
    subtitle: "Where the Agent Runs",
    hoverText: "Runs the AI agent step by step, times each action, and switches off when idle.",
    drawerTitle: "Compute: Where the Agent Runs",
    drawerSubtitle: "Cloud Run / GKE",
    flowPath: "Safety check → Plan → Run tools → Write answer",
    partsTable: [
      ["Agent", "Each step is run in order. Built with FastAPI and LangGraph."],
      ["Tracking", "Every step is timed and recorded then sent to Cloud Trace."],
      ["Metrics", "Service health for monitoring."],
      ["Kubernetes option", "Setup files are included for GKE."],
    ],
    recordedLine: "AI model used · tokens in · tokens out",
    adkNote: "Google's Agent Development Kit (ADK) offers a simpler, built-in way to do this.",
    repoFile: "app/agent/graph.py · infra/cloudrun/service.yaml · infra/gke/",
    costNote: "Cloud Run switches off when idle, so idle compute costs £0. This avoids about £60–80 a month for an always-on GKE cluster.",
    snippetTitle: "OTel GenAI SemConv (LangGraph) + Google ADK Equivalent",
    snippet: `# LangGraph / OpenLLMetry (used in app/agent/graph.py)
with tracer.start_as_current_span("gen_ai.chat.planner") as span:
    span.set_attribute("gen_ai.system", "gcp.vertex_ai")
    span.set_attribute("gen_ai.request.model", "gemini-2.5-flash")
    span.set_attribute("gen_ai.usage.input_tokens", in_tok)
    span.set_attribute("gen_ai.usage.output_tokens", out_tok)

# Google ADK Equivalent (built-in native GCP OTel)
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
    subtitle: "Model & Data Tools",
    hoverText: "Fetches real river catchment data and runs the actual UK river-flow AI model in milliseconds.",
    drawerTitle: "MCP Tool Calls: Model & River Data",
    drawerSubtitle: "MCP Tool Calls + UK-LSTM ONNX Model",
    flowPath: "Fetch catchment data → Run UK-LSTM model → Return peak flow shift",
    partsTable: [
      ["Data ingestion", "Loads validated UK catchment rainfall and temperature records."],
      ["Real AI model", "Runs the actual 332 KB UK-LSTM model from Demo 03 on CPU."],
      ["Error handling", "Retries if an external river data feed times out, instead of guessing."],
    ],
    recordedLine: "Tool called · run speed (ms) · peak river flow change (%)",
    repoFile: "app/tools/lstm_onnx.py · app/tools/mcp_hydrology.py",
    costNote: "The compact 332 KB model runs on standard CPU in ~30 ms, so no expensive GPU is needed (£0 GPU cost).",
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
    subtitle: "Step-by-Step Timing",
    hoverText: "Shows the full timeline of every step the agent took and how long each part lasted.",
    drawerTitle: "Cloud Trace: Step-by-Step Timing",
    drawerSubtitle: "Google Cloud Trace Explorer",
    flowPath: "Each agent step → Sent via OpenTelemetry → Shown on one timeline",
    partsTable: [
      ["Full timeline", "Displays safety checks, AI calls and MCP tool calls in exact order."],
      ["Bottlenecks", "Makes slow steps or failed tools obvious at a glance."],
      ["Live export", "All 32 traced steps in this demo were exported live to Google Cloud."],
    ],
    recordedLine: "Shared trace ID · start time · duration per step · tokens used",
    repoFile: "app/telemetry/otel_setup.py",
    costNote: "Google Cloud's free tier covers 2.5 million traced steps a month (£0 for this demo).",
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
    subtitle: "Large Files Saved Separately",
    hoverText: "Stores large map or document payloads separately so logs stay fast and within size limits.",
    drawerTitle: "Cloud Storage: Large Payloads",
    drawerSubtitle: "Google Cloud Storage (GCS)",
    flowPath: "Large data (>200 KB) → Saved to Cloud Storage → Short link added to log",
    partsTable: [
      ["Size limit protection", "Cloud Logging caps entries at 256 KB. Large files are moved out automatically."],
      ["Clean links", "Only a lightweight file link and fingerprint are kept in the trace."],
      ["Easy deletion", "Supports automatic 30-day cleanup and individual GDPR deletion."],
    ],
    recordedLine: "Storage file link · file size (KB) · SHA-256 fingerprint · retention rule",
    repoFile: "app/telemetry/gcs_offload.py",
    costNote: "Standard storage costs about £0.015 per GB a month, with automatic 30-day deletion (under £0.01/mo).",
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
    subtitle: "Live Service Health",
    hoverText: "Tracks speed, token usage and error rates, and alerts the team if the service slows down.",
    drawerTitle: "Monitoring: Live Service Health",
    drawerSubtitle: "Cloud Monitoring & Managed Prometheus",
    flowPath: "Service metrics → Collected automatically → Dashboards & alerts",
    partsTable: [
      ["AI dashboards", "Tracks token use, response speed and error rates automatically."],
      ["Managed Prometheus", "Reads custom service metrics without needing to run Prometheus servers."],
      ["Alerts", "Flags slow tools or rising error rates before users notice."],
    ],
    recordedLine: "Response speed (p95) · tokens used · error rate · guardrail counts",
    repoFile: "app/telemetry/metrics.py · infra/gke/pod_monitoring.yaml",
    costNote: "Free tier includes 150 MB of metrics a month with no monitoring servers to manage (£0).",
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
    subtitle: "Linked Logs & Errors",
    hoverText: "Keeps searchable event logs linked to each trace and groups code errors automatically.",
    drawerTitle: "Logs & Errors: Linked Records",
    drawerSubtitle: "Cloud Logging & Error Reporting",
    flowPath: "Structured log → Tagged with trace ID → Errors grouped automatically",
    partsTable: [
      ["Linked logs", "Every log line shares the exact trace ID, so you can jump straight to the timeline."],
      ["Grouped errors", "Code crashes are grouped into one clear alert with the full error trace."],
      ["Live export", "All 28 log entries in this demo were exported live to Google Cloud."],
    ],
    recordedLine: "Timestamp · severity · trace ID · full error trace on failure",
    repoFile: "app/telemetry/logging_setup.py",
    costNote: "Cloud Logging includes 50 GB of free logs per month (£0 for this demo).",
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
    subtitle: "Answer Quality Scoring",
    hoverText: "Scores every AI answer for accuracy, tool use, clarity and safety so drops are caught early.",
    drawerTitle: "Evaluation: Scoring Every Answer",
    drawerSubtitle: "Vertex AI GenAI Evaluation Service",
    flowPath: "Saved traces & files → Scored on 4 checks → Pass or warning flag",
    partsTable: [
      ["Four checks", "Scores Groundedness, Tool-Use Accuracy, Coherence and Safety out of 5."],
      ["Catches issues", "Flags Scenario D's tool timeout (2.3/5) even though the reply sounded polite."],
      ["Batch mode", "Runs offline on saved traces so it never slows down live users."],
    ],
    recordedLine: "4 quality scores (1–5) · overall score · pass or warning verdict",
    repoFile: "eval/vertex_eval.py",
    costNote: "Scoring saved traces in batches costs pennies rather than running on every single live click.",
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
    subtitle: "Cost & Speed Over Time",
    hoverText: "Stores long-term history so teams can compare costs, speed and quality across clients.",
    drawerTitle: "Analytics: Cost & Speed History",
    drawerSubtitle: "BigQuery Log Analytics",
    flowPath: "Logs & scores → Streamed to BigQuery → Cost & trend reports",
    partsTable: [
      ["Cost per client", "Shows exact token use and spend broken down by team and AI model."],
      ["Speed & drift", "Tracks whether answers get slower or less accurate over weeks."],
      ["Standard SQL", "Easy for analysts and finance teams to query at any scale."],
    ],
    recordedLine: "Client · AI model · total tokens · cost · speed · average quality score",
    repoFile: "infra/bigquery/cost_drift_queries.sql",
    costNote: "BigQuery's free tier includes 10 GB of storage and 1 TB of queries every month (£0).",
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
  { from: "guardrail", to: "cloudrun", label: "2. Checked", color: "#1a73e8", layer: "guardrails" },
  { from: "cloudrun", to: "lstm_mcp", label: "3. Model & Data", color: "#0f766e", layer: "tracing" },
  { from: "cloudrun", to: "cloud_trace", label: "Timings", color: "#1a73e8", layer: "tracing" },
  { from: "lstm_mcp", to: "gcs", label: "Large Files", color: "#c26401", layer: "gcs" },
  { from: "cloudrun", to: "monitoring_gmp", label: "Health", color: "#188038", layer: "metrics" },
  { from: "cloudrun", to: "logging_errors", label: "Logs", color: "#d93025", layer: "metrics" },
  { from: "guardrail", to: "logging_errors", label: "Safety Log", color: "#d93025", layer: "guardrails", dashed: true },
  { from: "cloud_trace", to: "vertex_eval", label: "Traces", color: "#6d28d9", layer: "analytics" },
  { from: "gcs", to: "vertex_eval", label: "Files", color: "#6d28d9", layer: "analytics" },
  { from: "logging_errors", to: "bigquery", label: "Log Sink", color: "#1a73e8", layer: "analytics" },
  { from: "vertex_eval", to: "bigquery", label: "Scores", color: "#6d28d9", layer: "analytics" },
];

window.PROMQL_PRESETS = [
  {
    id: "p95_mcp",
    title: "Tool Speed (p95)",
    query: 'histogram_quantile(0.95, sum(rate(hydroops_mcp_tool_duration_seconds_bucket[5m])) by (le, tool_name))',
    filterPrefix: "hydroops_mcp_tool_duration_seconds",
    note: "Compares fast UK-LSTM model runs (~30 ms) against external river data timeouts (~320 ms).",
  },
  {
    id: "llm_tokens",
    title: "AI Token Usage",
    query: 'sum by (model, token_type) (increase(hydroops_llm_tokens_total[1h]))',
    filterPrefix: "hydroops_llm_tokens_total",
    note: "Feeds Cloud Monitoring dashboards and budget alerts.",
  },
  {
    id: "guardrails",
    title: "Safety & Privacy Checks",
    query: 'sum by (service, verdict) (increase(hydroops_guardrail_events_total[1h]))',
    filterPrefix: "hydroops_guardrail_events_total",
    note: "Alerts the team if attack blocks or personal-data redactions spike.",
  },
  {
    id: "gcs_offload",
    title: "Large Files Saved to Storage",
    query: 'sum(increase(hydroops_gcs_offload_bytes_total[24h]))',
    filterPrefix: "hydroops_gcs_offload_bytes_total",
    note: "Tracks large payloads safely saved to Cloud Storage instead of Cloud Logging.",
  },
];
