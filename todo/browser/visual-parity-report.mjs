// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const VISUAL_PARITY_SCHEMA = "webui.ssr-todo-visual-parity/v1";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatPercent(value) {
  if (!Number.isFinite(value)) {
    return "0.0000%";
  }
  if (value === 0) {
    return "0%";
  }
  if (value < 0.0001) {
    return "<0.0001%";
  }
  return `${value.toFixed(4)}%`;
}

function formatDimensions(dimensions) {
  if (dimensions === null || dimensions === undefined) {
    return "n/a";
  }
  return `${dimensions.width}×${dimensions.height}`;
}

export function buildVisualParityReport({
  baseUrl,
  baseline,
  browsers,
  concurrency,
  cpuCount,
  durationMs,
  fullPage,
  normalizeTimestamps,
  products,
  states,
  targetVariant,
  threshold,
  viewport,
}) {
  let totalChecks = 0;
  let passingChecks = 0;
  let failingChecks = 0;
  let errorChecks = 0;
  let passingProducts = 0;
  let failingProducts = 0;

  const summarizedProducts = products.map((productResult) => {
    let productPass = 0;
    let productFail = 0;
    let productError = 0;
    let maxDiffPixels = 0;
    let maxDiffPercent = 0;

    for (const check of productResult.checks) {
      totalChecks += 1;
      if (check.status === "pass") {
        passingChecks += 1;
        productPass += 1;
      } else if (check.status === "error") {
        errorChecks += 1;
        productError += 1;
      } else {
        failingChecks += 1;
        productFail += 1;
        if (Number.isFinite(check.diffPixels) && check.diffPixels > maxDiffPixels) {
          maxDiffPixels = check.diffPixels;
        }
        if (Number.isFinite(check.diffPercent) && check.diffPercent > maxDiffPercent) {
          maxDiffPercent = check.diffPercent;
        }
      }
    }

    const passed = productResult.error === null
      && productFail === 0
      && productError === 0
      && productResult.checks.length === states.length;
    if (passed) {
      passingProducts += 1;
    } else {
      failingProducts += 1;
    }

    return {
      application: productResult.product.application,
      caseId: productResult.product.caseId,
      checks: productResult.checks,
      durationMs: productResult.durationMs,
      error: productResult.error,
      id: productResult.product.id,
      isSelfCheck: productResult.isSelfCheck === true,
      label: productResult.product.label,
      passed,
      renderer: productResult.product.renderer,
      responseMode: productResult.product.responseMode,
      summary: {
        error: productError,
        fail: productFail,
        maxDiffPercent,
        maxDiffPixels,
        pass: productPass,
        total: productResult.checks.length,
      },
    };
  });

  const passed = baseline.error === null
    && failingProducts === 0
    && failingChecks === 0
    && errorChecks === 0;

  return {
    baseUrl,
    baseline: {
      application: baseline.product.application,
      durationMs: baseline.durationMs,
      error: baseline.error,
      id: baseline.product.id,
      label: baseline.product.label,
      responseMode: baseline.product.responseMode,
      states: baseline.states,
    },
    config: {
      browsers: browsers ?? null,
      concurrency: concurrency ?? null,
      cpuCount: cpuCount ?? null,
      fullPage,
      normalizeTimestamps,
      targetVariant,
      threshold,
      viewport,
    },
    durationMs,
    generatedAt: new Date().toISOString(),
    passed,
    products: summarizedProducts,
    schema: VISUAL_PARITY_SCHEMA,
    states: states.map((state) => ({
      description: state.description,
      group: state.group,
      id: state.id,
      label: state.label,
      route: state.route,
    })),
    summary: {
      errorChecks,
      failingChecks,
      failingProducts,
      passingChecks,
      passingProducts,
      totalChecks,
      totalProducts: summarizedProducts.length,
      totalStates: states.length,
    },
  };
}

function resolveArtifactSrc(relativePath, { embedImages, imageAssets, outDir }) {
  if (typeof relativePath !== "string" || relativePath.length === 0) {
    return null;
  }
  if (!embedImages || typeof outDir !== "string") {
    return relativePath.replaceAll("\\", "/");
  }
  const absolutePath = resolve(outDir, relativePath);
  const bytes = readFileSync(absolutePath);
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  const key = `asset:${hash}`;
  if (!(key in imageAssets)) {
    imageAssets[key] = `data:image/png;base64,${bytes.toString("base64")}`;
  }
  return key;
}

