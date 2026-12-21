// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { chromium } from "@playwright/test";
import os from "node:os";
import process from "node:process";
import { buildDomOpsApps, resolveFrameworkSpecs } from "./build.mjs";
import {
  aggregateResults,
  defaultDomOpsReportPath,
  formatTerminalReport,
  writeDomOpsReport,
} from "./report.mjs";
import { startDomOpsServer } from "./server.mjs";
import {
  DOM_OPS_CASES,
  DOM_OPS_REPORT_SCHEMA,
} from "./shared/contract.mjs";

const CHROMIUM_ARGS = Object.freeze([
  "--js-flags=--expose-gc",
  "--disable-backgrounding-occluded-windows",
  "--disable-background-timer-throttling",
  "--disable-renderer-backgrounding",
  "--disable-features=CalculateNativeWinOcclusion",
  "--enable-precise-memory-info",
]);

const DEFAULT_VIEWPORT = Object.freeze({ width: 1_440, height: 900 });
const BYTES_PER_MB = 1024 * 1024;

// Deterministic Fisher-Yates shuffle per round to eliminate order bias.
function roundOrder(items, roundIndex) {
  const list = items.slice();
  let state = (0x9e3779b9 ^ ((roundIndex + 1) * 2654435761)) >>> 0;
  for (let i = list.length - 1; i > 0; i -= 1) {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const j = ((t ^ (t >>> 14)) >>> 0) % (i + 1);
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

async function collectForcedGcHeapMB(cdpSession, passes = 3) {
  await cdpSession.send("HeapProfiler.enable");
  for (let i = 0; i < passes; i += 1) {
    await cdpSession.send("HeapProfiler.collectGarbage");
  }
  try {
    const usage = await cdpSession.send("Runtime.getHeapUsage");
    return usage.usedSize / BYTES_PER_MB;
  } catch {
    const perf = await cdpSession.send("Performance.getMetrics");
    const entry = perf.metrics.find((m) => m.name === "JSHeapUsedSize");
    if (!entry || !Number.isFinite(entry.value)) {
      throw new Error("CDP did not report JSHeapUsedSize");
    }
    return entry.value / BYTES_PER_MB;
  }
}

async function runFrameworkInFreshBrowser({
  framework,
  cases,
  serverUrl,
  headless,
  quick,
  includeMemory,
  roundIndex,
  orderIndex,
}) {
  const browser = await chromium.launch({
    args: CHROMIUM_ARGS,
    headless,
  });
  const browserVersion = browser.version();
  try {
    const context = await browser.newContext({
      viewport: DEFAULT_VIEWPORT,
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => {
      pageErrors.push(error instanceof Error ? error.message : String(error));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        pageErrors.push(`console.error: ${msg.text()}`);
      }
    });

    const cdpSession = await context.newCDPSession(page);
    await page.goto(`${serverUrl}/${framework.id}/index.html`, {
      waitUntil: "load",
      timeout: 30_000,
    });

    await page.waitForFunction(
      () => globalThis.__DOM_OPS_READY__ === true
        && typeof globalThis.__DOM_OPS_DRIVER__?.runCaseInPage === "function",
      undefined,
      { timeout: 30_000 },
    );

    const crossOriginIsolated = await page.evaluate(
      () => globalThis.crossOriginIsolated === true,
    );
    if (!crossOriginIsolated) {
      throw new Error(
        `Page for '${framework.id}' is not crossOriginIsolated (COOP/COEP headers missing)`,
      );
    }

    if (!headless) {
      await page.bringToFront();
    }

    const caseResults = {};
    for (const caseDef of cases) {
      const effectiveConfig = {
        warmup: quick ? caseDef.quickWarmup : caseDef.warmup,
        samples: quick ? caseDef.quickSamples : caseDef.samples,
        jsBatchSize: quick ? Math.min(10, caseDef.jsBatchSize) : caseDef.jsBatchSize,
      };
      const result = await page.evaluate(
        ({ caseId, cfg }) =>
          globalThis.__DOM_OPS_DRIVER__.runCaseInPage(caseId, cfg),
        { caseId: caseDef.id, cfg: effectiveConfig },
      );
      caseResults[caseDef.id] = result;
    }

    let memory = null;
    if (includeMemory) {
      await page.evaluate(() =>
        globalThis.__DOM_OPS_DRIVER__.prepareMemoryPhaseInPage("baseline"),
      );
      const heapBaselineMB = await collectForcedGcHeapMB(cdpSession, 3);

      await page.evaluate(() =>
        globalThis.__DOM_OPS_DRIVER__.prepareMemoryPhaseInPage("afterUpdate10k"),
      );
      const heapAfterUpdate10kMB = await collectForcedGcHeapMB(cdpSession, 3);

      await page.evaluate(() =>
        globalThis.__DOM_OPS_DRIVER__.prepareMemoryPhaseInPage("afterClear10k"),
      );
      const heapAfterClear10kMB = await collectForcedGcHeapMB(cdpSession, 3);

      memory = {
        heapBaselineMB,
        heapAfterUpdate10kMB,
        heapUpdate10kDeltaMB: heapAfterUpdate10kMB - heapBaselineMB,
        heapAfterClear10kMB,
        heapClear10kDeltaMB: heapAfterClear10kMB - heapBaselineMB,
      };
    }

    if (pageErrors.length > 0) {
      throw new Error(
        `Page errors during '${framework.id}' round ${roundIndex + 1}: ${pageErrors.join("; ")}`,
      );
    }

    await context.close();
    return {
      browserVersion,
      crossOriginIsolated,
      roundResult: {
        frameworkId: framework.id,
        round: roundIndex + 1,
        order: orderIndex + 1,
        cases: caseResults,
        memory,
      },
    };
  } finally {
    await browser.close();
  }
}

export async function runDomOpsBenchmark(options) {
  const caseById = new Map(DOM_OPS_CASES.map((item) => [item.id, item]));
  const selectedCases = options.cases.map((id) => {
    const def = caseById.get(id);
    if (!def) {
      throw new RangeError(
        `Unknown case '${id}'. Available cases: ${DOM_OPS_CASES.map((c) => c.id).join(", ")}`,
      );
    }
    return def;
  });

  const frameworkSpecs = resolveFrameworkSpecs(
    options.frameworks,
    options.reactOverrides,
  );
  const progress = options.progress ?? (() => {});

  progress(
    `Building ${frameworkSpecs.length} production bundle(s): ${
      frameworkSpecs.map((fw) => fw.id).join(", ")
    }...`,
  );
  const built = await buildDomOpsApps(frameworkSpecs);

  const enrichedFrameworks = frameworkSpecs.map((fw) => ({
    ...fw,
    bundleBytes: built.artifacts[fw.id]?.bundleBytes ?? null,
    override: built.artifacts[fw.id]?.override ?? null,
    version: built.artifacts[fw.id]?.version ?? null,
  }));

  const server = await startDomOpsServer(built.distDir);
  const rawRounds = [];
  let browserVersion = null;
  let crossOriginIsolated = false;

  try {
    for (let round = 0; round < options.rounds; round += 1) {
      const order = roundOrder(enrichedFrameworks, round);
      progress(
        `Round ${round + 1}/${options.rounds} order: ${
          order.map((fw) => fw.id).join(" -> ")
        }`,
      );
      for (let orderIdx = 0; orderIdx < order.length; orderIdx += 1) {
        const fw = order[orderIdx];
        progress(
          `  [round ${round + 1}/${options.rounds}] running ${fw.id} (${selectedCases.length} cases${options.includeMemory ? " + CDP heap" : ""})...`,
        );
        const outcome = await runFrameworkInFreshBrowser({
          framework: fw,
          cases: selectedCases,
          serverUrl: server.url,
          headless: options.headless,
          quick: options.quick,
          includeMemory: options.includeMemory,
          roundIndex: round,
          orderIndex: orderIdx,
        });
        browserVersion ??= outcome.browserVersion;
        crossOriginIsolated = outcome.crossOriginIsolated;
        rawRounds.push(outcome.roundResult);
      }
    }
  } finally {
    await server.stop();
  }

  const caseIds = selectedCases.map((c) => c.id);
  const summary = aggregateResults({
    frameworks: enrichedFrameworks,
    caseIds,
    rawRounds,
  });

  const report = {
    schema: DOM_OPS_REPORT_SCHEMA,
    generatedAt: new Date().toISOString(),
    config: {
      rounds: options.rounds,
      quick: options.quick,
      headless: options.headless,
      includeMemory: options.includeMemory,
      caseCount: caseIds.length,
    },
    environment: {
      browserVersion,
      crossOriginIsolated,
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      cpuModel: os.cpus()[0]?.model ?? "unknown",
      cpuCount: os.cpus().length,
    },
    caseIds,
    frameworks: enrichedFrameworks,
    summary,
    rawRounds,
  };

  let writtenPath = null;
  if (options.write !== false) {
    const outPath = options.outputPath ?? defaultDomOpsReportPath(options.quick);
    writtenPath = await writeDomOpsReport(report, outPath);
  }

  return {
    report,
    terminalText: formatTerminalReport(report),
    writtenPath,
  };
}
