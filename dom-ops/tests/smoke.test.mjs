// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runDomOpsBenchmark } from "../runner.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..", "..");

test("Chromium end-to-end smoke verifies all frameworks and --react-override", async () => {
  const selectedCases = [
    "swap1k",
    "update10th1k",
    "select1k",
    "deep200",
    "small4",
    "interrupted8Times",
  ];
  const frameworks = [
    "webui-light",
    "webui-shadow",
    "react",
    "react-memo",
    "preact",
    "vue",
    "solid",
    "svelte",
    "vanilla",
  ];

  const { report } = await runDomOpsBenchmark({
    cases: selectedCases,
    frameworks,
    headless: true,
    includeMemory: true,
    outputPath: null,
    quick: true,
    // Verify --react-override wiring end-to-end against installed node_modules/react
    reactOverrides: [
      { id: "react-custom", dir: repoRoot, memoRows: false },
    ],
    rounds: 1,
    write: false,
  });

  assert.equal(report.environment.crossOriginIsolated, true);
  assert.equal(report.frameworks.length, frameworks.length + 1);

  for (const fw of report.frameworks) {
    const entry = report.summary[fw.id];
    assert.ok(entry, `missing summary for ${fw.id}`);
    assert.ok(entry.bundleBytes > 0, `${fw.id} bundleBytes > 0`);

    for (const caseId of selectedCases) {
      const m = entry.cases[caseId];
      assert.ok(
        typeof m.jsMs === "number" && m.jsMs > 0,
        `${fw.id}.${caseId}.jsMs should be > 0`,
      );
      assert.ok(
        typeof m.paintMs === "number" && m.paintMs >= m.jsMs,
        `${fw.id}.${caseId}.paintMs should be >= jsMs`,
      );
    }

    assert.ok(
      typeof entry.cases.interrupted8Times.urgentMaxDelayMs === "number"
        && entry.cases.interrupted8Times.urgentMaxDelayMs > 0,
      `${fw.id}.interrupted8Times.urgentMaxDelayMs should be > 0`,
    );

    assert.ok(
      entry.memory.heapAfterUpdate10kMB > entry.memory.heapBaselineMB,
      `${fw.id} heapAfterUpdate10kMB should exceed baseline`,
    );
    assert.ok(
      entry.memory.heapAfterClear10kMB < entry.memory.heapAfterUpdate10kMB,
      `${fw.id} heapAfterClear10kMB should drop after clearing 10k rows`,
    );
  }
});
