// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import assert from "node:assert/strict";
import test from "node:test";
import { resolveFrameworkSpecs } from "../build.mjs";
import { formatHelp, parseDomOpsArgs } from "../cli.mjs";
import {
  DEFAULT_FRAMEWORK_IDS,
  DOM_OPS_CASE_IDS,
} from "../shared/contract.mjs";

test("parseDomOpsArgs returns defaults with 3 rounds and all 19 cases", () => {
  const opts = parseDomOpsArgs([]);
  assert.equal(opts.rounds, 3);
  assert.equal(opts.quick, false);
  assert.equal(opts.headless, true);
  assert.equal(opts.includeMemory, true);
  assert.equal(opts.write, true);
  assert.equal(opts.json, false);
  assert.deepEqual(opts.frameworks, DEFAULT_FRAMEWORK_IDS);
  assert.deepEqual(opts.cases, DOM_OPS_CASE_IDS);
  assert.equal(opts.cases.length, 19);
  assert.deepEqual(opts.reactOverrides, []);
});

test("parseDomOpsArgs supports quick mode, filters, overrides, and output flags", () => {
  const opts = parseDomOpsArgs([
    "--quick",
    "--headed",
    "--no-memory",
    "--no-write",
    "--json",
    "--frameworks",
    "webui-light,react",
    "--cases=create10k,swap1k,deep200",
    "--react-override",
    "react-38863=E:\\src\\react\\build\\node_modules",
    "--react-memo-override=react-aiden=E:\\src\\aiden-react",
    "--output",
    "results/custom.json",
  ]);
  assert.equal(opts.rounds, 1);
  assert.equal(opts.quick, true);
  assert.equal(opts.headless, false);
  assert.equal(opts.includeMemory, false);
  assert.equal(opts.write, false);
  assert.equal(opts.json, true);
  assert.equal(opts.outputPath, "results/custom.json");
  assert.deepEqual(opts.frameworks, ["webui-light", "react"]);
  assert.deepEqual(opts.cases, ["create10k", "swap1k", "deep200"]);
  assert.deepEqual(opts.reactOverrides, [
    {
      id: "react-38863",
      dir: "E:\\src\\react\\build\\node_modules",
      memoRows: false,
    },
    {
      id: "react-aiden",
      dir: "E:\\src\\aiden-react",
      memoRows: true,
    },
  ]);
});

test("parseDomOpsArgs rejects invalid flags, rounds, and malformed overrides", () => {
  assert.throws(() => parseDomOpsArgs(["--unknown-flag"]), /Unknown option/u);
  assert.throws(() => parseDomOpsArgs(["--rounds", "0"]), /positive integer/u);
  assert.throws(() => parseDomOpsArgs(["--rounds", "abc"]), /positive integer/u);
  assert.throws(
    () => parseDomOpsArgs(["--react-override", "missing-equals"]),
    /expects '<label>=<directory>'/u,
  );
  assert.throws(
    () =>
      parseDomOpsArgs([
        "--react-override",
        "dup=C:\\a",
        "--react-override",
        "dup=C:\\b",
      ]),
    /Duplicate React override/u,
  );
});

test("resolveFrameworkSpecs appends react overrides and rejects built-in collisions", () => {
  const specs = resolveFrameworkSpecs(
    ["webui-light", "react"],
    [{ id: "react-38863", dir: ".", memoRows: false }],
  );
  assert.deepEqual(
    specs.map((fw) => fw.id),
    ["webui-light", "react", "react-38863"],
  );
  assert.equal(specs[2].label, "React [react-38863]");

  assert.throws(
    () =>
      resolveFrameworkSpecs(
        ["react"],
        [{ id: "react", dir: ".", memoRows: false }],
      ),
    /collides with built-in/u,
  );
  assert.throws(
    () => resolveFrameworkSpecs(["does-not-exist"]),
    /Unknown framework/u,
  );
});

test("formatHelp lists CLI options and all 19 benchmark cases", () => {
  const help = formatHelp();
  assert.match(help, /--react-override/u);
  for (const caseId of DOM_OPS_CASE_IDS) {
    assert.ok(help.includes(caseId), `help should mention ${caseId}`);
  }
});
