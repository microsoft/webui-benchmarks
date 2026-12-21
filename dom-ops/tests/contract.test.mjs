// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import { resolve } from "node:path";
import test from "node:test";
import { resolveReactOverridePackagesRoot } from "../build.mjs";
import {
  aggregateResults,
  computeIqr,
  computeMedian,
  formatTerminalReport,
} from "../report.mjs";
import { startDomOpsServer } from "../server.mjs";
import { buildDeepChain, buildRichItems, buildRows } from "../shared/data.mjs";

test("data generators are deterministic and produce valid structures", () => {
  const a = buildRows(5, 1, 1337);
  const b = buildRows(5, 1, 1337);
  assert.deepEqual(a, b);
  assert.equal(a.length, 5);
  assert.equal(a[0].id, 1);
  assert.equal(a[4].id, 5);
  assert.equal(a[0].selected, false);

  const rich = buildRichItems(3, 100, 4242);
  assert.equal(rich.length, 3);
  assert.equal(rich[0].id, 100);
  assert.match(rich[0].title, /^Item #100:/u);

  const chain = buildDeepChain(5);
  let depth = 0;
  let cur = chain[0];
  while (cur) {
    depth += 1;
    if (cur.isLeaf) {
      assert.equal(cur.children.length, 0);
      break;
    }
    assert.equal(cur.children.length, 1);
    cur = cur.children[0];
  }
  assert.equal(depth, 5);
});

test("resolveReactOverridePackagesRoot locates direct and nested react packages", async () => {
  const tmp = await mkdtemp(resolve(os.tmpdir(), "dom-ops-react-override-"));
  try {
    const nested = resolve(tmp, "build", "node_modules");
    await mkdir(resolve(nested, "react"), { recursive: true });
    await mkdir(resolve(nested, "react-dom"), { recursive: true });
    await writeFile(resolve(nested, "react", "package.json"), '{"name":"react","version":"19.99.0"}');
    await writeFile(resolve(nested, "react-dom", "package.json"), '{"name":"react-dom","version":"19.99.0"}');

    assert.equal(resolveReactOverridePackagesRoot(tmp), nested);
    assert.equal(resolveReactOverridePackagesRoot(nested), nested);
    assert.throws(
      () => resolveReactOverridePackagesRoot(resolve(tmp, "nonexistent")),
      /does not exist/u,
    );
  } finally {
    await rm(tmp, { force: true, recursive: true });
  }
});

test("aggregateResults computes medians and formatTerminalReport renders comparison tables", () => {
  assert.equal(computeMedian([30, 10, 20]), 20);
  assert.equal(computeMedian([10, 20, 30, 40]), 25);
  assert.equal(computeIqr([10, 20, 30, 40]), 15);

  const frameworks = [
    { id: "webui-light", label: "WebUI (Light DOM)", version: "3.6.1", bundleBytes: 80_000, concurrencyModel: "microtask-batched" },
    { id: "react", label: "React", version: "19.3.1", bundleBytes: 240_000, concurrencyModel: "concurrent-startTransition" },
  ];
  const rawRounds = [
    {
      frameworkId: "webui-light",
      round: 1,
      cases: { swap1k: { jsMs: 0.4, paintMs: 12, focusPreserved: true } },
      memory: { heapBaselineMB: 2, heapAfterUpdate10kMB: 6, heapUpdate10kDeltaMB: 4, heapAfterClear10kMB: 2.02, heapClear10kDeltaMB: 0.02 },
    },
    {
      frameworkId: "webui-light",
      round: 2,
      cases: { swap1k: { jsMs: 0.6, paintMs: 14, focusPreserved: true } },
      memory: { heapBaselineMB: 2, heapAfterUpdate10kMB: 6.2, heapUpdate10kDeltaMB: 4.2, heapAfterClear10kMB: 2.04, heapClear10kDeltaMB: 0.04 },
    },
    {
      frameworkId: "react",
      round: 1,
      cases: { swap1k: { jsMs: 20, paintMs: 30, focusPreserved: true } },
      memory: { heapBaselineMB: 2.5, heapAfterUpdate10kMB: 25, heapUpdate10kDeltaMB: 22.5, heapAfterClear10kMB: 8, heapClear10kDeltaMB: 5.5 },
    },
    {
      frameworkId: "react",
      round: 2,
      cases: { swap1k: { jsMs: 24, paintMs: 34, focusPreserved: true } },
      memory: { heapBaselineMB: 2.5, heapAfterUpdate10kMB: 27, heapUpdate10kDeltaMB: 24.5, heapAfterClear10kMB: 9, heapClear10kDeltaMB: 6.5 },
    },
  ];
  const summary = aggregateResults({
    frameworks,
    caseIds: ["swap1k"],
    rawRounds,
  });
  assert.equal(summary["webui-light"].cases.swap1k.jsMs, 0.5);
  assert.equal(summary.react.cases.swap1k.jsMs, 22);

  const text = formatTerminalReport({
    config: { rounds: 2, includeMemory: true },
    environment: { crossOriginIsolated: true, browserVersion: "160.0" },
    caseIds: ["swap1k"],
    frameworks,
    summary,
  });
  assert.match(text, /WebUI vs React/u);
  assert.match(text, /44\.00x/u);
  assert.match(text, /heapAfterUpdate10kMB/u);
});

test("startDomOpsServer serves COOP/COEP headers and blocks path traversal", async () => {
  const tmp = await mkdtemp(resolve(os.tmpdir(), "dom-ops-server-"));
  try {
    await writeFile(resolve(tmp, "index.html"), "<!doctype html><h1>ok</h1>");
    const server = await startDomOpsServer(tmp);
    try {
      const ok = await fetch(`${server.url}/index.html`);
      assert.equal(ok.status, 200);
      assert.equal(ok.headers.get("cross-origin-opener-policy"), "same-origin");
      assert.equal(ok.headers.get("cross-origin-embedder-policy"), "require-corp");
      assert.equal(ok.headers.get("cache-control"), "no-store");

      const traversal = await fetch(`${server.url}/..%2f..%2fpackage.json`);
      assert.equal(traversal.status, 403);
    } finally {
      await server.stop();
    }
  } finally {
    await rm(tmp, { force: true, recursive: true });
  }
});
