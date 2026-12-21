// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");

export function computeMedian(values) {
  const valid = values.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (valid.length === 0) return null;
  const sorted = valid.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function computeIqr(values) {
  const valid = values.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (valid.length < 2) return 0;
  const sorted = valid.slice().sort((a, b) => a - b);
  const q = (p) => {
    const pos = (sorted.length - 1) * p;
    const base = Math.floor(pos);
    const rest = pos - base;
    if (sorted[base + 1] !== undefined) {
      return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
    }
    return sorted[base];
  };
  return q(0.75) - q(0.25);
}

export function aggregateResults({ frameworks, caseIds, rawRounds }) {
  const summary = {};

  for (const fw of frameworks) {
    const fwRounds = rawRounds.filter((r) => r.frameworkId === fw.id);
    const cases = {};

    for (const caseId of caseIds) {
      const jsValues = [];
      const paintValues = [];
      const urgentMaxValues = [];
      const focusFlags = [];

      for (const round of fwRounds) {
        const entry = round.cases?.[caseId];
        if (!entry) continue;
        if (Number.isFinite(entry.jsMs)) jsValues.push(entry.jsMs);
        if (Number.isFinite(entry.paintMs)) paintValues.push(entry.paintMs);
        if (Number.isFinite(entry.urgentMaxDelayMs)) {
          urgentMaxValues.push(entry.urgentMaxDelayMs);
        }
        if (typeof entry.focusPreserved === "boolean") {
          focusFlags.push(entry.focusPreserved);
        }
      }

      cases[caseId] = {
        jsMs: computeMedian(jsValues),
        jsIqrMs: computeIqr(jsValues),
        paintMs: computeMedian(paintValues),
        paintIqrMs: computeIqr(paintValues),
        ...(urgentMaxValues.length > 0
          ? { urgentMaxDelayMs: computeMedian(urgentMaxValues) }
          : {}),
        ...(focusFlags.length > 0
          ? { focusPreserved: focusFlags.every(Boolean) }
          : {}),
        rounds: jsValues.length,
      };
    }

    const memMetric = (field) =>
      computeMedian(
        fwRounds
          .map((r) => r.memory?.[field])
          .filter((v) => typeof v === "number" && Number.isFinite(v)),
      );

    summary[fw.id] = {
      id: fw.id,
      label: fw.label,
      version: fw.version ?? null,
      bundleBytes: fw.bundleBytes ?? null,
      concurrencyModel: fw.concurrencyModel,
      cases,
      memory: {
        heapBaselineMB: memMetric("heapBaselineMB"),
        heapAfterUpdate10kMB: memMetric("heapAfterUpdate10kMB"),
        heapUpdate10kDeltaMB: memMetric("heapUpdate10kDeltaMB"),
        heapAfterClear10kMB: memMetric("heapAfterClear10kMB"),
        heapClear10kDeltaMB: memMetric("heapClear10kDeltaMB"),
      },
    };
  }

  return summary;
}

function fmtMs(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  if (value < 0.1) return `${value.toFixed(4)}`;
  if (value < 10) return `${value.toFixed(2)}`;
  return `${value.toFixed(1)}`;
}

function fmtMb(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${value.toFixed(2)} MB`;
}

function fmtRatio(baseline, target) {
  if (
    typeof baseline !== "number"
    || typeof target !== "number"
    || !Number.isFinite(baseline)
    || !Number.isFinite(target)
    || baseline <= 0
    || target <= 0
  ) {
    return "—";
  }
  const ratio = baseline / target;
  return `${ratio.toFixed(2)}x`;
}

function renderAsciiTable(headers, rows, alignments = []) {
  const widths = headers.map((h, col) =>
    Math.max(
      h.length,
      ...rows.map((row) => String(row[col] ?? "").length),
    ),
  );
  const pad = (text, col) => {
    const str = String(text ?? "");
    return alignments[col] === "right"
      ? str.padStart(widths[col])
      : str.padEnd(widths[col]);
  };
  const sep = widths.map((w) => "-".repeat(w)).join("-+-");
  const lines = [
    headers.map((h, col) => pad(h, col)).join(" | "),
    sep,
    ...rows.map((row) => row.map((cell, col) => pad(cell, col)).join(" | ")),
  ];
  return lines.join("\n");
}

export function formatTerminalReport(report) {
  const frameworks = report.frameworks;
  const fwIds = frameworks.map((fw) => fw.id);
  const hasReact = fwIds.includes("react");
  const hasWebui = fwIds.includes("webui-light");
  const showSpeedupCol = hasReact && hasWebui;

  const sections = [];
  sections.push(
    `DOM-Ops Benchmark (React #38863 / aidenybai#1 parity suite) — ${report.config.rounds} interleaved fresh-browser round(s)`,
  );
  sections.push(
    `COOP/COEP crossOriginIsolated: ${report.environment.crossOriginIsolated ? "yes (~5us timer)" : "no"} | Chromium: ${report.environment.browserVersion ?? "unknown"}`,
  );
  sections.push("");

  // Section 1: JS Commit Time (ms, lower is better)
  const jsHeaders = [
    "Operation",
    ...fwIds,
    ...(showSpeedupCol ? ["WebUI vs React"] : []),
  ];
  const jsAlign = [
    "left",
    ...fwIds.map(() => "right"),
    ...(showSpeedupCol ? ["right"] : []),
  ];
  const jsRows = report.caseIds.map((caseId) => {
    const row = [caseId];
    for (const fwId of fwIds) {
      row.push(fmtMs(report.summary[fwId]?.cases?.[caseId]?.jsMs));
    }
    if (showSpeedupCol) {
      row.push(
        fmtRatio(
          report.summary.react?.cases?.[caseId]?.jsMs,
          report.summary["webui-light"]?.cases?.[caseId]?.jsMs,
        ),
      );
    }
    return row;
  });

  sections.push("1) DOM Commit Time — jsMs (median ms, lower is better; comparable to React #38863):");
  sections.push(renderAsciiTable(jsHeaders, jsRows, jsAlign));
  sections.push("");

  // Section 2: End-to-End Commit + Layout + Paint Time (ms, lower is better)
  const paintRows = report.caseIds.map((caseId) => {
    const row = [caseId];
    for (const fwId of fwIds) {
      row.push(fmtMs(report.summary[fwId]?.cases?.[caseId]?.paintMs));
    }
    if (showSpeedupCol) {
      row.push(
        fmtRatio(
          report.summary.react?.cases?.[caseId]?.paintMs,
          report.summary["webui-light"]?.cases?.[caseId]?.paintMs,
        ),
      );
    }
    return row;
  });

  sections.push("2) End-to-End Commit + Paint — paintMs (median ms, lower is better):");
  sections.push(renderAsciiTable(jsHeaders, paintRows, jsAlign));
  sections.push("");

  // Section 3: Concurrency & Swap Fidelity
  const extraRows = [];
  if (report.caseIds.includes("interrupted8Times")) {
    extraRows.push([
      "interrupted8Times: urgentMaxDelayMs",
      ...fwIds.map((fwId) =>
        fmtMs(report.summary[fwId]?.cases?.interrupted8Times?.urgentMaxDelayMs),
      ),
    ]);
  }
  if (report.caseIds.includes("swap1k")) {
    extraRows.push([
      "swap1k: focusPreserved",
      ...fwIds.map((fwId) => {
        const flag = report.summary[fwId]?.cases?.swap1k?.focusPreserved;
        return flag === true ? "yes" : flag === false ? "no" : "—";
      }),
    ]);
  }
  if (extraRows.length > 0) {
    sections.push("3) Responsiveness & Swap Fidelity:");
    sections.push(
      renderAsciiTable(
        ["Check", ...fwIds],
        extraRows,
        ["left", ...fwIds.map(() => "right")],
      ),
    );
    sections.push("");
  }

  // Section 4: Memory (3x forced CDP GC) & Bundle size
  if (report.config.includeMemory) {
    const memRows = [
      [
        "heapBaselineMB (empty mount)",
        ...fwIds.map((id) => fmtMb(report.summary[id]?.memory?.heapBaselineMB)),
      ],
      [
        "heapAfterUpdate10kMB (retained)",
        ...fwIds.map((id) =>
          fmtMb(report.summary[id]?.memory?.heapAfterUpdate10kMB),
        ),
      ],
      [
        "heapUpdate10kDeltaMB (vs baseline)",
        ...fwIds.map((id) =>
          fmtMb(report.summary[id]?.memory?.heapUpdate10kDeltaMB),
        ),
      ],
      [
        "heapAfterClear10kMB (retained)",
        ...fwIds.map((id) =>
          fmtMb(report.summary[id]?.memory?.heapAfterClear10kMB),
        ),
      ],
      [
        "heapClear10kDeltaMB (leak check)",
        ...fwIds.map((id) =>
          fmtMb(report.summary[id]?.memory?.heapClear10kDeltaMB),
        ),
      ],
      [
        "Production bundle (KB)",
        ...fwIds.map((id) => {
          const b = report.summary[id]?.bundleBytes;
          return typeof b === "number" ? `${(b / 1024).toFixed(1)} KB` : "—";
        }),
      ],
    ];
    sections.push("4) V8 JS Heap (CDP 3x forced GC) & Bundle Size:");
    sections.push(
      renderAsciiTable(
        ["Metric", ...fwIds],
        memRows,
        ["left", ...fwIds.map(() => "right")],
      ),
    );
    sections.push("");
  }

  return sections.join("\n");
}

export function defaultDomOpsReportPath(quick = false) {
  const stamp = new Date().toISOString().replaceAll(":", "-").replace(/\..*$/u, "");
  const suffix = quick ? "quick" : "run";
  return resolve(repoRoot, "results", `dom-ops-${suffix}-${stamp}.json`);
}

export async function writeDomOpsReport(report, outputPath) {
  const resolvedPath = resolve(outputPath);
  await mkdir(dirname(resolvedPath), { recursive: true });
  await writeFile(resolvedPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return resolvedPath;
}
