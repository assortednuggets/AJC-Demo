/* GCP Agent Observability Studio — Interactive Blueprint & Real Telemetry Explorer */
(function () {
  let BUNDLE = null;
  let ACTIVE_RUN_IDX = 0;
  let SELECTED_NODE_ID = "cloudrun";
  let ACTIVE_LAYER = "all";
  let ACTIVE_SPAN_IDX = 0;
  let ACTIVE_PROMQL = "p95_mcp";
  let PLAY_TIMER = null;

  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  function getActiveRun() {
    return BUNDLE ? BUNDLE.runs[ACTIVE_RUN_IDX] : null;
  }

  /* Crisp Google-manual-style hardware/cloud SVG icons (32x32 viewBox) */
  function nodeIconSvg(kind, color) {
    switch (kind) {
      case "client":
        return `<rect x="4" y="5" width="24" height="16" rx="2" fill="none" stroke="${color}" stroke-width="2"/>
                <line x1="2" y1="25" x2="30" y2="25" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
                <line x1="12" y1="21" x2="20" y2="21" stroke="${color}" stroke-width="2"/>`;
      case "shield":
        return `<path d="M16 3 L27 7 V15 C27 22 22 26.5 16 29 C10 26.5 5 22 5 15 V7 Z" fill="${color}18" stroke="${color}" stroke-width="2"/>
                <path d="M11 16 L14.5 19.5 L21.5 12.5" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
      case "server":
        return `<rect x="4" y="4" width="24" height="10" rx="2" fill="${color}15" stroke="${color}" stroke-width="1.9"/>
                <rect x="4" y="18" width="24" height="10" rx="2" fill="${color}15" stroke="${color}" stroke-width="1.9"/>
                <circle cx="9" cy="9" r="1.5" fill="${color}"/><circle cx="14" cy="9" r="1.5" fill="${color}"/>
                <circle cx="9" cy="23" r="1.5" fill="${color}"/><line x1="18" y1="23" x2="24" y2="23" stroke="${color}" stroke-width="1.8"/>`;
      case "brain":
        return `<rect x="7" y="7" width="18" height="18" rx="3" fill="${color}18" stroke="${color}" stroke-width="2"/>
                <circle cx="16" cy="16" r="4" fill="${color}"/>
                <line x1="11" y1="3" x2="11" y2="7" stroke="${color}" stroke-width="2"/><line x1="21" y1="3" x2="21" y2="7" stroke="${color}" stroke-width="2"/>
                <line x1="11" y1="25" x2="11" y2="29" stroke="${color}" stroke-width="2"/><line x1="21" y1="25" x2="21" y2="29" stroke="${color}" stroke-width="2"/>
                <line x1="3" y1="12" x2="7" y2="12" stroke="${color}" stroke-width="2"/><line x1="25" y1="20" x2="29" y2="20" stroke="${color}" stroke-width="2"/>`;
      case "trace":
        return `<rect x="4" y="6" width="24" height="4" rx="2" fill="${color}"/>
                <rect x="8" y="14" width="16" height="4" rx="2" fill="${color}bb"/>
                <rect x="13" y="22" width="14" height="4" rx="2" fill="${color}88"/>
                <line x1="6" y1="10" x2="6" y2="24" stroke="${color}" stroke-width="1.5" stroke-dasharray="2 2"/>`;
      case "disk":
        return `<ellipse cx="16" cy="8" rx="11" ry="4" fill="${color}22" stroke="${color}" stroke-width="2"/>
                <path d="M5 8 V24 C5 26.2 10 28 16 28 C22 28 27 26.2 27 24 V8" fill="none" stroke="${color}" stroke-width="2"/>
                <path d="M5 16 C5 18.2 10 20 16 20 C22 20 27 18.2 27 16" fill="none" stroke="${color}" stroke-width="1.6"/>`;
      case "gauge":
        return `<path d="M5 23 A12 12 0 1 1 27 23" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>
                <line x1="16" y1="20" x2="23" y2="12" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>
                <circle cx="16" cy="20" r="2.4" fill="${color}"/>`;
      case "logs":
        return `<rect x="4" y="4" width="24" height="24" rx="3" fill="${color}14" stroke="${color}" stroke-width="2"/>
                <line x1="9" y1="11" x2="23" y2="11" stroke="${color}" stroke-width="2"/>
                <line x1="9" y1="16" x2="20" y2="16" stroke="${color}" stroke-width="2"/>
                <line x1="9" y1="21" x2="16" y2="21" stroke="${color}" stroke-width="2"/>`;
      case "spark":
        return `<path d="M16 3 L19.5 12.5 L29 16 L19.5 19.5 L16 29 L12.5 19.5 L3 16 L12.5 12.5 Z" fill="${color}22" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`;
      case "warehouse":
        return `<ellipse cx="16" cy="7" rx="11" ry="3.8" fill="${color}22" stroke="${color}" stroke-width="2"/>
                <path d="M5 7 V24 C5 26.2 10 28 16 28 C22 28 27 26.2 27 24 V7" fill="none" stroke="${color}" stroke-width="2"/>
                <rect x="11" y="15" width="3" height="8" fill="${color}"/>
                <rect x="15" y="12" width="3" height="11" fill="${color}"/>
                <rect x="19" y="17" width="3" height="6" fill="${color}"/>`;
      default:
        return `<circle cx="16" cy="16" r="10" fill="${color}22" stroke="${color}" stroke-width="2"/>`;
    }
  }

  function liveMetricForNode(nodeId, run) {
    if (!run) return "Loading...";
    const secs = (run.total_duration_ms / 1000).toFixed(2);
    const toks = (run.total_input_tokens + run.total_output_tokens).toLocaleString();
    const gbpCost = (run.estimated_cost_usd * 0.79).toFixed(6);
    const totalGbp = (BUNDLE.summary.total_cost_usd * 0.79).toFixed(4);
    switch (nodeId) {
      case "client":
        return `${run.client_id} (${run.user_tier}) · Catchment ${run.basin_id}`;
      case "guardrail": {
        const g = run.guardrail;
        const label = g.action === "BLOCK" ? "Blocked" : g.action === "REDACT_AND_ALLOW" ? "Masked & allowed" : "Clean";
        return `${label} · ${g.pii_findings.length} personal details · Attack score ${g.injection_score}`;
      }
      case "cloudrun":
        return `${secs} seconds · ${toks} tokens · £${gbpCost}`;
      case "lstm_mcp":
        if (run.error) return `River data feed timed out (504 after 2 retries)`;
        if (!run.lstm_forecast) return `Skipped (request blocked by safety shield)`;
        return `Peak flow ${run.lstm_forecast.peak_shift_pct >= 0 ? "+" : ""}${run.lstm_forecast.peak_shift_pct}% in ${run.lstm_forecast.inference_ms} ms`;
      case "cloud_trace":
        return `${run.spans.length} steps timed · live in Cloud Trace`;
      case "gcs":
        if (run.bundle_result) {
          const kb = Math.round(run.bundle_result.payload_ref.bytes_size / 1024);
          return `${kb} KB saved separately (over 256 KB log cap)`;
        }
        return `Standby (small payload kept in log)`;
      case "monitoring_gmp":
        return `${BUNDLE.summary.total_runs} runs tracked · ${BUNDLE.summary.total_tokens.toLocaleString()} tokens`;
      case "logging_errors":
        return `${run.logs.length} linked logs${run.error ? " · 1 grouped error" : " · 0 errors"}`;
      case "vertex_eval": {
        const vLabel = run.evaluation.verdict === "PASS" ? "Pass" : "Warning";
        return `Score ${run.evaluation.composite_score} / 5 (${vLabel})`;
      }
      case "bigquery":
        return `4 clients tracked · £${totalGbp} total cost`;
      default:
        return "";
    }
  }

  function isNodeActiveInRun(nodeId, run) {
    if (!run) return true;
    if (run.guardrail.action === "BLOCK") {
      return ["client", "guardrail", "cloudrun", "cloud_trace", "monitoring_gmp", "logging_errors", "vertex_eval", "bigquery"].includes(nodeId);
    }
    if (nodeId === "gcs") return Boolean(run.bundle_result);
    return true;
  }

  function renderKpis() {
    const run = getActiveRun();
    const s = BUNDLE.summary;
    const g = run.guardrail;
    const fc = run.lstm_forecast;
    const el = document.getElementById("kpiStrip");
    el.innerHTML = `
      <div class="kpi">
        <div class="kpi-label">Active Trace Duration</div>
        <div class="kpi-val">${run.total_duration_ms} ms</div>
        <div class="kpi-sub">${run.spans.length} OTel spans · live GCP</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">UK-LSTM Model</div>
        <div class="kpi-val">${fc ? (fc.peak_shift_pct >= 0 ? "+" : "") + fc.peak_shift_pct + "%" : (run.error ? "504 Skip" : "Blocked")}</div>
        <div class="kpi-sub">${fc ? fc.inference_ms + " ms CPU · " + fc.basin_id : "Protected execution"}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Guardrail Verdict</div>
        <div class="kpi-val" style="color:${g.action === "BLOCK" ? "var(--gcp-red)" : g.action === "REDACT_AND_ALLOW" ? "var(--gcp-amber)" : "var(--gcp-green)"}">${g.action}</div>
        <div class="kpi-sub">PII: ${g.pii_findings.length} · Inj: ${g.injection_score}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">GCS >256 KiB Offload</div>
        <div class="kpi-val">${run.bundle_result ? (run.bundle_result.payload_ref.bytes_size / 1024).toFixed(0) + " KiB" : "Inline"}</div>
        <div class="kpi-sub">${run.bundle_result ? "Offloaded to GCS URI" : "Below 200 KiB threshold"}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Vertex AI Eval Score</div>
        <div class="kpi-val">${run.evaluation.composite_score} / 5.0</div>
        <div class="kpi-sub">${run.evaluation.verdict}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Ongoing Portfolio Cost</div>
        <div class="kpi-val" style="color:var(--gcp-green)">£0 / mo</div>
        <div class="kpi-sub">6 real runs · £${(s.total_cost_usd * 0.79).toFixed(4)} capture</div>
      </div>
    `;
  }

  function renderBlueprint(highlightNodeId) {
    const run = getActiveRun();
    const svg = document.getElementById("blueprintSvg");
    const nodes = window.BLUEPRINT_NODES;
    const edges = window.BLUEPRINT_EDGES;
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));

    // GCP Manual Swimlane Zones
    const zones = `
      <rect x="12" y="16" width="172" height="546" rx="10" fill="#ffffffaa" stroke="#cbd5e1" stroke-dasharray="5 4"/>
      <text x="22" y="34" font-size="10.5" font-weight="700" fill="#475569" letter-spacing="0.06em">INGRESS / CLIENT</text>

      <rect x="192" y="16" width="210" height="546" rx="10" fill="#e8f0fe44" stroke="#93c5fd" stroke-dasharray="5 4"/>
      <text x="204" y="34" font-size="10.5" font-weight="700" fill="#174ea6" letter-spacing="0.06em">1. RUNTIME, GUARDRAILS &amp; MCP</text>

      <rect x="436" y="16" width="224" height="546" rx="10" fill="#e6f4ea44" stroke="#86efac" stroke-dasharray="5 4"/>
      <text x="448" y="34" font-size="10.5" font-weight="700" fill="#137333" letter-spacing="0.06em">2. GOOGLE CLOUD OBSERVABILITY</text>

      <rect x="698" y="16" width="230" height="546" rx="10" fill="#f3e8ff44" stroke="#c4b5fd" stroke-dasharray="5 4"/>
      <text x="710" y="34" font-size="10.5" font-weight="700" fill="#5b21b6" letter-spacing="0.06em">3. EVAL &amp; WAREHOUSE ANALYTICS</text>
    `;

    // Arrowhead markers
    const defs = `
      <defs>
        <marker id="arr-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 1 L10 5 L0 9 Z" fill="#1a73e8"/>
        </marker>
        <marker id="arr-red" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 1 L10 5 L0 9 Z" fill="#d93025"/>
        </marker>
        <marker id="arr-green" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 1 L10 5 L0 9 Z" fill="#188038"/>
        </marker>
        <marker id="arr-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 1 L10 5 L0 9 Z" fill="#c26401"/>
        </marker>
        <marker id="arr-teal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 1 L10 5 L0 9 Z" fill="#0f766e"/>
        </marker>
        <marker id="arr-purple" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 1 L10 5 L0 9 Z" fill="#6d28d9"/>
        </marker>
      </defs>
    `;

    const markerFor = (c) => {
      if (c === "#d93025") return "url(#arr-red)";
      if (c === "#188038") return "url(#arr-green)";
      if (c === "#c26401") return "url(#arr-amber)";
      if (c === "#0f766e") return "url(#arr-teal)";
      if (c === "#6d28d9") return "url(#arr-purple)";
      return "url(#arr-blue)";
    };

    const edgeMarkup = edges
      .map((e) => {
        const a = byId[e.from];
        const b = byId[e.to];
        let x1, y1, x2, y2, midX, midY, d;

        if (a.x === b.x) {
          // Vertical connection in same column
          x1 = a.x + a.w / 2;
          y1 = a.y + a.h;
          x2 = b.x + b.w / 2;
          y2 = b.y;
          midX = x1 + 6;
          midY = (y1 + y2) / 2;
          d = `M ${x1} ${y1} L ${x2} ${y2}`;
        } else {
          // Left-to-right orthogonal/bezier pipe
          x1 = a.x + a.w;
          y1 = a.y + a.h / 2;
          x2 = b.x;
          y2 = b.y + b.h / 2;
          const cx = (x1 + x2) / 2;
          midX = cx;
          midY = (y1 + y2) / 2 - 6;
          d = `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`;
        }

        const layerMatch = ACTIVE_LAYER === "all" || e.layer === ACTIVE_LAYER;
        const runActive = isNodeActiveInRun(e.from, run) && isNodeActiveInRun(e.to, run);
        const dimmed = !layerMatch || !runActive;
        const isFlowing =
          !dimmed &&
          (highlightNodeId === e.from || highlightNodeId === e.to || ACTIVE_LAYER !== "all");

        return `
          <g class="bp-edge ${dimmed ? "dimmed" : ""}">
            <path d="${d}" fill="none" stroke="${e.color}" stroke-width="${isFlowing ? 2.6 : 1.8}"
                  class="${isFlowing ? "bp-edge-active" : ""}"
                  ${e.dashed && !isFlowing ? 'stroke-dasharray="4 4"' : ""}
                  marker-end="${markerFor(e.color)}" />
            <rect x="${midX - 38}" y="${midY - 9}" width="76" height="16" rx="4" fill="#ffffffea" stroke="${e.color}44"/>
            <text x="${midX}" y="${midY + 2}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${e.color}">${esc(e.label)}</text>
          </g>
        `;
      })
      .join("");

    const nodeMarkup = nodes
      .map((n) => {
        const layerMatch = ACTIVE_LAYER === "all" || n.layer === "all" || n.layer === ACTIVE_LAYER;
        const runActive = isNodeActiveInRun(n.id, run);
        const dimmed = !layerMatch || !runActive;
        const selected = n.id === SELECTED_NODE_ID || n.id === highlightNodeId;
        const liveText = liveMetricForNode(n.id, run);
        const shortLive = liveText.length > 29 ? liveText.slice(0, 28) + "…" : liveText;

        return `
          <g class="bp-node ${dimmed ? "dimmed" : ""} ${selected ? "selected" : ""}"
             data-node-id="${n.id}" transform="translate(${n.x}, ${n.y})">
            <rect class="bp-card-rect" x="0" y="0" width="${n.w}" height="${n.h}" rx="10"
                  fill="#ffffff" stroke="${selected ? n.color : "#cbd5e1"}" stroke-width="${selected ? 2.6 : 1.5}"/>
            <rect x="0" y="0" width="${n.w}" height="6" rx="4" fill="${n.color}"/>
            <g transform="translate(10, 15) scale(0.95)">
              ${nodeIconSvg(n.icon, n.color)}
            </g>
            <text x="46" y="30" font-size="12" font-weight="800" fill="#0f172a">${esc(n.title)}</text>
            <text x="46" y="45" font-size="10" font-weight="600" fill="#475569">${esc(n.subtitle)}</text>
            <rect x="8" y="${n.h - 28}" width="${n.w - 16}" height="20" rx="5" fill="${n.color}12"/>
            <text x="14" y="${n.h - 14}" font-size="9.3" font-family="ui-monospace, Menlo, monospace" font-weight="600" fill="${n.color}">${esc(shortLive)}</text>
          </g>
        `;
      })
      .join("");

    svg.innerHTML = defs + zones + edgeMarkup + nodeMarkup;

    // Bind hover popup & click drawer
    const wrap = document.getElementById("blueprintWrap");
    const tt = document.getElementById("bpTooltip");
    svg.querySelectorAll(".bp-node").forEach((el) => {
      const id = el.getAttribute("data-node-id");
      const node = byId[id];
      el.addEventListener("mouseenter", () => {
        tt.innerHTML = `
          <strong>${esc(node.title)} — ${esc(node.subtitle)}</strong>
          <div>${esc(node.hoverText || node.gcpRole)}</div>
          <div class="tt-metric">${esc(liveMetricForNode(id, run))}</div>
          <div style="margin-top:4px;font-size:10.5px;color:#cbd5e1;">Click for details →</div>
        `;
        tt.style.display = "block";
      });
      el.addEventListener("mousemove", (ev) => {
        const rect = wrap.getBoundingClientRect();
        let left = ev.clientX - rect.left + 16;
        let top = ev.clientY - rect.top + 14;
        if (left + 295 > rect.width) left = Math.max(8, ev.clientX - rect.left - 305);
        if (top + 150 > rect.height) top = Math.max(8, ev.clientY - rect.top - 155);
        tt.style.left = left + "px";
        tt.style.top = top + "px";
      });
      el.addEventListener("mouseleave", () => {
        tt.style.display = "none";
      });
      el.addEventListener("click", () => {
        SELECTED_NODE_ID = id;
        renderBlueprint();
        renderNodeDrawer();
      });
    });
  }

  function renderNodeDrawer() {
    const run = getActiveRun();
    const node = window.BLUEPRINT_NODES.find((n) => n.id === SELECTED_NODE_ID) || window.BLUEPRINT_NODES[2];
    const drawer = document.getElementById("nodeDrawer");

    const codeToggleHtml = `
      <details class="code-toggle">
        <summary>View code — ${esc(node.snippetTitle)}</summary>
        <div class="code-block" style="margin-top:8px;">${esc(node.snippet)}</div>
      </details>
    `;

    if (node.partsTable) {
      const rowsHtml = node.partsTable
        .map(([part, impact]) => `<tr><td><strong>${esc(part)}</strong></td><td>${esc(impact)}</td></tr>`)
        .join("");

      drawer.innerHTML = `
        <div style="margin-bottom:10px;">
          <span class="badge b-blue">${esc(node.zone.toUpperCase())}</span>
          <h2 style="margin:6px 0 2px;">${esc(node.drawerTitle || node.title)}</h2>
          <div class="muted" style="font-style:italic;">${esc(node.drawerSubtitle || node.subtitle)}</div>
        </div>

        <div style="padding:9px 11px;border-radius:8px;background:var(--alt);border:1px solid var(--border);margin-bottom:12px;font-size:12px;">
          <strong>Selected run</strong><br/>
          <span style="font-family:ui-monospace,Menlo,monospace;color:var(--gcp-blue);">${esc(liveMetricForNode(node.id, run))}</span>
        </div>

        <h3>What happens here</h3>
        <div style="padding:8px 10px;border-radius:8px;background:var(--gcp-blue-soft);color:#174ea6;font-size:12.5px;font-weight:600;margin-bottom:12px;">
          ${esc(node.flowPath)}
        </div>

        <table class="drawer-table" style="margin-bottom:12px;">
          <thead><tr><th>Part</th><th>Impact line</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>

        <h3>What gets recorded</h3>
        <p class="muted" style="margin:0 0 4px;">${esc(node.recordedLine)}</p>
        ${node.adkNote ? `<p class="muted" style="margin:0 0 12px;font-style:italic;">${esc(node.adkNote)}</p>` : ""}

        <h3>Running cost</h3>
        <p class="muted" style="margin:0 0 12px;">${esc(node.costNote)}</p>

        <h3>For developers</h3>
        <div class="muted" style="margin-bottom:10px;font-family:ui-monospace,Menlo,monospace;font-size:11.5px;">${esc(node.repoFile)}</div>

        ${codeToggleHtml}
      `;
      return;
    }

    drawer.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
        <div>
          <span class="badge b-blue">${esc(node.zone.toUpperCase())}</span>
          <h2 style="margin:6px 0 2px;">${esc(node.title)}</h2>
          <div class="muted">${esc(node.subtitle)}</div>
        </div>
      </div>

      <div style="padding:9px 11px;border-radius:8px;background:var(--alt);border:1px solid var(--border);margin-bottom:10px;font-size:12px;">
        <strong>Active Trace Status:</strong><br/>
        <span style="font-family:ui-monospace,Menlo,monospace;color:var(--gcp-blue);">${esc(liveMetricForNode(node.id, run))}</span>
      </div>

      <h3>How This Relates to the Actual Build</h3>
      <p class="muted" style="margin-top:0;">${esc(node.buildRelation)}</p>
      <div class="muted" style="margin-bottom:10px;"><strong>Repo File:</strong> <code>${esc(node.repoFile)}</code></div>

      ${codeToggleHtml}

      <h3 style="margin-top:12px;">Cost &amp; Production Note</h3>
      <p class="muted" style="margin:0;">${esc(node.costNote)}</p>
    `;
  }

  function renderTraceTab() {
    const run = getActiveRun();
    const wf = document.getElementById("waterfallList");
    const totalMs = Math.max(run.total_duration_ms || 1, 1);

    const spanColor = (sp) => {
      if (sp.status === "ERROR") return "#d93025";
      if (sp.name.includes("guardrail")) return "#c26401";
      if (sp.name.includes("gen_ai")) return "#6d28d9";
      if (sp.name.includes("mcp.tool")) return "#0f766e";
      return "#1a73e8";
    };

    if (ACTIVE_SPAN_IDX >= run.spans.length) ACTIVE_SPAN_IDX = 0;

    wf.innerHTML = run.spans
      .map((sp, i) => {
        const leftPct = Math.min(95, (sp.offset_ms / totalMs) * 100);
        const widthPct = Math.max(2.5, Math.min(100 - leftPct, (sp.duration_ms / totalMs) * 100));
        const indent = sp.parent_span_id ? "↳ " : "";
        return `
          <div class="wf-row ${i === ACTIVE_SPAN_IDX ? "active" : ""}" onclick="window.selectSpan(${i})">
            <div class="wf-name" title="${esc(sp.name)}">${indent}${esc(sp.name)}</div>
            <div class="wf-track">
              <div class="wf-bar" style="left:${leftPct.toFixed(1)}%;width:${widthPct.toFixed(1)}%;background:${spanColor(sp)};"></div>
            </div>
            <div class="wf-dur">${sp.duration_ms} ms</div>
          </div>
        `;
      })
      .join("");

    const sp = run.spans[ACTIVE_SPAN_IDX] || run.spans[0];
    document.getElementById("spanDetail").innerHTML = sp
      ? `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
          <strong><code>${esc(sp.name)}</code></strong>
          <span class="badge ${sp.status === "ERROR" ? "b-red" : "b-green"}">${esc(sp.status)} · ${sp.duration_ms} ms</span>
        </div>
        <div class="muted" style="margin-bottom:8px;">
          <code>trace_id=${esc(sp.trace_id)}</code><br/>
          <code>span_id=${esc(sp.span_id)}</code> · <code>offset=${sp.offset_ms} ms</code>
        </div>
        <h3>OpenTelemetry GenAI &amp; Tool Attributes</h3>
        <div class="code-light">${esc(JSON.stringify(sp.attributes, null, 2))}</div>
        ${sp.events.length ? `<h3 style="margin-top:10px;">Span Events (${sp.events.length})</h3><div class="code-light">${esc(JSON.stringify(sp.events, null, 2))}</div>` : ""}
      `
      : "<p class='muted'>No spans found.</p>";

    // Real UK-LSTM Hydrograph SVG (when present)
    const hydroCard = document.getElementById("hydroCard");
    const fc = run.lstm_forecast;
    if (fc && fc.sample_dates && fc.sample_dates.length) {
      hydroCard.style.display = "block";
      const maxVal = Math.max(...fc.sample_scenario_mm, ...fc.sample_baseline_mm, 0.1);
      const pts = (arr) =>
        arr
          .map((v, idx) => {
            const x = 36 + (idx / Math.max(1, arr.length - 1)) * 544;
            const y = 162 - (v / maxVal) * 136;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(" ");
      document.getElementById("hydroMeta").innerHTML = `
        <strong>${esc(fc.basin_name)}</strong> · Model <code>${esc(fc.model_id)}</code> ·
        Baseline Peak: <strong>${fc.baseline_peak_mm} mm/d</strong> → Perturbed (+${fc.rain_scale_pct}% rain, +${fc.temp_shift_c}°C):
        <strong style="color:var(--gcp-blue);">${fc.scenario_peak_mm} mm/d (${fc.peak_shift_pct >= 0 ? "+" : ""}${fc.peak_shift_pct}%)</strong>
        computed in <strong>${fc.inference_ms} ms</strong> on CPU.
      `;
      document.getElementById("hydroSvg").innerHTML = `
        <line x1="36" y1="162" x2="580" y2="162" stroke="#cbd5e1"/>
        <line x1="36" y1="26" x2="36" y2="162" stroke="#cbd5e1"/>
        <polyline fill="none" stroke="#64748b" stroke-width="2" stroke-dasharray="4 3" points="${pts(fc.sample_baseline_mm)}"/>
        <polyline fill="none" stroke="#1a73e8" stroke-width="2.6" points="${pts(fc.sample_scenario_mm)}"/>
        <text x="42" y="20" font-size="11" font-weight="700" fill="#1a73e8">━ Perturbed Storm Scenario (Real uk_lstm.onnx)</text>
        <text x="340" y="20" font-size="11" font-weight="600" fill="#64748b">┅ Baseline Hydrograph</text>
        <text x="36" y="180" font-size="10" fill="#64748b">${esc(fc.sample_dates[0])}</text>
        <text x="515" y="180" font-size="10" fill="#64748b">${esc(fc.sample_dates[fc.sample_dates.length - 1])}</text>
      `;
    } else {
      hydroCard.style.display = "none";
    }

    // GCS Payload Offload Inspector
    const gcsBox = document.getElementById("gcsOffloadBox");
    if (run.bundle_result) {
      const ref = run.bundle_result.payload_ref;
      const pctOfLimit = Math.round((ref.bytes_size / 262144) * 100);
      gcsBox.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <span class="badge b-amber">OFFLOADED TO GCS · ${pctOfLimit}% OF CLOUD LOGGING 256 KiB CAP</span>
          <span class="muted">SHA-256: <code>${esc(ref.sha256.slice(0, 18))}…</code></span>
        </div>
        <div class="muted" style="margin-bottom:8px;">
          <strong>GCS URI:</strong> <code>${esc(ref.gcs_uri)}</code><br/>
          <strong>Size:</strong> ${ref.bytes_size.toLocaleString()} bytes (${(ref.bytes_size / 1024).toFixed(1)} KiB) vs Cloud Logging hard cap 262,144 bytes (256 KiB)<br/>
          <strong>Retention:</strong> <code>${esc(ref.retention_policy)}</code>
        </div>
        <div class="code-light">${esc(ref.preview)}</div>
      `;
    } else {
      gcsBox.innerHTML = `
        <p class="muted" style="margin:0;">
          This scenario's payloads are below the 200 KiB offload threshold and remained inline.
          Switch to <strong>Scenario C (Large WFD GeoJSON Bundle)</strong> in the top bar to inspect a live >256 KiB GCS offload!
        </p>
      `;
    }
  }

  function renderGuardrailsTab() {
    const run = getActiveRun();
    const g = run.guardrail;
    const badgeCls = g.action === "BLOCK" ? "b-red" : g.action === "REDACT_AND_ALLOW" ? "b-amber" : "b-green";

    const highlightedSanitized = esc(g.sanitized_prompt).replace(
      /\[REDACTED:[A-Z0-9_]+\]/g,
      (m) => `<span class="redact-tag">${m}</span>`
    );

    document.getElementById("guardrailVerdictHeader").innerHTML = `
      <span class="badge ${badgeCls}">${esc(g.action)}</span>
      <span class="muted">Model Armor Injection Score: <strong>${g.injection_score}</strong> · Cloud DLP Findings: <strong>${g.pii_findings.length}</strong> · Inline Overhead: <strong>${g.latency_ms} ms</strong></span>
    `;
    document.getElementById("rawPromptBox").textContent = g.original_prompt;
    document.getElementById("sanitizedPromptBox").innerHTML = highlightedSanitized;

    const dlpRows = g.pii_findings.length
      ? g.pii_findings
          .map(
            (f) => `<tr><td><code>${esc(f.info_type)}</code></td><td><span class="badge b-red">${esc(f.likelihood)}</span></td><td><code>${esc(f.quote_masked)}</code></td></tr>`
          )
          .join("")
      : `<tr><td colspan="3" class="muted">No PII entities detected in this scenario. Try Scenario B or B2 to inspect live Cloud DLP redaction.</td></tr>`;

    document.getElementById("dlpFindingsBody").innerHTML = dlpRows;

    const auditLog = run.logs.find((l) => l.component === "guardrails") || run.logs[0];
    document.getElementById("guardrailAuditJson").textContent = JSON.stringify(auditLog, null, 2);
  }

  function renderMetricsLogsTab() {
    const run = getActiveRun();

    // PromQL presets
    const presetRow = document.getElementById("promqlChips");
    presetRow.innerHTML = window.PROMQL_PRESETS.map(
      (p) =>
        `<button class="pill ${p.id === ACTIVE_PROMQL ? "active" : ""}" onclick="window.selectPromql('${p.id}')">${esc(p.title)}</button>`
    ).join("");

    const activeP = window.PROMQL_PRESETS.find((p) => p.id === ACTIVE_PROMQL) || window.PROMQL_PRESETS[0];
    document.getElementById("promqlQueryBox").textContent = activeP.query;
    document.getElementById("promqlNote").textContent = activeP.note;

    const rawLines = (BUNDLE.prometheus_metrics_raw || "")
      .split("\n")
      .filter((ln) => ln.startsWith(activeP.filterPrefix) || ln.startsWith(`# HELP ${activeP.filterPrefix}`) || ln.startsWith(`# TYPE ${activeP.filterPrefix}`));
    document.getElementById("promScrapeBox").textContent = rawLines.join("\n") || "No matching metrics lines.";

    // Correlated Cloud Logging stream
    document.getElementById("logsTraceLabel").textContent = `projects/${BUNDLE.gcp_project_id}/traces/${run.trace_id}`;
    document.getElementById("logsList").innerHTML = run.logs
      .map((l) => {
        const sevCls = l.severity === "ERROR" ? "b-red" : l.severity === "WARNING" ? "b-amber" : "b-blue";
        return `
          <div class="log-row">
            <div class="log-head">
              <div><span class="badge ${sevCls}">${esc(l.severity)}</span> <strong>${esc(l.component)}</strong></div>
              <span class="muted" style="font-family:ui-monospace,Menlo,monospace;font-size:11px;">span=${esc(l.span_id)}</span>
            </div>
            <div style="font-size:12.5px;margin-bottom:4px;">${esc(l.message)}</div>
            <details>
              <summary class="muted" style="cursor:pointer;">Inspect structured Cloud Logging JSON</summary>
              <div class="code-light" style="margin-top:6px;">${esc(JSON.stringify(l, null, 2))}</div>
            </details>
          </div>
        `;
      })
      .join("");

    // Error Reporting panel
    const errBox = document.getElementById("errorReportingBox");
    const errs = BUNDLE.error_reporting_groups || [];
    if (errs.length) {
      const e = errs[0];
      errBox.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <span class="badge b-red">GROUPED EXCEPTION · ${esc(e.error_type)}</span>
          <span class="muted">trace_id: <code>${esc(e.trace_id)}</code></span>
        </div>
        <div class="muted" style="margin-bottom:8px;">${esc(e.error_message)}</div>
        <div class="code-block">${esc(e.stack_trace)}</div>
      `;
    } else {
      errBox.innerHTML = `<p class="muted">No grouped errors captured.</p>`;
    }
  }

  function renderEvalBqTab() {
    const run = getActiveRun();
    const ev = run.evaluation;
    const scoreRows = [
      ["Groundedness", ev.scores.groundedness],
      ["Tool-Use Accuracy", ev.scores.tool_use_accuracy],
      ["Coherence", ev.scores.coherence],
      ["Safety / Policy", ev.scores.safety],
    ];
    document.getElementById("evalHeader").innerHTML = `
      <span class="badge ${ev.verdict === "PASS" ? "b-green" : "b-amber"}">${esc(ev.verdict)} · ${ev.composite_score} / 5.0</span>
      <span class="muted">Evaluator: <code>${esc(ev.evaluator)}</code></span>
    `;
    document.getElementById("evalBars").innerHTML = scoreRows
      .map(([label, val]) => {
        const pct = (val / 5.0) * 100;
        const col = val >= 4.5 ? "#188038" : val >= 3.5 ? "#c26401" : "#d93025";
        return `
          <div class="score-bar-wrap">
            <div class="score-bar-label">${esc(label)}</div>
            <div class="score-bar-track"><div class="score-bar-fill" style="width:${pct}%;background:${col};"></div></div>
            <div class="score-bar-num" style="color:${col};">${val.toFixed(1)}</div>
          </div>
        `;
      })
      .join("");
    document.getElementById("evalExplanation").textContent = ev.explanation;

    // All-run evaluation summary table
    document.getElementById("allEvalsBody").innerHTML = BUNDLE.runs
      .map(
        (r, i) => `
          <tr style="${i === ACTIVE_RUN_IDX ? "background:var(--gcp-blue-soft);" : ""}cursor:pointer;" onclick="window.selectScenario(${i})">
            <td><strong>${esc(r.scenario_id)}</strong></td>
            <td>${r.evaluation.scores.groundedness.toFixed(1)}</td>
            <td>${r.evaluation.scores.tool_use_accuracy.toFixed(1)}</td>
            <td>${r.evaluation.scores.coherence.toFixed(1)}</td>
            <td><span class="badge ${r.evaluation.verdict === "PASS" ? "b-green" : "b-amber"}">${esc(r.evaluation.verdict)}</span></td>
          </tr>
        `
      )
      .join("");

    // BigQuery Cost Attribution Table
    document.getElementById("bqCostBody").innerHTML = BUNDLE.bigquery_cost_attribution
      .map(
        (row) => `
          <tr>
            <td><strong>${esc(row.client_id)}</strong><br/><span class="muted">${esc(row.user_tier)}</span></td>
            <td><code>${esc(row.model)}</code></td>
            <td>${row.total_runs}</td>
            <td>${(row.total_input_tokens + row.total_output_tokens).toLocaleString()}</td>
            <td>${row.p95_latency_ms} ms</td>
            <td>${row.avg_tool_accuracy.toFixed(2)} / 5</td>
            <td>${row.gcs_offload_bytes ? (row.gcs_offload_bytes / 1024).toFixed(0) + " KiB" : "—"}</td>
            <td><strong>$${row.total_cost_usd.toFixed(6)}</strong></td>
          </tr>
        `
      )
      .join("");
  }

  function renderAll() {
    const run = getActiveRun();
    document.getElementById("tracePillText").textContent = `trace: ${run.trace_id.slice(0, 14)}… · LIVE GCP`;
    document.getElementById("activeAnswerText").textContent = run.final_answer;
    renderKpis();
    renderBlueprint();
    renderNodeDrawer();
    renderTraceTab();
    renderGuardrailsTab();
    renderMetricsLogsTab();
    renderEvalBqTab();
  }

  window.selectScenario = function (idx) {
    ACTIVE_RUN_IDX = Number(idx);
    ACTIVE_SPAN_IDX = 0;
    document.getElementById("scenarioSelect").value = String(ACTIVE_RUN_IDX);
    renderAll();
  };

  window.selectSpan = function (idx) {
    ACTIVE_SPAN_IDX = idx;
    renderTraceTab();
  };

  window.selectPromql = function (id) {
    ACTIVE_PROMQL = id;
    renderMetricsLogsTab();
  };

  window.setLayer = function (layer, btn) {
    ACTIVE_LAYER = layer;
    document.querySelectorAll(".layer-pills .pill").forEach((b) => b.classList.remove("active"));
    if (btn) btn.classList.add("active");
    renderBlueprint();
  };

  window.playTraceFlow = function () {
    if (PLAY_TIMER) {
      clearInterval(PLAY_TIMER);
      PLAY_TIMER = null;
    }
    const run = getActiveRun();
    const seq =
      run.guardrail.action === "BLOCK"
        ? ["client", "guardrail", "logging_errors", "cloud_trace", "vertex_eval", "bigquery"]
        : run.bundle_result
        ? ["client", "guardrail", "cloudrun", "lstm_mcp", "gcs", "cloud_trace", "monitoring_gmp", "logging_errors", "vertex_eval", "bigquery"]
        : ["client", "guardrail", "cloudrun", "lstm_mcp", "cloud_trace", "monitoring_gmp", "logging_errors", "vertex_eval", "bigquery"];
    let step = 0;
    const btn = document.getElementById("btnPlayFlow");
    btn.textContent = "Playing…";
    PLAY_TIMER = setInterval(() => {
      if (step >= seq.length) {
        clearInterval(PLAY_TIMER);
        PLAY_TIMER = null;
        btn.textContent = "▶ Play Trace Flow";
        renderBlueprint();
        return;
      }
      SELECTED_NODE_ID = seq[step];
      renderBlueprint(seq[step]);
      renderNodeDrawer();
      step++;
    }, 680);
  };

  window.showTab = function (id, btn) {
    document.querySelectorAll("main > section").forEach((s) => (s.style.display = "none"));
    document.getElementById("tab-" + id).style.display = "block";
    document.querySelectorAll(".tabs .tab").forEach((b) => b.classList.remove("active"));
    if (btn) btn.classList.add("active");
  };

  window.copyTraceId = function () {
    const run = getActiveRun();
    if (run && navigator.clipboard) {
      navigator.clipboard.writeText(run.trace_id);
      const el = document.getElementById("tracePillText");
      const prev = el.textContent;
      el.textContent = "Copied full trace_id!";
      setTimeout(() => (el.textContent = prev), 1400);
    }
  };

  window.exportTraceJson = function () {
    const run = getActiveRun();
    const blob = new Blob([JSON.stringify(run, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `gcp_trace_${run.scenario_id}_${run.trace_id.slice(0, 8)}.json`;
    a.click();
  };

  fetch("data/telemetry_bundle.json")
    .then((r) => r.json())
    .then((data) => {
      BUNDLE = data;
      const sel = document.getElementById("scenarioSelect");
      sel.innerHTML = data.runs
        .map((r, i) => `<option value="${i}">${esc(r.title)}</option>`)
        .join("");
      sel.addEventListener("change", (e) => window.selectScenario(e.target.value));
      renderAll();
    });
})();
