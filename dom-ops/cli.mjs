// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import process from "node:process";
import { fileURLToPath } from "node:url";
import { runDomOpsBenchmark } from "./runner.mjs";
import {
  BUILTIN_FRAMEWORKS,
  DEFAULT_FRAMEWORK_IDS,
  DOM_OPS_CASE_IDS,
} from "./shared/contract.mjs";

export function formatHelp() {
  return [
    "Usage: node dom-ops/cli.mjs [options]",
    "",
    "DOM-ops & reconciliation benchmark harness (React #38863 / aidenybai#1 parity suite).",
    "",
    "Options:",
    "  --frameworks <list>            Comma-separated framework IDs",
    `                                 Default: ${DEFAULT_FRAMEWORK_IDS.join(",")}`,
    `                                 All built-ins: ${BUILTIN_FRAMEWORKS.map((f) => f.id).join(",")}`,
    "  --cases <list>                 Comma-separated case IDs (default: all 19 cases)",
    "  --rounds <n>                   Interleaved fresh-browser rounds (default: 3; quick: 1)",
    "  --quick                        1 round with minimal warmups/samples for fast smoke checks",
    "  --headed                       Run Chromium in headed mode (default: headless)",
    "  --react-override <label=path>  Compare a local React production build (repeatable)",
    "                                 Example: --react-override react-38863=E:\\src\\react\\build\\node_modules",
    "  --react-memo-override <l=path> Same as --react-override with per-row React.memo enabled",
    "  --no-memory                    Skip 3x CDP GC heap measurement phases",
    "  --output <file>                JSON report path (default: results/dom-ops-*.json)",
    "  --no-write                     Do not write JSON report file to disk",
    "  --json                         Print JSON report instead of terminal table",
    "  --help, -h                     Show this help message",
    "",
    `Available cases (${DOM_OPS_CASE_IDS.length}):`,
    `  ${DOM_OPS_CASE_IDS.join(", ")}`,
  ].join("\n");
}

function parseList(value, flagName) {
  const parts = String(value ?? "")
    .split(/[\s,]+/u)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  if (parts.length === 0) {
    throw new RangeError(`${flagName} requires at least one value`);
  }
  return parts;
}

function parseOverrideArg(value, flagName, memoRows) {
  const eqIndex = String(value ?? "").indexOf("=");
  if (eqIndex <= 0 || eqIndex === value.length - 1) {
    throw new RangeError(
      `${flagName} expects '<label>=<directory>' (e.g. react-38863=E:\\react\\build\\node_modules)`,
    );
  }
  const id = value.slice(0, eqIndex).trim();
  const dir = value.slice(eqIndex + 1).trim();
  if (!/^[a-z0-9][a-z0-9._-]*$/iu.test(id)) {
    throw new RangeError(
      `${flagName} label '${id}' must use only letters, digits, '.', '_', or '-'`,
    );
  }
  return Object.freeze({ id, dir, memoRows });
}

export function parseDomOpsArgs(argv) {
  let frameworks = null;
  let cases = null;
  let rounds = null;
  let quick = false;
  let headless = true;
  let includeMemory = true;
  let outputPath = null;
  let write = true;
  let json = false;
  let help = false;
  const reactOverrides = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const nextValue = () => {
      if (i + 1 >= argv.length) {
        throw new RangeError(`Missing value for ${arg}`);
      }
      i += 1;
      return argv[i];
    };

    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--frameworks") {
      frameworks = parseList(nextValue(), "--frameworks");
    } else if (arg.startsWith("--frameworks=")) {
      frameworks = parseList(arg.slice("--frameworks=".length), "--frameworks");
    } else if (arg === "--cases") {
      cases = parseList(nextValue(), "--cases");
    } else if (arg.startsWith("--cases=")) {
      cases = parseList(arg.slice("--cases=".length), "--cases");
    } else if (arg === "--rounds") {
      rounds = Number(nextValue());
    } else if (arg.startsWith("--rounds=")) {
      rounds = Number(arg.slice("--rounds=".length));
    } else if (arg === "--quick") {
      quick = true;
    } else if (arg === "--headed") {
      headless = false;
    } else if (arg === "--headless") {
      headless = true;
    } else if (arg === "--no-memory") {
      includeMemory = false;
    } else if (arg === "--react-override") {
      reactOverrides.push(parseOverrideArg(nextValue(), "--react-override", false));
    } else if (arg.startsWith("--react-override=")) {
      reactOverrides.push(
        parseOverrideArg(
          arg.slice("--react-override=".length),
          "--react-override",
          false,
        ),
      );
    } else if (arg === "--react-memo-override") {
      reactOverrides.push(
        parseOverrideArg(nextValue(), "--react-memo-override", true),
      );
    } else if (arg.startsWith("--react-memo-override=")) {
      reactOverrides.push(
        parseOverrideArg(
          arg.slice("--react-memo-override=".length),
          "--react-memo-override",
          true,
        ),
      );
    } else if (arg === "--output") {
      outputPath = nextValue();
    } else if (arg.startsWith("--output=")) {
      outputPath = arg.slice("--output=".length);
    } else if (arg === "--no-write") {
      write = false;
    } else if (arg === "--json") {
      json = true;
    } else {
      throw new RangeError(`Unknown option '${arg}'. Run with --help for usage.`);
    }
  }

  const effectiveRounds = rounds ?? (quick ? 1 : 3);
  if (!Number.isInteger(effectiveRounds) || effectiveRounds <= 0) {
    throw new RangeError("--rounds must be a positive integer");
  }

  const seenOverrideIds = new Set();
  for (const override of reactOverrides) {
    if (seenOverrideIds.has(override.id)) {
      throw new RangeError(`Duplicate React override label '${override.id}'`);
    }
    seenOverrideIds.add(override.id);
  }

  return Object.freeze({
    cases: Object.freeze(cases ?? [...DOM_OPS_CASE_IDS]),
    frameworks: Object.freeze(frameworks ?? [...DEFAULT_FRAMEWORK_IDS]),
    headless,
    help,
    includeMemory,
    json,
    outputPath,
    quick,
    reactOverrides: Object.freeze(reactOverrides),
    rounds: effectiveRounds,
    write,
  });
}

async function main() {
  const options = parseDomOpsArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(`${formatHelp()}\n`);
    return;
  }

  const { report, terminalText, writtenPath } = await runDomOpsBenchmark({
    ...options,
    progress: options.json
      ? () => {}
      : (line) => process.stderr.write(`${line}\n`),
  });

  if (options.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(`\n${terminalText}\n`);
    if (writtenPath) {
      process.stdout.write(`JSON report written to: ${writtenPath}\n`);
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    process.stderr.write(
      `dom-ops benchmark failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  });
}