function hydrateReportForHtml(report, options) {
  const imageAssets = {};
  const ctx = { ...options, imageAssets };
  const baselineImages = {};
  for (const state of report.baseline.states ?? []) {
    if (state.artifactPath) {
      baselineImages[state.id] = resolveArtifactSrc(state.artifactPath, ctx);
    }
  }
  return {
    ...report,
    baselineImages,
    imageAssets,
    products: report.products.map((product) => ({
      ...product,
      checks: product.checks.map((check) => ({
        ...check,
        resolvedArtifacts: {
          actual: resolveArtifactSrc(check.artifacts?.actual, ctx),
          baseline: resolveArtifactSrc(check.artifacts?.baseline, ctx)
            ?? baselineImages[check.stateId]
            ?? null,
          diff: resolveArtifactSrc(check.artifacts?.diff, ctx),
        },
      })),
    })),
  };
}

export function renderVisualParityHtmlReport(
  report,
  { embedImages = false, outDir = null } = {},
) {
  const hydrated = hydrateReportForHtml(report, { embedImages, outDir });
  const payloadJson = JSON.stringify(hydrated).replaceAll("<", "\\u003c");
  const statusBadge = report.passed ? "PASS — 100% PIXEL-PERFECT" : "FAIL — PIXEL DIFFS DETECTED";
  const statusClass = report.passed ? "badge-pass" : "badge-fail";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Visual Parity Report — ${escapeHtml(report.baseline.id)}</title>
<style>
  :root {
    --bg: #0b1020;
    --panel: #131a2e;
    --panel-alt: #1a233b;
    --border: #293556;
    --text: #e6edf7;
    --muted: #93a3bf;
    --pass: #16a34a;
    --pass-bg: rgba(22, 163, 74, 0.16);
    --fail: #ef4444;
    --fail-bg: rgba(239, 68, 68, 0.16);
    --err: #f59e0b;
    --err-bg: rgba(245, 158, 11, 0.16);
    --accent: #3b82f6;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font: 14px/1.45 system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
    color: var(--text);
    background: var(--bg);
  }
  header {
    padding: 20px 24px;
    border-bottom: 1px solid var(--border);
    background: var(--panel);
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
  }
  header h1 { margin: 0 0 4px; font-size: 20px; }
  header p { margin: 0; color: var(--muted); font-size: 13px; }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: 999px;
    font-weight: 700;
    font-size: 12px;
    letter-spacing: 0.03em;
  }
  .badge-pass { color: #86efac; background: var(--pass-bg); border: 1px solid rgba(22,163,74,0.45); }
  .badge-fail { color: #fca5a5; background: var(--fail-bg); border: 1px solid rgba(239,68,68,0.45); }
  .badge-err { color: #fde68a; background: var(--err-bg); border: 1px solid rgba(245,158,11,0.45); }
  main { padding: 20px 24px 48px; max-width: 1600px; margin: 0 auto; }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 12px;
    margin-bottom: 20px;
  }
  .card {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 14px 16px;
  }
  .card span { display: block; color: var(--muted); font-size: 12px; }
  .card strong { display: block; font-size: 24px; margin-top: 4px; font-variant-numeric: tabular-nums; }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    margin-bottom: 16px;
  }
  .controls button, .controls input, .controls select {
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 7px 12px;
    font: inherit;
  }
  .controls button { cursor: pointer; font-weight: 600; }
  .controls button.active { background: var(--accent); border-color: var(--accent); color: #fff; }
  .matrix-wrap {
    overflow: auto;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
  }
  table.matrix {
    border-collapse: collapse;
    width: 100%;
    font-size: 12px;
  }
  table.matrix th, table.matrix td {
    border-bottom: 1px solid var(--border);
    border-right: 1px solid rgba(41, 53, 86, 0.55);
    padding: 8px 10px;
    text-align: left;
    white-space: nowrap;
  }
  table.matrix thead th {
    position: sticky;
    top: 0;
    background: var(--panel-alt);
    z-index: 2;
    font-size: 11px;
    color: var(--muted);
  }
  table.matrix th.sticky-col, table.matrix td.sticky-col {
    position: sticky;
    left: 0;
    background: var(--panel);
    z-index: 1;
    min-width: 240px;
  }
  table.matrix thead th.sticky-col { z-index: 3; background: var(--panel-alt); }
  .cell-btn {
    border: 1px solid transparent;
    border-radius: 6px;
    padding: 4px 8px;
    font: 600 11px/1.2 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    cursor: pointer;
    width: 100%;
    text-align: center;
  }
  .cell-pass { color: #86efac; background: var(--pass-bg); border-color: rgba(22,163,74,0.3); }
  .cell-fail { color: #fca5a5; background: var(--fail-bg); border-color: rgba(239,68,68,0.45); }
  .cell-err { color: #fde68a; background: var(--err-bg); border-color: rgba(245,158,11,0.45); }
  .product-sub { display: block; color: var(--muted); font-size: 11px; font-weight: 400; }
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(5, 8, 16, 0.82);
    display: none;
    align-items: center;
    justify-content: center;
    padding: 20px;
    z-index: 50;
  }
  .modal-backdrop.open { display: flex; }
  .modal {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 12px;
    width: min(1400px, 96vw);
    max-height: 92vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .modal-head {
    padding: 14px 18px;
    border-bottom: 1px solid var(--border);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    background: var(--panel-alt);
  }
  .modal-head h2 { margin: 0; font-size: 15px; }
  .modal-meta { color: var(--muted); font-size: 12px; font-family: ui-monospace, Consolas, monospace; }
  .modal-tabs { display: flex; gap: 6px; }
  .modal-tabs button, .modal-close {
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 6px 10px;
    cursor: pointer;
    font-weight: 600;
  }
  .modal-tabs button.active { background: var(--accent); border-color: var(--accent); color: #fff; }
  .modal-body {
    padding: 16px;
    overflow: auto;
    flex: 1;
  }
  .compare-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }
  .compare-grid.two-up { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .compare-grid.single { grid-template-columns: 1fr; }
  .pane {
    background: #070b14;
    border: 1px solid var(--border);
    border-radius: 8px;
    overflow: hidden;
  }
  .pane h3 {
    margin: 0;
    padding: 8px 10px;
    font-size: 12px;
    color: var(--muted);
    background: var(--panel-alt);
    border-bottom: 1px solid var(--border);
  }
  .pane img {
    display: block;
    width: 100%;
    height: auto;
    image-rendering: pixelated;
  }
  .overlay-wrap {
    position: relative;
    display: inline-block;
    max-width: 100%;
    background: #070b14;
    border: 1px solid var(--border);
  }
  .overlay-wrap img { display: block; max-width: 100%; height: auto; }
  .overlay-wrap img.top-layer { position: absolute; inset: 0; opacity: 0.5; }
  .slider-row { margin-bottom: 12px; display: flex; align-items: center; gap: 10px; color: var(--muted); font-size: 12px; }
  .error-box {
    padding: 14px;
    border-radius: 8px;
    background: var(--err-bg);
    border: 1px solid rgba(245,158,11,0.45);
    color: #fde68a;
    white-space: pre-wrap;
    font-family: ui-monospace, Consolas, monospace;
    font-size: 12px;
  }
</style>
</head>
<body>
<header>
  <div>
    <h1>Visual Parity Report — ${escapeHtml(report.baseUrl)}</h1>
    <p>
      Baseline: <strong>${escapeHtml(report.baseline.id)}</strong> (${escapeHtml(report.baseline.label)})
      · Viewport: ${report.config.viewport.width}×${report.config.viewport.height}
      · Full page: ${report.config.fullPage ? "yes" : "no"}
      · Threshold: ${report.config.threshold}
      · Variant: ${String(report.config.targetVariant).padStart(2, "0")}/32
      · Timestamp normalization: ${report.config.normalizeTimestamps ? "on" : "off"}
    </p>
  </div>
  <span class="badge ${statusClass}">${statusBadge}</span>
</header>
<main>
  <section class="cards">
    <div class="card"><span>Products tested</span><strong>${report.summary.totalProducts}</strong></div>
    <div class="card"><span>100% Pixel-Perfect Apps</span><strong style="color:#86efac">${report.summary.passingProducts}</strong></div>
    <div class="card"><span>Apps with Diffs / Errors</span><strong style="color:${report.summary.failingProducts > 0 ? "#fca5a5" : "#86efac"}">${report.summary.failingProducts}</strong></div>
    <div class="card"><span>States per App</span><strong>${report.summary.totalStates}</strong></div>
    <div class="card"><span>Passing Checks</span><strong style="color:#86efac">${report.summary.passingChecks} / ${report.summary.totalChecks}</strong></div>
    <div class="card"><span>Failing / Error Checks</span><strong style="color:${(report.summary.failingChecks + report.summary.errorChecks) > 0 ? "#fca5a5" : "#86efac"}">${report.summary.failingChecks} / ${report.summary.errorChecks}</strong></div>
  </section>

  <section class="controls">
    <button type="button" data-filter="all" class="active">All apps (${report.summary.totalProducts})</button>
    <button type="button" data-filter="fail">Failing only (${report.summary.failingProducts})</button>
    <button type="button" data-filter="pass">Passing only (${report.summary.passingProducts})</button>
    <input type="search" id="searchInput" placeholder="Filter app or product id...">
    <select id="groupSelect">
      <option value="all">All state groups</option>
    </select>
  </section>

  <div class="matrix-wrap">
    <table class="matrix" id="matrixTable"></table>
  </div>
</main>

<div class="modal-backdrop" id="modalBackdrop" role="dialog" aria-modal="true">
  <div class="modal">
    <div class="modal-head">
      <div>
        <h2 id="modalTitle"></h2>
        <div class="modal-meta" id="modalMeta"></div>
      </div>
      <div class="modal-tabs" id="modalTabs">
        <button type="button" data-view="three" class="active">3-Up (Base / Actual / Diff)</button>
        <button type="button" data-view="diff">Diff Only</button>
        <button type="button" data-view="overlay">Onion Skin</button>
        <button type="button" class="modal-close" id="modalClose">Close (Esc)</button>
      </div>
    </div>
    <div class="modal-body" id="modalBody"></div>
  </div>
</div>

<script id="report-data" type="application/json">${payloadJson}</script>
<script>
(() => {
  const report = JSON.parse(document.getElementById("report-data").textContent);
  const table = document.getElementById("matrixTable");
  const searchInput = document.getElementById("searchInput");
  const groupSelect = document.getElementById("groupSelect");
  const filterButtons = Array.from(document.querySelectorAll(".controls button[data-filter]"));
  const modalBackdrop = document.getElementById("modalBackdrop");
  const modalTitle = document.getElementById("modalTitle");
  const modalMeta = document.getElementById("modalMeta");
  const modalBody = document.getElementById("modalBody");
  const modalClose = document.getElementById("modalClose");
  const viewButtons = Array.from(document.querySelectorAll("#modalTabs button[data-view]"));

  let statusFilter = "all";
  let searchQuery = "";
  let groupFilter = "all";
  let activeCheck = null;
  let activeProduct = null;
  let activeView = "three";

  const groups = [...new Set(report.states.map((s) => s.group))];
  for (const g of groups) {
    const opt = document.createElement("option");
    opt.value = g;
    opt.textContent = g;
    groupSelect.appendChild(opt);
  }

  function esc(v) {
    return String(v ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function fmtDim(d) {
    return d ? d.width + "x" + d.height : "n/a";
  }

  function fmtPct(v) {
    if (!Number.isFinite(v) || v === 0) return "0%";
    return v < 0.0001 ? "<0.0001%" : v.toFixed(4) + "%";
  }

  function renderMatrix() {
    const visibleStates = groupFilter === "all"
      ? report.states
      : report.states.filter((s) => s.group === groupFilter);
    const q = searchQuery.trim().toLowerCase();
    const visibleProducts = report.products.filter((p) => {
      if (statusFilter === "fail" && p.passed) return false;
      if (statusFilter === "pass" && !p.passed) return false;
      if (q && !(p.id.toLowerCase().includes(q) || p.label.toLowerCase().includes(q) || p.application.toLowerCase().includes(q))) {
        return false;
      }
      return true;
    });

    let html = "<thead><tr><th class=\\"sticky-col\\">Product (" + visibleProducts.length + ")</th><th>Score</th>";
    for (const s of visibleStates) {
      html += "<th title=\\"" + esc(s.description) + "\\">" + esc(s.id) + "<br><span style=\\"font-weight:400\\">" + esc(s.label) + "</span></th>";
    }
    html += "</tr></thead><tbody>";

    for (const p of visibleProducts) {
      const checkByState = new Map(p.checks.map((c) => [c.stateId, c]));
      const scoreBadge = p.passed
        ? "<span class=\\"badge badge-pass\\">" + p.summary.pass + "/" + p.summary.total + "</span>"
        : "<span class=\\"badge badge-fail\\">" + p.summary.pass + "/" + p.summary.total + "</span>";
      html += "<tr><td class=\\"sticky-col\\"><strong>" + esc(p.id) + "</strong>"
        + "<span class=\\"product-sub\\">" + esc(p.label) + " · " + esc(p.responseMode)
        + (p.isSelfCheck ? " · self-check" : "") + "</span></td><td>" + scoreBadge + "</td>";

      for (const s of visibleStates) {
        const c = checkByState.get(s.id);
        if (!c) {
          html += "<td><span class=\\"cell-btn cell-err\\">MISSING</span></td>";
          continue;
        }
        if (c.status === "pass") {
          html += "<td><button type=\\"button\\" class=\\"cell-btn cell-pass\\" data-product=\\"" + esc(p.id) + "\\" data-state=\\"" + esc(s.id) + "\\">0 px</button></td>";
        } else if (c.status === "error") {
          html += "<td><button type=\\"button\\" class=\\"cell-btn cell-err\\" data-product=\\"" + esc(p.id) + "\\" data-state=\\"" + esc(s.id) + "\\" title=\\"" + esc(c.error) + "\\">ERR</button></td>";
        } else {
          const label = c.dimensionMismatch
            ? "DIM " + fmtDim(c.actualDimensions)
            : c.diffPixels.toLocaleString() + " px";
          html += "<td><button type=\\"button\\" class=\\"cell-btn cell-fail\\" data-product=\\"" + esc(p.id) + "\\" data-state=\\"" + esc(s.id) + "\\" title=\\"" + esc(fmtPct(c.diffPercent) + " · maxDelta=" + c.maxChannelDelta) + "\\">" + esc(label) + "</button></td>";
        }
      }
      html += "</tr>";
    }
    html += "</tbody>";
    table.innerHTML = html;
  }

  function resolveImg(ref) {
    if (!ref) return null;
    if (ref.startsWith("asset:") && report.imageAssets && report.imageAssets[ref]) {
      return report.imageAssets[ref];
    }
    return ref;
  }

  function renderImgTag(ref, alt) {
    const src = resolveImg(ref);
    if (!src) return "<p style=\\"padding:12px;color:var(--muted)\\">Image unavailable.</p>";
    const fallback = esc("Artifact not co-located (" + ref + "). Open from the output directory or regenerate with --embed-images.");
    return "<img src=\\"" + esc(src) + "\\" alt=\\"" + esc(alt) + "\\" onerror=\\"this.replaceWith(Object.assign(document.createElement('p'),{textContent:'" + fallback + "',style:'padding:12px;color:#93a3bf;font-size:12px'}))\\">";
  }

  function renderModalContent() {
    if (!activeCheck || !activeProduct) return;
    const c = activeCheck;
    modalTitle.textContent = activeProduct.id + " — " + c.stateId + " (" + c.status.toUpperCase() + ")";
    const box = c.boundingBox
      ? " · bbox(" + c.boundingBox.x + "," + c.boundingBox.y + " " + c.boundingBox.width + "x" + c.boundingBox.height + ")"
      : "";
    modalMeta.textContent = "baseline=" + fmtDim(c.baselineDimensions)
      + " · actual=" + fmtDim(c.actualDimensions)
      + " · diff=" + (c.diffPixels ?? 0).toLocaleString() + " px (" + fmtPct(c.diffPercent) + ")"
      + " · maxChannelDelta=" + (c.maxChannelDelta ?? 0)
      + (c.variant ? " · variant=" + c.variant : "")
      + box;

    if (c.status === "error") {
      modalBody.innerHTML = "<div class=\\"error-box\\">" + esc(c.error) + "</div>";
      return;
    }

    const baseRef = c.resolvedArtifacts?.baseline;
    const actualRef = c.resolvedArtifacts?.actual || (c.status === "pass" ? baseRef : null);
    const diffRef = c.resolvedArtifacts?.diff;

    if (activeView === "diff") {
      if (!diffRef) {
        modalBody.innerHTML = "<p>Exact 0-pixel match — no diff image generated.</p>"
          + (baseRef ? "<div class=\\"pane\\"><h3>Baseline (identical to actual)</h3>" + renderImgTag(baseRef, "Baseline") + "</div>" : "");
        return;
      }
      modalBody.innerHTML = "<div class=\\"compare-grid single\\"><div class=\\"pane\\"><h3>Diff (magenta = pixel diff, orange = dimension mismatch)</h3>" + renderImgTag(diffRef, "Diff") + "</div></div>";
      return;
    }

    if (activeView === "overlay") {
      const baseSrc = resolveImg(baseRef);
      const actualSrc = resolveImg(actualRef);
      if (!baseSrc || !actualSrc) {
        modalBody.innerHTML = "<p>Images unavailable for overlay.</p>";
        return;
      }
      modalBody.innerHTML = "<div class=\\"slider-row\\"><span>Baseline 0%</span><input type=\\"range\\" id=\\"opacitySlider\\" min=\\"0\\" max=\\"100\\" value=\\"50\\"><span>100% Actual</span></div>"
        + "<div class=\\"overlay-wrap\\"><img src=\\"" + esc(baseSrc) + "\\"><img class=\\"top-layer\\" id=\\"overlayTop\\" src=\\"" + esc(actualSrc) + "\\"></div>";
      const slider = document.getElementById("opacitySlider");
      const topImg = document.getElementById("overlayTop");
      slider.addEventListener("input", () => { topImg.style.opacity = String(Number(slider.value) / 100); });
      return;
    }

    if (c.status === "pass") {
      modalBody.innerHTML = "<p style=\\"color:#86efac;margin-top:0\\">Exact 0-pixel match with baseline (" + fmtDim(c.baselineDimensions) + ").</p>"
        + (baseRef ? "<div class=\\"compare-grid single\\"><div class=\\"pane\\"><h3>Baseline &amp; Actual (identical)</h3>" + renderImgTag(baseRef, "Baseline") + "</div></div>" : "");
      return;
    }

    modalBody.innerHTML = "<div class=\\"compare-grid\\">"
      + "<div class=\\"pane\\"><h3>Baseline (" + esc(report.baseline.id) + ")</h3>" + renderImgTag(baseRef, "Baseline") + "</div>"
      + "<div class=\\"pane\\"><h3>Actual (" + esc(activeProduct.id) + ")</h3>" + renderImgTag(actualRef, "Actual") + "</div>"
      + "<div class=\\"pane\\"><h3>Diff</h3>" + renderImgTag(diffRef, "Diff") + "</div>"
      + "</div>";
  }

  table.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-product][data-state]");
    if (!btn) return;
    const product = report.products.find((p) => p.id === btn.dataset.product);
    const check = product?.checks.find((c) => c.stateId === btn.dataset.state);
    if (!product || !check) return;
    activeProduct = product;
    activeCheck = check;
    modalBackdrop.classList.add("open");
    renderModalContent();
  });

  for (const btn of filterButtons) {
    btn.addEventListener("click", () => {
      statusFilter = btn.dataset.filter;
      for (const b of filterButtons) b.classList.toggle("active", b === btn);
      renderMatrix();
    });
  }
  searchInput.addEventListener("input", () => { searchQuery = searchInput.value; renderMatrix(); });
  groupSelect.addEventListener("change", () => { groupFilter = groupSelect.value; renderMatrix(); });

  for (const btn of viewButtons) {
    btn.addEventListener("click", () => {
      activeView = btn.dataset.view;
      for (const b of viewButtons) b.classList.toggle("active", b === btn);
      renderModalContent();
    });
  }
  const closeModal = () => modalBackdrop.classList.remove("open");
  modalClose.addEventListener("click", closeModal);
  modalBackdrop.addEventListener("click", (e) => { if (e.target === modalBackdrop) closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

  renderMatrix();
})();
</script>
</body>
</html>
`;
}

export function formatVisualParitySummary(report) {
  const lines = [
    `Visual Parity Summary (${report.baseUrl})`,
    `Baseline: ${report.baseline.id} (${report.baseline.label})`,
    `Config: viewport=${report.config.viewport.width}x${report.config.viewport.height}, fullPage=${report.config.fullPage}, threshold=${report.config.threshold}, variant=${String(report.config.targetVariant).padStart(2, "0")}/32, normalizeTimestamps=${report.config.normalizeTimestamps}`,
    `Result: ${report.passed ? "PASS (100% pixel-perfect)" : "FAIL"} — ${report.summary.passingProducts}/${report.summary.totalProducts} products perfect, ${report.summary.passingChecks}/${report.summary.totalChecks} checks perfect (${report.summary.failingChecks} diffs, ${report.summary.errorChecks} errors)`,
    "",
  ];
  for (const product of report.products) {
    const tag = product.passed ? "PASS" : "FAIL";
    const worst = product.summary.fail > 0
      ? ` maxDiff=${product.summary.maxDiffPixels.toLocaleString()}px (${formatPercent(product.summary.maxDiffPercent)})`
      : "";
    const err = product.summary.error > 0
      ? ` errors=${product.summary.error}`
      : "";
    lines.push(
      `  [${tag}] ${product.id.padEnd(40)} ${String(product.summary.pass).padStart(2)}/${product.summary.total} states${worst}${err}`,
    );
    if (!product.passed) {
      if (product.error !== null) {
        lines.push(`         product error: ${product.error}`);
      }
      for (const check of product.checks) {
        if (check.status === "pass") continue;
        if (check.status === "error") {
          lines.push(`         - ${check.stateId}: ERROR ${check.error}`);
        } else {
          const dims = check.dimensionMismatch
            ? `dim ${formatDimensions(check.baselineDimensions)} != ${formatDimensions(check.actualDimensions)}`
            : formatDimensions(check.actualDimensions);
          const bbox = check.boundingBox
            ? ` bbox=(${check.boundingBox.x},${check.boundingBox.y} ${check.boundingBox.width}x${check.boundingBox.height})`
            : "";
          lines.push(
            `         - ${check.stateId}: ${check.diffPixels.toLocaleString()} px (${formatPercent(check.diffPercent)}, maxDelta=${check.maxChannelDelta}, ${dims}${bbox})`,
          );
        }
      }
    }
  }
  return lines.join("\n");
}

function escapeMarkdownCell(value) {
  return String(value ?? "").replaceAll("|", "\\|").replaceAll("\n", " ");
}

function formatDurationSeconds(ms) {
  if (!Number.isFinite(ms)) return "n/a";
  return `${(ms / 1_000).toFixed(1)}s`;
}

export function renderVisualParityMarkdownSummary(report) {
  const statusHeading = report.passed
    ? "## ✅ Visual Parity Gate: PASS (100% pixel-perfect)"
    : "## ❌ Visual Parity Gate: FAIL (pixel discrepancies detected)";
  const concurrencyLabel = report.config.concurrency !== null && report.config.concurrency !== undefined
    ? `${report.config.concurrency} workers`
      + (report.config.browsers ? ` / ${report.config.browsers} browsers` : "")
      + (report.config.cpuCount ? ` (${report.config.cpuCount} CPUs)` : "")
    : "default";

  const lines = [
    statusHeading,
    "",
    `| Metric | Value |`,
    `| --- | --- |`,
    `| **Baseline** | \`${escapeMarkdownCell(report.baseline.id)}\` (${escapeMarkdownCell(report.baseline.label)}) |`,
    `| **Products Perfect** | **${report.summary.passingProducts} / ${report.summary.totalProducts}** |`,
    `| **Checks Perfect** | **${report.summary.passingChecks} / ${report.summary.totalChecks}** (${report.summary.failingChecks} diffs, ${report.summary.errorChecks} errors) |`,
    `| **Capture Config** | \`${report.config.viewport.width}×${report.config.viewport.height}\`, fullPage=\`${report.config.fullPage}\`, threshold=\`${report.config.threshold}\`, variant=\`${String(report.config.targetVariant).padStart(2, "0")}/32\` |`,
    `| **Runtime / Parallelism** | ${formatDurationSeconds(report.durationMs)} · ${concurrencyLabel} |`,
    "",
  ];

  const failures = [];
  lines.push(
    "### Products",
    "",
    "| Status | Product | Mode | Score | Max Diff | Duration |",
    "| :---: | --- | --- | :---: | ---: | ---: |",
  );
  for (const product of report.products) {
    const icon = product.passed ? "✅" : "❌";
    const name = product.isSelfCheck
      ? `\`${escapeMarkdownCell(product.id)}\` *(self-check)*`
      : `\`${escapeMarkdownCell(product.id)}\``;
    const maxDiff = product.summary.fail > 0
      ? `${product.summary.maxDiffPixels.toLocaleString()} px (${formatPercent(product.summary.maxDiffPercent)})`
      : product.summary.error > 0
        ? `${product.summary.error} error(s)`
        : "0 px";
    lines.push(
      `| ${icon} | ${name} | ${escapeMarkdownCell(product.responseMode)} | ${product.summary.pass}/${product.summary.total} | ${maxDiff} | ${formatDurationSeconds(product.durationMs)} |`,
    );
    for (const check of product.checks) {
      if (check.status !== "pass") {
        failures.push({ check, product });
      }
    }
  }

  if (failures.length > 0) {
    lines.push(
      "",
      `### Discrepancies (${failures.length})`,
      "",
      "> Download the **`visual-parity-report`** workflow artifact and open `index.html` to inspect side-by-side **Baseline / Actual / Diff** and **Onion Skin** captures.",
      "",
      "| Product | State | Status | Diff Pixels | Diff % | Max Δ | Dimensions | Bounding Box |",
      "| --- | --- | :---: | ---: | ---: | ---: | --- | --- |",
    );
    for (const { check, product } of failures.slice(0, 100)) {
      if (check.status === "error") {
        lines.push(
          `| \`${escapeMarkdownCell(product.id)}\` | \`${escapeMarkdownCell(check.stateId)}\` | ⚠️ ERR | — | — | — | — | ${escapeMarkdownCell(check.error)} |`,
        );
      } else {
        const dims = check.dimensionMismatch
          ? `${formatDimensions(check.baselineDimensions)} → ${formatDimensions(check.actualDimensions)}`
          : formatDimensions(check.actualDimensions);
        const bbox = check.boundingBox
          ? `(${check.boundingBox.x},${check.boundingBox.y} ${check.boundingBox.width}×${check.boundingBox.height})`
          : "—";
        lines.push(
          `| \`${escapeMarkdownCell(product.id)}\` | \`${escapeMarkdownCell(check.stateId)}\` | ❌ FAIL | ${check.diffPixels.toLocaleString()} | ${formatPercent(check.diffPercent)} | ${check.maxChannelDelta} | ${dims} | ${bbox} |`,
        );
      }
    }
    if (failures.length > 100) {
      lines.push("", `_…and ${failures.length - 100} additional discrepancies (see \`report.json\` / \`index.html\` artifact)._`);
    }
  }

  lines.push(
    "",
    "<details>",
    `<summary>Full ${report.summary.totalProducts} × ${report.summary.totalStates} Visual Parity Matrix</summary>`,
    "",
    `| Product | ${report.states.map((s) => `\`${escapeMarkdownCell(s.id.slice(0, 2))}\``).join(" | ")} |`,
    `| --- | ${report.states.map(() => ":---:").join(" | ")} |`,
  );
  for (const product of report.products) {
    const byState = new Map(product.checks.map((c) => [c.stateId, c]));
    const label = product.isSelfCheck ? `${product.id} (self)` : product.id;
    const cells = report.states.map((state) => {
      const check = byState.get(state.id);
      if (!check) return "—";
      if (check.status === "pass") return "✅";
      if (check.status === "error") return "⚠️";
      return `❌ ${check.diffPixels.toLocaleString()}`;
    });
    lines.push(`| \`${escapeMarkdownCell(label)}\` | ${cells.join(" | ")} |`);
  }
  lines.push(
    "",
    "**State Legend:** "
      + report.states.map((s) => `\`${s.id.slice(0, 2)}\` ${escapeMarkdownCell(s.label)}`).join(" · "),
    "</details>",
    "",
  );
  return lines.join("\n");
}
