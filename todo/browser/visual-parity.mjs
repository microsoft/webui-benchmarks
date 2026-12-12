// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { chromium } from "@playwright/test";
import { appendFile, mkdir, rm, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import process from "node:process";
import { runDemo } from "../demo/cli.mjs";
import { isMainModule } from "../servers/lib/cli.mjs";
import { STATE_VARIANT_COUNT } from "../shared/contract.mjs";
import {
  compareRgbaImages,
  decodePng,
  encodePng,
  readPngDimensions,
} from "./png-diff.mjs";
import {
  buildVisualParityReport,
  formatVisualParitySummary,
  renderVisualParityHtmlReport,
  renderVisualParityMarkdownSummary,
} from "./visual-parity-report.mjs";

export const DEFAULT_URL = "http://127.0.0.1:8080";
export const DEFAULT_BASELINE_PRODUCT_ID = "webui-rust-actix--progressive";
export const DEFAULT_VIEWPORT = Object.freeze({ height: 900, width: 1280 });
export const DEFAULT_OUT_DIR = "results/visual-parity";
export const CANONICAL_TIMESTAMP = "2026-01-01T00:00:00.000000Z";
export const MAX_CONCURRENCY = 32;

export function defaultConcurrency(cpuCount = availableParallelism()) {
  if (!Number.isFinite(cpuCount) || cpuCount < 1) {
    return 1;
  }
  return Math.max(1, Math.min(Math.floor(cpuCount), 16));
}

export function browserPoolSize(workerCount) {
  if (!Number.isFinite(workerCount) || workerCount <= 1) {
    return 1;
  }
  return Math.min(Math.floor(workerCount), Math.max(1, Math.ceil(workerCount / 3)));
}

const CHROMIUM_ARGS = Object.freeze([
  "--disable-accelerated-2d-canvas",
  "--disable-backgrounding-occluded-windows",
  "--disable-background-timer-throttling",
  "--disable-gpu",
  "--disable-gpu-compositing",
  "--disable-gpu-rasterization",
  "--disable-lcd-text",
  "--disable-partial-raster",
  "--disable-renderer-backgrounding",
  "--disable-skia-runtime-opts",
  "--disable-software-rasterizer",
  "--disable-features=CalculateNativeWinOcclusion,SkiaGraphite,Vulkan",
  "--enable-blink-features=DeclarativeCSSModules",
  "--font-render-hinting=none",
  "--force-color-profile=srgb",
]);

export const VISUAL_PARITY_STATES = Object.freeze([
  Object.freeze({
    description: "Initial hydrated Work page (/dynamic)",
    group: "work",
    id: "01-work-initial",
    label: "Work initial",
    route: "/dynamic",
  }),
  Object.freeze({
    description: 'Workspace search filtered to "Todo 0050"',
    group: "workspace",
    id: "02-work-search",
    label: "Search",
    route: "/dynamic",
  }),
  Object.freeze({
    description: "Workspace status, priority, assignment facets and title sort",
    group: "workspace",
    id: "03-work-facets-sort",
    label: "Facets + sort",
    route: "/dynamic",
  }),
  Object.freeze({
    description: "Workspace row selection, CSV export, and saved view",
    group: "workspace",
    id: "04-work-select-export-save",
    label: "Select + export + save",
    route: "/dynamic",
  }),
  Object.freeze({
    description: "Workspace selection archived (0 matching rows)",
    group: "workspace",
    id: "05-work-archive",
    label: "Archive",
    route: "/dynamic",
  }),
  Object.freeze({
    description: "Reset workspace and open Board view tab",
    group: "workspace",
    id: "06-work-board",
    label: "Board tab",
    route: "/dynamic",
  }),
  Object.freeze({
    description: "Workspace Insights tab with D3 charts and priority bars",
    group: "workspace",
    id: "07-work-insights",
    label: "Insights tab",
    route: "/dynamic",
  }),
  Object.freeze({
    description: "Expanded workspace automation schedule set to weekly",
    group: "workspace",
    id: "08-work-schedule",
    label: "Schedule (weekly)",
    route: "/dynamic",
  }),
  Object.freeze({
    description: "Reset workspace back to default Table view",
    group: "workspace",
    id: "09-work-reset-table",
    label: "Reset table",
    route: "/dynamic",
  }),
  Object.freeze({
    description: "Todo list filtered to Pending items",
    group: "todos",
    id: "10-todos-filter-pending",
    label: "Pending filter",
    route: "/dynamic",
  }),
  Object.freeze({
    description: "Todo list filtered to Completed items",
    group: "todos",
    id: "11-todos-filter-completed",
    label: "Completed filter",
    route: "/dynamic",
  }),
  Object.freeze({
    description: "Todo list filtered back to All 100 items",
    group: "todos",
    id: "12-todos-filter-all",
    label: "All filter",
    route: "/dynamic",
  }),
  Object.freeze({
    description: "Sentinel todo-0050 selected and completion toggled",
    group: "todos",
    id: "13-todos-select-and-toggle",
    label: "Select + toggle",
    route: "/dynamic",
  }),
  Object.freeze({
    description: "Completed todos cleared from work queue",
    group: "todos",
    id: "14-todos-clear-completed",
    label: "Clear completed",
    route: "/dynamic",
  }),
  Object.freeze({
    description: "Activity page opened via navigation link (48 events)",
    group: "activity",
    id: "15-activity-initial",
    label: "Activity initial",
    route: "/activity",
  }),
  Object.freeze({
    description: "Activity page filtered to Deployment events (16 events)",
    group: "activity",
    id: "16-activity-filter-deployment",
    label: "Activity deployment",
    route: "/activity",
  }),
  Object.freeze({
    description: "Activity event activity-0026 detail expanded",
    group: "activity",
    id: "17-activity-expand-detail",
    label: "Activity expand",
    route: "/activity",
  }),
  Object.freeze({
    description: "Activity events marked all read",
    group: "activity",
    id: "18-activity-mark-read",
    label: "Activity mark read",
    route: "/activity",
  }),
  Object.freeze({
    description: "Settings page opened via navigation link",
    group: "settings",
    id: "19-settings-initial",
    label: "Settings initial",
    route: "/settings",
  }),
  Object.freeze({
    description: "Settings daily-digest toggled, compact density selected, saved",
    group: "settings",
    id: "20-settings-configured",
    label: "Settings saved",
    route: "/settings",
  }),
  Object.freeze({
    description: "Returned to Work page via navigation link (100 items)",
    group: "navigation",
    id: "21-work-return",
    label: "Work return",
    route: "/dynamic",
  }),
  Object.freeze({
    description: "Direct URL visit to /activity",
    group: "direct-routes",
    id: "22-direct-activity",
    label: "Direct /activity",
    route: "/activity",
  }),
  Object.freeze({
    description: "Direct URL visit to /settings",
    group: "direct-routes",
    id: "23-direct-settings",
    label: "Direct /settings",
    route: "/settings",
  }),
  Object.freeze({
    description: "Direct URL visit to /cached",
    group: "direct-routes",
    id: "24-direct-cached",
    label: "Direct /cached",
    route: "/cached",
  }),
]);

function nextValue(argv, index, option) {
  const value = argv[index + 1];
  if (value === undefined) {
    throw new Error(`${option} requires a value`);
  }
  return value;
}

function splitCommaList(value) {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function normalizeBaseUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid --url '${rawUrl}'`);
  }
  return parsed.toString().replace(/\/+$/u, "");
}

export function parseVisualParityOptions(
  argv,
  { cpuCount = availableParallelism() } = {},
) {
  const options = {
    appFilters: [],
    baseline: DEFAULT_BASELINE_PRODUCT_ID,
    concurrency: defaultConcurrency(cpuCount),
    embedImages: false,
    fullPage: true,
    githubSummary: false,
    headless: true,
    help: false,
    includeSelfCheck: false,
    json: false,
    mode: "all",
    normalizeTimestamps: true,
    outDir: DEFAULT_OUT_DIR,
    productFilters: [],
    selfCheck: false,
    startDemo: false,
    stateFilters: [],
    summaryFile: null,
    targetVariant: 1,
    threshold: 0,
    timeoutMs: 15_000,
    url: DEFAULT_URL,
    viewport: { ...DEFAULT_VIEWPORT },
  };

  for (let index = 0; index < argv.length; index += 1) {
    const option = argv[index];
    if (option === "--") {
      continue;
    } else if (option === "--url") {
      options.url = normalizeBaseUrl(nextValue(argv, index, option));
      index += 1;
    } else if (option === "--baseline") {
      options.baseline = nextValue(argv, index, option).trim();
      if (options.baseline.length === 0) {
        throw new Error("--baseline requires a non-empty product id");
      }
      index += 1;
    } else if (option === "--apps" || option === "--app") {
      options.appFilters.push(...splitCommaList(nextValue(argv, index, option)));
      index += 1;
    } else if (option === "--products" || option === "--product") {
      options.productFilters.push(
        ...splitCommaList(nextValue(argv, index, option)),
      );
      index += 1;
    } else if (option === "--mode") {
      const mode = nextValue(argv, index, option).trim().toLowerCase();
      if (!["all", "progressive", "complete"].includes(mode)) {
        throw new Error(
          `--mode must be one of all, progressive, complete; received '${mode}'`,
        );
      }
      options.mode = mode;
      index += 1;
    } else if (option === "--states" || option === "--state") {
      options.stateFilters.push(
        ...splitCommaList(nextValue(argv, index, option)),
      );
      index += 1;
    } else if (option === "--viewport") {
      const value = nextValue(argv, index, option);
      const match = /^(\d+)x(\d+)$/u.exec(value);
      if (match === null) {
        throw new Error("--viewport must use WIDTHxHEIGHT (e.g. 1280x900)");
      }
      const width = Number(match[1]);
      const height = Number(match[2]);
      if (width < 320 || height < 240) {
        throw new Error("--viewport dimensions must be at least 320x240");
      }
      options.viewport = { height, width };
      index += 1;
    } else if (option === "--full-page") {
      options.fullPage = true;
    } else if (option === "--no-full-page") {
      options.fullPage = false;
    } else if (option === "--concurrency") {
      const raw = nextValue(argv, index, option).trim().toLowerCase();
      if (raw === "auto") {
        options.concurrency = defaultConcurrency(cpuCount);
      } else {
        const parsed = Number(raw);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_CONCURRENCY) {
          throw new Error(
            `--concurrency must be 'auto' or an integer between 1 and ${MAX_CONCURRENCY}`,
          );
        }
        options.concurrency = parsed;
      }
      index += 1;
    } else if (option === "--out" || option === "--output") {
      options.outDir = nextValue(argv, index, option);
      index += 1;
    } else if (option === "--threshold") {
      const parsed = Number(nextValue(argv, index, option));
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 255) {
        throw new Error("--threshold must be an integer between 0 and 255");
      }
      options.threshold = parsed;
      index += 1;
    } else if (option === "--variant") {
      const parsed = Number(nextValue(argv, index, option));
      if (
        !Number.isInteger(parsed)
        || parsed < 1
        || parsed > STATE_VARIANT_COUNT
      ) {
        throw new Error(
          `--variant must be an integer between 1 and ${STATE_VARIANT_COUNT}`,
        );
      }
      options.targetVariant = parsed;
      index += 1;
    } else if (option === "--timeout") {
      const parsed = Number(nextValue(argv, index, option));
      if (!Number.isFinite(parsed) || parsed < 1_000) {
        throw new Error("--timeout must be at least 1000 ms");
      }
      options.timeoutMs = parsed;
      index += 1;
    } else if (option === "--normalize-timestamps") {
      options.normalizeTimestamps = true;
    } else if (option === "--no-normalize-timestamps") {
      options.normalizeTimestamps = false;
    } else if (option === "--self-check") {
      options.selfCheck = true;
    } else if (option === "--include-self-check") {
      options.includeSelfCheck = true;
    } else if (option === "--start-demo") {
      options.startDemo = true;
    } else if (option === "--github-summary") {
      options.githubSummary = true;
    } else if (option === "--summary-file") {
      options.summaryFile = nextValue(argv, index, option);
      index += 1;
    } else if (option === "--embed-images") {
      options.embedImages = true;
    } else if (option === "--headed") {
      options.headless = false;
    } else if (option === "--json") {
      options.json = true;
    } else if (option === "--help" || option === "-h") {
      options.help = true;
    } else {
      throw new Error(`Unknown visual parity option '${option}'`);
    }
  }

  return options;
}

export function selectVisualParityStates(stateFilters = []) {
  if (stateFilters.length === 0) {
    return VISUAL_PARITY_STATES;
  }
  const byId = new Map(VISUAL_PARITY_STATES.map((state) => [state.id, state]));
  const selectedIds = new Set();
  for (const filter of stateFilters) {
    if (byId.has(filter)) {
      selectedIds.add(filter);
      continue;
    }
    const groupMatches = VISUAL_PARITY_STATES.filter(
      (state) => state.group === filter,
    );
    if (groupMatches.length > 0) {
      for (const state of groupMatches) {
        selectedIds.add(state.id);
      }
      continue;
    }
    throw new Error(
      `Unknown state or group '${filter}'. Valid states: ${VISUAL_PARITY_STATES.map((s) => s.id).join(", ")}`,
    );
  }
  return Object.freeze(
    VISUAL_PARITY_STATES.filter((state) => selectedIds.has(state.id)),
  );
}

export function selectVisualParityProducts(products, options) {
  if (!Array.isArray(products) || products.length === 0) {
    throw new Error("Server returned an empty product registry");
  }
  const byId = new Map(products.map((product) => [product.id, product]));
  const baseline = byId.get(options.baseline);
  if (baseline === undefined) {
    throw new Error(
      `Baseline product '${options.baseline}' not found in registry. Available: ${products.map((p) => p.id).join(", ")}`,
    );
  }

  const hasExplicitFilters =
    options.productFilters.length > 0 || options.appFilters.length > 0;

  if (options.selfCheck && !options.includeSelfCheck && !hasExplicitFilters) {
    return {
      baseline,
      targets: [{ isSelfCheck: true, product: baseline }],
    };
  }

  for (const productId of options.productFilters) {
    if (!byId.has(productId)) {
      throw new Error(
        `Unknown product filter '${productId}'. Available: ${products.map((p) => p.id).join(", ")}`,
      );
    }
  }

  if (options.appFilters.length > 0) {
    const knownApps = new Set(
      products.flatMap((product) => [product.application, product.caseId]),
    );
    for (const app of options.appFilters) {
      if (!knownApps.has(app)) {
        throw new Error(
          `Unknown app filter '${app}'. Available: ${[...new Set(products.map((p) => p.application))].join(", ")}`,
        );
      }
    }
  }

  const productFilterSet = new Set(options.productFilters);
  const appFilterSet = new Set(options.appFilters);

  const selected = [];
  if (options.selfCheck || options.includeSelfCheck) {
    selected.push({ isSelfCheck: true, product: baseline });
  }

  for (const product of products) {
    if (options.mode !== "all" && product.responseMode !== options.mode) {
      continue;
    }
    if (productFilterSet.size > 0 && !productFilterSet.has(product.id)) {
      continue;
    }
    if (
      appFilterSet.size > 0
      && !appFilterSet.has(product.application)
      && !appFilterSet.has(product.caseId)
    ) {
      continue;
    }
    if (product.id === baseline.id) {
      if (
        productFilterSet.has(baseline.id)
        && !options.selfCheck
        && !options.includeSelfCheck
      ) {
        selected.push({ isSelfCheck: true, product });
      }
      continue;
    }
    selected.push({ isSelfCheck: false, product });
  }

  if (selected.length === 0) {
    throw new Error(
      "No target products matched the provided --mode / --apps / --products filters",
    );
  }

  return { baseline, targets: selected };
}

function sleep(ms) {
  return new Promise((resolvePromise) => {
    setTimeout(resolvePromise, ms);
  });
}

async function fetchWithRetry(url, { retries = 5, timeoutMs = 30_000 } = {}) {
  let attempt = 0;
  while (true) {
    const response = await fetch(url, {
      headers: { "accept-encoding": "identity" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status !== 429 || attempt >= retries) {
      return response;
    }
    const retryAfterSeconds = Number(response.headers.get("retry-after"));
    const delayMs = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
      ? Math.min(retryAfterSeconds * 1_000, 10_000)
      : Math.min(250 * 2 ** attempt, 4_000);
    await response.arrayBuffer().catch(() => {});
    await sleep(delayMs);
    attempt += 1;
  }
}

export async function fetchHostedProducts(baseUrl) {
  const registryUrl = `${baseUrl}/_demo/apps.json`;
  const response = await fetchWithRetry(registryUrl);
  if (!response.ok) {
    throw new Error(
      `Failed to fetch product registry from ${registryUrl} (HTTP ${response.status})`,
    );
  }
  const payload = await response.json();
  if (!Array.isArray(payload?.products)) {
    throw new Error(
      `Invalid product registry payload from ${registryUrl}: missing products array`,
    );
  }
  return payload.products;
}

export function parseVariantFromResponse(headers, bodyText) {
  const headerVal = headers?.get?.("x-webui-bench-variant");
  if (headerVal !== null && headerVal !== undefined && /^\d+$/u.test(headerVal)) {
    const parsed = Number(headerVal);
    if (parsed >= 0 && parsed < STATE_VARIANT_COUNT) {
      return parsed + 1;
    }
  }
  const variantMatch = /Variant\s+(\d+)\s+of\s+32/u.exec(bodyText);
  if (variantMatch !== null) {
    return Number(variantMatch[1]);
  }
  const snapshotMatch = /snapshot\s+(\d{2})/iu.exec(bodyText);
  if (snapshotMatch !== null) {
    return Number(snapshotMatch[1]);
  }
  const jsonMatch = /"variantIndex"\s*:\s*(\d+)/u.exec(bodyText);
  if (jsonMatch !== null) {
    return Number(jsonMatch[1]) + 1;
  }
  return null;
}

async function alignServerRouteToVariant(
  baseUrl,
  productId,
  routePath,
  targetVariant,
) {
  const probeUrl = `${baseUrl}/benchmark/${productId}${routePath}`;
  const first = await fetchWithRetry(probeUrl);
  if (!first.ok) {
    throw new Error(
      `Variant alignment probe ${probeUrl} returned HTTP ${first.status}`,
    );
  }
  const firstBody = await first.text();
  const current = parseVariantFromResponse(first.headers, firstBody);
  if (current === null) {
    return null;
  }
  const steps =
    (targetVariant - 1 - current + STATE_VARIANT_COUNT) % STATE_VARIANT_COUNT;
  for (let step = 0; step < steps; step += 1) {
    const advance = await fetchWithRetry(probeUrl);
    if (!advance.ok) {
      throw new Error(
        `Variant advance probe ${probeUrl} returned HTTP ${advance.status}`,
      );
    }
    await advance.arrayBuffer();
  }
  return { advanced: steps, fromVariant: current, targetVariant };
}

function installPageHelpers() {
  globalThis.__VISUAL_PARITY_QUERY_ALL__ = (selector, startRoot = document) => {
    const matches = [];
    const roots = [];
    if (startRoot instanceof Document || startRoot instanceof ShadowRoot) {
      roots.push(startRoot);
    } else if (startRoot instanceof Element) {
      if (startRoot.shadowRoot !== null) {
        roots.push(startRoot.shadowRoot);
      }
      roots.push(startRoot);
    }
    for (let index = 0; index < roots.length; index += 1) {
      const root = roots[index];
      matches.push(...root.querySelectorAll(selector));
      for (const element of root.querySelectorAll("*")) {
        if (element.shadowRoot !== null) {
          roots.push(element.shadowRoot);
        }
      }
    }
    return matches;
  };
  globalThis.__VISUAL_PARITY_QUERY__ = (selector, startRoot = document) =>
    globalThis.__VISUAL_PARITY_QUERY_ALL__(selector, startRoot)[0] ?? null;
  globalThis.__VISUAL_PARITY_IS_VISIBLE__ = (element) =>
    element instanceof HTMLElement
    && !element.hidden
    && getComputedStyle(element).display !== "none"
    && getComputedStyle(element).visibility !== "hidden";
  globalThis.__VISUAL_PARITY_NORMALIZE_TIMESTAMPS__ = (canonical) => {
    const pattern = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z/gu;
    let restore = globalThis.__VISUAL_PARITY_RESTORE__;
    if (!Array.isArray(restore)) {
      restore = [];
      globalThis.__VISUAL_PARITY_RESTORE__ = restore;
    }
    let normalized = 0;
    let observedTimestamp = null;
    const roots = [];
    if (document.body) roots.push(document.body);
    for (let i = 0; i < roots.length; i += 1) {
      const root = roots[i];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node !== null) {
        const original = node.nodeValue;
        if (original && pattern.test(original)) {
          pattern.lastIndex = 0;
          if (observedTimestamp === null) {
            const firstMatch = pattern.exec(original);
            pattern.lastIndex = 0;
            if (firstMatch !== null && firstMatch[0] !== canonical) {
              observedTimestamp = firstMatch[0];
            }
          }
          const replaced = original.replace(pattern, canonical);
          if (replaced !== original) {
            restore.push({ node, original });
            node.nodeValue = replaced;
            normalized += 1;
          }
        }
        node = walker.nextNode();
      }
      for (const el of root.querySelectorAll("*")) {
        if (el.shadowRoot !== null) {
          roots.push(el.shadowRoot);
        }
      }
    }
    return { normalized, observedTimestamp };
  };
}

async function gotoWithRetry(page, url, timeoutMs) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await page.goto(url, {
      timeout: timeoutMs,
      waitUntil: "load",
    });
    if (response !== null && response.status() === 429 && attempt < 4) {
      await sleep(Math.min(500 * 2 ** attempt, 4_000));
      continue;
    }
    if (response === null || !response.ok()) {
      throw new Error(
        `Navigation to ${url} failed with HTTP ${response?.status() ?? "no response"}`,
      );
    }
    return response;
  }
  throw new Error(`Navigation to ${url} repeatedly rate-limited (HTTP 429)`);
}

async function waitForRouteReady(page, routeKind, { requireHydration = true, timeoutMs = 15_000 } = {}) {
  if (requireHydration) {
    await page.evaluate(() => {
      if (typeof globalThis.__TODO_BENCH_FORCE_HYDRATION__ === "function") {
        globalThis.__VISUAL_PARITY_HYDRATION_ERROR__ = null;
        void Promise.resolve()
          .then(() => globalThis.__TODO_BENCH_FORCE_HYDRATION__())
          .catch((error) => {
            globalThis.__VISUAL_PARITY_HYDRATION_ERROR__ =
              error instanceof Error ? error.message : String(error);
          });
      }
    });
  }

  await page.waitForFunction(
    ({ kind, needHydration }) => {
      const qAll = globalThis.__VISUAL_PARITY_QUERY_ALL__;
      const q = globalThis.__VISUAL_PARITY_QUERY__;
      const isVis = globalThis.__VISUAL_PARITY_IS_VISIBLE__;
      if (typeof qAll !== "function") return false;
      if (globalThis.__VISUAL_PARITY_HYDRATION_ERROR__) {
        throw new Error(
          `Hydration trigger failed: ${globalThis.__VISUAL_PARITY_HYDRATION_ERROR__}`,
        );
      }
      if (globalThis.__TODO_BENCH_READY__?.status === "error") {
        throw new Error(
          `App readiness error: ${globalThis.__TODO_BENCH_READY__?.message ?? "unknown"}`,
        );
      }
      const astroIslands = document.querySelectorAll("astro-island");
      if (
        needHydration
        && astroIslands.length > 0
        && Array.from(astroIslands).some((el) => el.hasAttribute("ssr"))
      ) {
        return false;
      }
      if (kind === "work") {
        if (qAll(".todo-item[data-todo-id]").length !== 100) return false;
        if (qAll('.todo-filter[data-action="filter"]').length !== 3) return false;
        if (q('.workspace-intelligence[data-result-count="100"]') === null) return false;
        if (needHydration) {
          return globalThis.__TODO_BENCH_HYDRATED__?.status === "hydrated";
        }
        return true;
      }
      if (kind === "activity") {
        const routeEl = q('[data-route-page="activity"]');
        if (!isVis(routeEl)) return false;
        if (qAll(".activity-event[data-event-id]").length !== 48) return false;
        if (needHydration) {
          return (
            routeEl.hasAttribute("data-route-ready")
            || globalThis.__TODO_BENCH_HYDRATED__?.status === "hydrated"
          );
        }
        return true;
      }
      if (kind === "settings") {
        const routeEl = q('[data-route-page="settings"]');
        if (!isVis(routeEl)) return false;
        if (q('[data-action="settings-save"]') === null) return false;
        if (needHydration) {
          return (
            routeEl.hasAttribute("data-route-ready")
            || globalThis.__TODO_BENCH_HYDRATED__?.status === "hydrated"
          );
        }
        return true;
      }
      return true;
    },
    { kind: routeKind, needHydration: requireHydration },
    { timeout: timeoutMs },
  );
}

async function readRenderedVariant(page, routeKind) {
  return page.evaluate((kind) => {
    const qAll = globalThis.__VISUAL_PARITY_QUERY_ALL__;
    const q = globalThis.__VISUAL_PARITY_QUERY__;
    if (kind === "work") {
      const headerFooter = qAll(".todo-header, .todo-footer")
        .map((el) => el.textContent ?? "")
        .join(" ");
      const m1 = /Variant\s+(\d+)\s+of\s+32/u.exec(headerFooter);
      if (m1 !== null) return Number(m1[1]);
      const m2 = /Snapshot\s+(\d{2})/u.exec(headerFooter);
      if (m2 !== null) return Number(m2[1]);
      return null;
    }
    if (kind === "activity") {
      const first = q('.activity-event[data-event-id="activity-0001"]');
      const text = first?.textContent ?? "";
      const targetMatch = /Todo\s+(\d{4})/u.exec(text);
      if (targetMatch !== null) {
        return Number(targetMatch[1]);
      }
      const snapMatch = /snapshot\s+(\d{2})/iu.exec(text);
      if (snapMatch !== null) return Number(snapMatch[1]);
      return null;
    }
    return null;
  }, routeKind);
}

export function stitchTilesToRgba({ height, tiles, width }) {
  const stitched = new Uint8Array(width * height * 4);
  const rowBytes = width * 4;
  for (const tile of tiles) {
    const decoded = decodePng(tile.png);
    for (let row = 0; row < tile.rowCount; row += 1) {
      const srcStart = (tile.srcStartY + row) * rowBytes;
      const dstStart = (tile.dstY + row) * rowBytes;
      stitched.set(decoded.data.subarray(srcStart, srcStart + rowBytes), dstStart);
    }
  }
  return { data: stitched, height, width };
}

export function tilesMatchByteForByte(baseShot, actualShot) {
  if (
    !Array.isArray(baseShot?.tiles)
    || !Array.isArray(actualShot?.tiles)
    || baseShot.dimensions.width !== actualShot.dimensions.width
    || baseShot.dimensions.height !== actualShot.dimensions.height
    || baseShot.tiles.length !== actualShot.tiles.length
  ) {
    return false;
  }
  for (let i = 0; i < baseShot.tiles.length; i += 1) {
    const a = baseShot.tiles[i];
    const b = actualShot.tiles[i];
    if (
      a.srcStartY !== b.srcStartY
      || a.dstY !== b.dstY
      || a.rowCount !== b.rowCount
      || !a.png.equals(b.png)
    ) {
      return false;
    }
  }
  return true;
}

export function compareCapturedShots(baseShot, actualShot, { threshold = 0 } = {}) {
  if (tilesMatchByteForByte(baseShot, actualShot)) {
    const dimensions = { ...baseShot.dimensions };
    return {
      actualDimensions: dimensions,
      actualPng: null,
      baselineDimensions: { ...dimensions },
      boundingBox: null,
      diffPercent: 0,
      diffPixels: 0,
      diffPng: null,
      dimensionMismatch: false,
      exactByteMatch: true,
      height: dimensions.height,
      match: true,
      maxChannelDelta: 0,
      totalPixels: dimensions.width * dimensions.height,
      width: dimensions.width,
    };
  }

  if (
    baseShot.png !== null
    && actualShot.png !== null
    && baseShot.png.equals(actualShot.png)
  ) {
    const dimensions = { ...baseShot.dimensions };
    return {
      actualDimensions: dimensions,
      actualPng: null,
      baselineDimensions: { ...dimensions },
      boundingBox: null,
      diffPercent: 0,
      diffPixels: 0,
      diffPng: null,
      dimensionMismatch: false,
      exactByteMatch: true,
      height: dimensions.height,
      match: true,
      maxChannelDelta: 0,
      totalPixels: dimensions.width * dimensions.height,
      width: dimensions.width,
    };
  }

  const baseRgba = baseShot.rgba
    ?? (baseShot.rgba = Array.isArray(baseShot.tiles)
      ? stitchTilesToRgba({
          height: baseShot.dimensions.height,
          tiles: baseShot.tiles,
          width: baseShot.dimensions.width,
        })
      : decodePng(baseShot.png));

  const actualRgba = Array.isArray(actualShot.tiles)
    ? stitchTilesToRgba({
        height: actualShot.dimensions.height,
        tiles: actualShot.tiles,
        width: actualShot.dimensions.width,
      })
    : decodePng(actualShot.png);

  const diff = compareRgbaImages(baseRgba, actualRgba, {
    compressionLevel: 1,
    generateDiff: true,
    threshold,
  });

  const actualPng = !diff.match
    ? (actualShot.png ?? encodePng(actualRgba, { compressionLevel: 1 }))
    : null;

  return {
    ...diff,
    actualPng,
  };
}

async function captureStitchedTiles(
  page,
  { normalizeTimestamps, stickyClearance, totalHeight, viewportHeight, viewportWidth },
) {
  const tiles = [];

  await page.evaluate(async ({ canonical, doNormalize }) => {
    window.scrollTo(0, 0);
    await new Promise((resolveFrame) => requestAnimationFrame(resolveFrame));
    if (doNormalize && typeof globalThis.__VISUAL_PARITY_NORMALIZE_TIMESTAMPS__ === "function") {
      globalThis.__VISUAL_PARITY_NORMALIZE_TIMESTAMPS__(canonical);
    }
  }, { canonical: CANONICAL_TIMESTAMP, doNormalize: normalizeTimestamps });
  const firstPng = await page.screenshot({
    animations: "disabled",
    caret: "hide",
    fullPage: false,
    type: "png",
  });
  const firstRows = Math.min(viewportHeight, totalHeight);
  tiles.push({ dstY: 0, png: firstPng, rowCount: firstRows, srcStartY: 0 });

  let nextY = firstRows;
  const maxScroll = Math.max(0, totalHeight - viewportHeight);
  const cropTop = Math.min(stickyClearance, Math.floor(viewportHeight / 2));

  while (nextY < totalHeight) {
    const desiredScrollY = Math.min(Math.max(0, nextY - cropTop), maxScroll);
    const actualScrollY = await page.evaluate(
      async ({ canonical, doNormalize, targetY }) => {
        window.scrollTo(0, targetY);
        await new Promise((resolveFrame) => requestAnimationFrame(resolveFrame));
        if (doNormalize && typeof globalThis.__VISUAL_PARITY_NORMALIZE_TIMESTAMPS__ === "function") {
          const { normalized } = globalThis.__VISUAL_PARITY_NORMALIZE_TIMESTAMPS__(canonical);
          if (normalized > 0) {
            await new Promise((resolveFrame) => requestAnimationFrame(resolveFrame));
          }
        }
        return Math.round(window.scrollY);
      },
      { canonical: CANONICAL_TIMESTAMP, doNormalize: normalizeTimestamps, targetY: desiredScrollY },
    );
    const png = await page.screenshot({
      animations: "disabled",
      caret: "hide",
      fullPage: false,
      type: "png",
    });
    const srcStartY = Math.max(0, nextY - actualScrollY);
    const rowCount = Math.min(viewportHeight - srcStartY, totalHeight - nextY);
    if (rowCount <= 0) {
      break;
    }
    tiles.push({ dstY: nextY, png, rowCount, srcStartY });
    nextY += rowCount;
  }

  await page.evaluate(() => window.scrollTo(0, 0));
  return {
    dimensions: { height: totalHeight, width: viewportWidth },
    png: null,
    rgba: null,
    tiles,
  };
}

async function captureCleanScreenshot(
  page,
  { forcePreScroll = true, fullPage, normalizeTimestamps },
) {
  await page.evaluate(async () => {
    if (document.fonts && typeof document.fonts.ready?.then === "function") {
      await document.fonts.ready;
    }
    let active = document.activeElement;
    while (active && active.shadowRoot && active.shadowRoot.activeElement) {
      active = active.shadowRoot.activeElement;
    }
    if (active instanceof HTMLElement && typeof active.blur === "function") {
      active.blur();
    }
    window.scrollTo(0, 0);
    for (const scroller of globalThis.__VISUAL_PARITY_QUERY_ALL__(".workspace-table-wrap")) {
      scroller.scrollTop = 0;
      scroller.scrollLeft = 0;
    }
  });

  // When a page uses CSS `content-visibility: auto` (e.g. WebUI's w-render="lazy")
  // or viewport-deferred hydration (Vue/Nuxt `hydrateOnVisible`), scroll through
  // the document before timestamp normalization so offscreen rows hydrate and
  // settle to their real heights before stitched tile capture.
  const layoutMeta = fullPage
    ? await page.evaluate(async (mustScroll) => {
        const all = globalThis.__VISUAL_PARITY_QUERY_ALL__("*");
        let hasUnmeasuredLazy = false;
        let stickyBottom = 0;
        for (const el of all) {
          const style = getComputedStyle(el);
          if (style.contentVisibility === "auto") {
            if (!mustScroll && el.getBoundingClientRect().height >= 287) {
              hasUnmeasuredLazy = true;
            }
          }
          if (style.position === "sticky") {
            const rect = el.getBoundingClientRect();
            if (rect.top <= 4 && rect.height > 0 && rect.width >= window.innerWidth * 0.5) {
              stickyBottom = Math.max(stickyBottom, Math.ceil(rect.bottom));
            }
          }
        }
        if (
          (mustScroll || hasUnmeasuredLazy)
          && document.documentElement.scrollWidth <= window.innerWidth
          && document.documentElement.scrollHeight > window.innerHeight
        ) {
          const step = Math.max(200, window.innerHeight - 160);
          const oneFrame = () =>
            new Promise((r) => requestAnimationFrame(r));
          for (let y = 0; y <= document.documentElement.scrollHeight; y += step) {
            window.scrollTo(0, y);
            await oneFrame();
          }
          window.scrollTo(0, document.documentElement.scrollHeight);
          await oneFrame();
          window.scrollTo(0, 0);
          await oneFrame();
        }
        return {
          scrollHeight: document.documentElement.scrollHeight,
          scrollWidth: document.documentElement.scrollWidth,
          stickyClearance: stickyBottom > 0 ? stickyBottom + 88 : 0,
          viewportHeight: window.innerHeight,
          viewportWidth: window.innerWidth,
        };
      }, forcePreScroll)
    : null;

  let normalizedCount = 0;
  let observedTimestamp = null;
  if (normalizeTimestamps) {
    const normResult = await page.evaluate((canonical) => {
      globalThis.__VISUAL_PARITY_RESTORE__ = [];
      return globalThis.__VISUAL_PARITY_NORMALIZE_TIMESTAMPS__(canonical);
    }, CANONICAL_TIMESTAMP);
    normalizedCount = normResult.normalized;
    observedTimestamp = normResult.observedTimestamp;
  }

  try {
    await page.evaluate(
      () =>
        new Promise((resolveFrame) => {
          requestAnimationFrame(() => requestAnimationFrame(resolveFrame));
        }),
    );
    const useStitched =
      fullPage
      && layoutMeta !== null
      && layoutMeta.scrollWidth <= layoutMeta.viewportWidth
      && layoutMeta.scrollHeight > layoutMeta.viewportHeight;
    if (useStitched) {
      const stitched = await captureStitchedTiles(page, {
        normalizeTimestamps,
        stickyClearance: layoutMeta.stickyClearance,
        totalHeight: layoutMeta.scrollHeight,
        viewportHeight: layoutMeta.viewportHeight,
        viewportWidth: layoutMeta.viewportWidth,
      });
      return { ...stitched, normalizedTimestamps: normalizedCount, observedTimestamp };
    }
    const png = await page.screenshot({
      animations: "disabled",
      caret: "hide",
      fullPage,
      type: "png",
    });
    return {
      dimensions: readPngDimensions(png),
      normalizedTimestamps: normalizedCount,
      observedTimestamp,
      png,
      rgba: null,
      tiles: null,
    };
  } finally {
    if (normalizeTimestamps) {
      await page.evaluate(() => {
        const restore = globalThis.__VISUAL_PARITY_RESTORE__;
        if (Array.isArray(restore)) {
          for (const entry of restore) {
            entry.node.nodeValue = entry.original;
          }
        }
        globalThis.__VISUAL_PARITY_RESTORE__ = null;
      });
    }
  }
}

async function runPageStep(page, stepFn, args, timeoutMs) {
  return page.evaluate(
    async ({ arg, fnSource, waitTimeoutMs }) => {
      const qAll = globalThis.__VISUAL_PARITY_QUERY_ALL__;
      const q = globalThis.__VISUAL_PARITY_QUERY__;
      const isVis = globalThis.__VISUAL_PARITY_IS_VISIBLE__;
      const assert = (condition, message) => {
        if (!condition) {
          throw new Error(`Visual parity step failed: ${message}`);
        }
      };
      const nextFrame = () =>
        new Promise((resolveFrame) => requestAnimationFrame(resolveFrame));
      const waitFor = async (predicate, description) => {
        const deadline = performance.now() + waitTimeoutMs;
        while (performance.now() < deadline) {
          for (let turn = 0; turn < 8; turn += 1) {
            if (predicate()) {
              await nextFrame();
              return;
            }
            await Promise.resolve();
          }
          await nextFrame();
        }
        throw new Error(`Timed out waiting for ${description}`);
      };
      const setControlValue = (control, value, eventType) => {
        const prototype = control instanceof HTMLInputElement
          ? HTMLInputElement.prototype
          : HTMLSelectElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
        assert(typeof setter === "function", `${eventType} control has no value setter`);
        setter.call(control, value);
        control.dispatchEvent(new Event(eventType, { bubbles: true, composed: true }));
      };
      const checkboxFor = (todoId) =>
        qAll('.todo-checkbox[data-action="toggle-completion"]').find(
          (candidate) => candidate.dataset.todoId === todoId,
        ) ?? null;
      const allItems = () => qAll(".todo-item[data-todo-id]");
      const visibleItems = () => allItems().filter(isVis);
      const workspace = () => q(".workspace-intelligence");
      const workspaceHas = (attribute, value) =>
        workspace()?.getAttribute(attribute) === String(value);

      const runner = new Function("ctx", "arg", `return (${fnSource})(ctx, arg);`);
      return runner(
        {
          allItems,
          assert,
          checkboxFor,
          isVis,
          q,
          qAll,
          setControlValue,
          visibleItems,
          waitFor,
          workspace,
          workspaceHas,
        },
        arg,
      );
    },
    { arg: args ?? null, fnSource: stepFn.toString(), waitTimeoutMs: timeoutMs },
  );
}

async function openAlignedWorkRoute(
  page,
  { baseUrl, productId, targetVariant, timeoutMs, useLaunchEntry },
) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await alignServerRouteToVariant(baseUrl, productId, "/dynamic", targetVariant);
    const url = useLaunchEntry && attempt === 0
      ? `${baseUrl}/app/${productId}/dynamic`
      : `${baseUrl}/dynamic`;
    await gotoWithRetry(page, url, Math.max(timeoutMs, 30_000));
    await waitForRouteReady(page, "work", { requireHydration: true, timeoutMs });
    const actualVariant = await readRenderedVariant(page, "work");
    if (actualVariant === null || actualVariant === targetVariant) {
      return actualVariant;
    }
  }
  return readRenderedVariant(page, "work");
}

async function openAlignedDirectActivity(
  page,
  { baseUrl, productId, targetVariant, timeoutMs },
) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await alignServerRouteToVariant(baseUrl, productId, "/activity", targetVariant);
    await gotoWithRetry(page, `${baseUrl}/activity`, Math.max(timeoutMs, 30_000));
    await waitForRouteReady(page, "activity", { requireHydration: true, timeoutMs });
    const actualVariant = await readRenderedVariant(page, "activity");
    if (actualVariant === null || actualVariant === targetVariant) {
      return actualVariant;
    }
  }
  return readRenderedVariant(page, "activity");
}

export async function captureProductStates({
  baseUrl,
  browser,
  fullPage,
  normalizeTimestamps,
  product,
  stateIds,
  targetVariant,
  timeoutMs,
  viewport,
}) {
  const wanted = new Set(stateIds);
  const captures = new Map();
  const diagnostics = [];
  const startedAt = performance.now();

  const needsInteractiveJourney = [...wanted].some(
    (id) => !id.startsWith("22-") && !id.startsWith("23-") && !id.startsWith("24-"),
  );
  const needsDirectActivity = wanted.has("22-direct-activity");
  const needsDirectSettings = wanted.has("23-direct-settings");
  const needsDirectCached = wanted.has("24-direct-cached");

  const context = await browser.newContext({
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    serviceWorkers: "block",
    viewport,
  });
  await context.addInitScript(installPageHelpers);
  const page = await context.newPage();
  page.on("pageerror", (error) => {
    diagnostics.push(`pageerror: ${error.message}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      diagnostics.push(`console.error: ${message.text()}`);
    }
  });

  const PRE_SCROLL_STATES = new Set([
    "01-work-initial",
    "10-todos-filter-pending",
    "11-todos-filter-completed",
    "12-todos-filter-all",
    "14-todos-clear-completed",
    "21-work-return",
    "24-direct-cached",
  ]);
  const NON_LAZY_STATES = new Set([
    "15-activity-initial",
    "16-activity-filter-deployment",
    "17-activity-expand-detail",
    "18-activity-mark-read",
    "19-settings-initial",
    "20-settings-configured",
    "22-direct-activity",
    "23-direct-settings",
  ]);
  let workRouteScrolled = false;

  const maybeCapture = async (stateId, variant = null) => {
    if (!wanted.has(stateId)) {
      return;
    }
    const isNonLazy = NON_LAZY_STATES.has(stateId);
    const forcePreScroll = !isNonLazy
      && (!workRouteScrolled || PRE_SCROLL_STATES.has(stateId));
    const shot = await captureCleanScreenshot(page, {
      forcePreScroll,
      fullPage,
      normalizeTimestamps,
    });
    if (!isNonLazy) {
      workRouteScrolled = true;
    }
    captures.set(stateId, {
      dimensions: shot.dimensions,
      normalizedTimestamps: shot.normalizedTimestamps,
      observedTimestamp: shot.observedTimestamp ?? null,
      png: shot.png,
      rgba: shot.rgba,
      tiles: shot.tiles,
      variant,
    });
  };

  let pinned = false;
  try {
    if (needsInteractiveJourney) {
      const workVariant = await openAlignedWorkRoute(page, {
        baseUrl,
        productId: product.id,
        targetVariant,
        timeoutMs,
        useLaunchEntry: true,
      });
      pinned = true;
      await maybeCapture("01-work-initial", workVariant);

      const needAfter01 = (ids) => ids.some((id) => wanted.has(id));
      const allLater = VISUAL_PARITY_STATES.map((s) => s.id);
      const hasAnyFrom = (fromId) => {
        const idx = allLater.indexOf(fromId);
        return allLater
          .slice(idx, allLater.indexOf("22-direct-activity"))
          .some((id) => wanted.has(id));
      };

      let workspaceFacets = null;
      const needWorkspaceBlock = needAfter01([
        "02-work-search",
        "03-work-facets-sort",
        "04-work-select-export-save",
        "05-work-archive",
        "06-work-board",
        "07-work-insights",
        "08-work-schedule",
        "09-work-reset-table",
      ]);

      if (needWorkspaceBlock) {
        workspaceFacets = await runPageStep(
          page,
          async (ctx) => {
            const input = ctx.q('[data-action="workspace-search"]');
            ctx.assert(input instanceof HTMLInputElement, "workspace search missing");
            ctx.setControlValue(input, "Todo 0050", "input");
            await ctx.waitFor(
              () =>
                ctx.workspaceHas("data-result-count", 1)
                && ctx.q('[data-action="workspace-row-select"][data-todo-id="todo-0050"]') instanceof HTMLInputElement,
              "workspace search",
            );
            const row = ctx.q('[data-workspace-row="todo-0050"]');
            ctx.assert(row instanceof HTMLElement, "workspace sentinel row missing");
            return {
              assignment: row.dataset.assignment,
              priority: row.dataset.priority,
              status: row.dataset.status,
            };
          },
          null,
          timeoutMs,
        );
        await maybeCapture("02-work-search", workVariant);

        if (
          needAfter01([
            "03-work-facets-sort",
            "04-work-select-export-save",
            "05-work-archive",
          ])
        ) {
          await runPageStep(
            page,
            async (ctx, facets) => {
              for (const [facet, value] of [
                ["status", facets.status],
                ["priority", facets.priority],
                ["assignment", facets.assignment],
                ["sort", "title"],
              ]) {
                const select = ctx.q(`[data-action="workspace-filter"][data-facet="${facet}"]`);
                ctx.assert(select instanceof HTMLSelectElement, `workspace ${facet} select missing`);
                ctx.setControlValue(select, value, "change");
                await ctx.waitFor(
                  () =>
                    ctx.q(`[data-action="workspace-filter"][data-facet="${facet}"]`)?.value === value
                    && ctx.workspaceHas("data-result-count", 1),
                  `workspace ${facet} filter`,
                );
              }
            },
            workspaceFacets,
            timeoutMs,
          );
          await maybeCapture("03-work-facets-sort", workVariant);
        }

        if (needAfter01(["04-work-select-export-save", "05-work-archive"])) {
          await runPageStep(
            page,
            async (ctx) => {
              const rowCheckbox = ctx.q('[data-action="workspace-row-select"][data-todo-id="todo-0050"]');
              ctx.assert(rowCheckbox instanceof HTMLInputElement, "workspace row checkbox missing");
              rowCheckbox.click();
              await ctx.waitFor(
                () =>
                  ctx.workspaceHas("data-selected-count", 1)
                  && ctx.q('[data-action="workspace-row-select"][data-todo-id="todo-0050"]')?.checked === true,
                "workspace row selection",
              );

              const exportBtn = ctx.q('[data-action="workspace-export"]');
              ctx.assert(exportBtn instanceof HTMLButtonElement, "workspace export button missing");
              exportBtn.click();
              await ctx.waitFor(
                () => ctx.workspaceHas("data-export-rows", 1),
                "workspace export",
              );

              const saveBtn = ctx.q('[data-action="workspace-save-view"]');
              ctx.assert(saveBtn instanceof HTMLButtonElement, "workspace save-view button missing");
              saveBtn.click();
              await ctx.waitFor(
                () => ctx.workspaceHas("data-saved-view-count", 1),
                "workspace save view",
              );
            },
            null,
            timeoutMs,
          );
          await maybeCapture("04-work-select-export-save", workVariant);
        }

        if (wanted.has("05-work-archive")) {
          await runPageStep(
            page,
            async (ctx) => {
              const archiveBtn = ctx.q('[data-action="workspace-archive"]');
              ctx.assert(archiveBtn instanceof HTMLButtonElement, "workspace archive button missing");
              archiveBtn.click();
              await ctx.waitFor(
                () =>
                  ctx.workspaceHas("data-archived-count", 1)
                  && ctx.workspaceHas("data-result-count", 0)
                  && ctx.workspaceHas("data-selected-count", 0),
                "workspace archive",
              );
            },
            null,
            timeoutMs,
          );
          await maybeCapture("05-work-archive", workVariant);
        }

        // Always reset workspace after search/facets/archive so subsequent views or todo states start clean
        await runPageStep(
          page,
          async (ctx) => {
            const resetBtn = ctx.q('[data-action="workspace-reset"]');
            ctx.assert(resetBtn instanceof HTMLButtonElement, "workspace reset button missing");
            resetBtn.click();
            await ctx.waitFor(
              () =>
                ctx.workspaceHas("data-archived-count", 0)
                && ctx.workspaceHas("data-result-count", 100)
                && ctx.workspaceHas("data-workspace-view", "table"),
              "workspace reset",
            );
          },
          null,
          timeoutMs,
        );

        if (wanted.has("06-work-board")) {
          await runPageStep(
            page,
            async (ctx) => {
              const boardBtn = ctx.q('[data-action="workspace-view"][data-view="board"]');
              ctx.assert(boardBtn instanceof HTMLButtonElement, "workspace board button missing");
              boardBtn.click();
              await ctx.waitFor(
                () =>
                  ctx.workspaceHas("data-workspace-view", "board")
                  && ctx.q('[data-workspace-panel="board"]') instanceof HTMLElement,
                "workspace board tab",
              );
            },
            null,
            timeoutMs,
          );
          await maybeCapture("06-work-board", workVariant);
        }

        if (needAfter01(["07-work-insights", "08-work-schedule"])) {
          await runPageStep(
            page,
            async (ctx) => {
              const insightsBtn = ctx.q('[data-action="workspace-view"][data-view="insights"]');
              ctx.assert(insightsBtn instanceof HTMLButtonElement, "workspace insights button missing");
              insightsBtn.click();
              await ctx.waitFor(
                () =>
                  ctx.workspaceHas("data-workspace-view", "insights")
                  && ctx.q('[data-workspace-panel="insights"]') instanceof HTMLElement,
                "workspace insights tab",
              );
            },
            null,
            timeoutMs,
          );
          await maybeCapture("07-work-insights", workVariant);
        }

        if (wanted.has("08-work-schedule")) {
          await runPageStep(
            page,
            async (ctx) => {
              const details = ctx.q(".workspace-intelligence__automation details");
              if (details instanceof HTMLDetailsElement && !details.open) {
                const summary = ctx.q("summary", details);
                if (summary instanceof HTMLElement) {
                  summary.click();
                } else {
                  details.open = true;
                }
                await ctx.waitFor(() => details.open === true, "automation details open");
              }
              const schedule = ctx.q('[data-action="workspace-schedule"]');
              ctx.assert(schedule instanceof HTMLSelectElement, "workspace schedule select missing");
              ctx.setControlValue(schedule, "weekly", "change");
              await ctx.waitFor(
                () => ctx.workspaceHas("data-workspace-schedule", "weekly"),
                "workspace schedule weekly",
              );
            },
            null,
            timeoutMs,
          );
          await maybeCapture("08-work-schedule", workVariant);
        }

        if (
          wanted.has("09-work-reset-table")
          || hasAnyFrom("10-todos-filter-pending")
        ) {
          await runPageStep(
            page,
            async (ctx) => {
              const details = ctx.q(".workspace-intelligence__automation details");
              if (details instanceof HTMLDetailsElement && details.open) {
                const summary = ctx.q("summary", details);
                if (summary instanceof HTMLElement) {
                  summary.click();
                } else {
                  details.open = false;
                }
                await ctx.waitFor(() => details.open === false, "automation details close");
              }
              const resetBtn = ctx.q('[data-action="workspace-reset"]');
              ctx.assert(resetBtn instanceof HTMLButtonElement, "workspace final reset button missing");
              resetBtn.click();
              await ctx.waitFor(
                () =>
                  ctx.workspaceHas("data-result-count", 100)
                  && ctx.workspaceHas("data-workspace-schedule", "weekdays")
                  && ctx.workspaceHas("data-workspace-view", "table"),
                "workspace final reset",
              );
            },
            null,
            timeoutMs,
          );
          await maybeCapture("09-work-reset-table", workVariant);
        }
      }

      if (wanted.has("10-todos-filter-pending")) {
        await runPageStep(
          page,
          async (ctx) => {
            const btn = ctx.q('.todo-filter[data-action="filter"][data-filter="pending"]');
            ctx.assert(btn instanceof HTMLElement, "pending filter button missing");
            btn.click();
            await ctx.waitFor(
              () =>
                ctx.q('.todo-filter[data-action="filter"][data-filter="pending"]')?.getAttribute("aria-pressed") === "true"
                && ctx.visibleItems().length > 0
                && ctx.visibleItems().every((item) => ctx.checkboxFor(item.dataset.todoId)?.checked === false),
              "pending todo filter",
            );
          },
          null,
          timeoutMs,
        );
        await maybeCapture("10-todos-filter-pending", workVariant);
      }

      if (wanted.has("11-todos-filter-completed")) {
        await runPageStep(
          page,
          async (ctx) => {
            const btn = ctx.q('.todo-filter[data-action="filter"][data-filter="completed"]');
            ctx.assert(btn instanceof HTMLElement, "completed filter button missing");
            btn.click();
            await ctx.waitFor(
              () =>
                ctx.q('.todo-filter[data-action="filter"][data-filter="completed"]')?.getAttribute("aria-pressed") === "true"
                && ctx.visibleItems().length > 0
                && ctx.visibleItems().every((item) => ctx.checkboxFor(item.dataset.todoId)?.checked === true),
              "completed todo filter",
            );
          },
          null,
          timeoutMs,
        );
        await maybeCapture("11-todos-filter-completed", workVariant);
      }

      if (
        wanted.has("12-todos-filter-all")
        || wanted.has("13-todos-select-and-toggle")
        || wanted.has("14-todos-clear-completed")
      ) {
        const needSwitchToAll =
          wanted.has("10-todos-filter-pending")
          || wanted.has("11-todos-filter-completed")
          || wanted.has("12-todos-filter-all");
        if (needSwitchToAll) {
          await runPageStep(
            page,
            async (ctx) => {
              const btn = ctx.q('.todo-filter[data-action="filter"][data-filter="all"]');
              ctx.assert(btn instanceof HTMLElement, "all filter button missing");
              btn.click();
              await ctx.waitFor(
                () =>
                  ctx.q('.todo-filter[data-action="filter"][data-filter="all"]')?.getAttribute("aria-pressed") === "true"
                  && ctx.visibleItems().length === 100,
                "all todo filter",
              );
            },
            null,
            timeoutMs,
          );
          await maybeCapture("12-todos-filter-all", workVariant);
        }
      }

      if (needAfter01(["13-todos-select-and-toggle", "14-todos-clear-completed"])) {
        await runPageStep(
          page,
          async (ctx) => {
            const selectBtn = ctx.q('[data-action="select"][data-todo-id="todo-0050"]');
            ctx.assert(selectBtn instanceof HTMLElement, "todo-0050 select button missing");
            selectBtn.click();
            await ctx.waitFor(() => {
              const selected = ctx.allItems().filter(
                (item) => item.getAttribute("aria-selected") === "true",
              );
              return (
                selected.length === 1
                && selected[0].dataset.todoId === "todo-0050"
                && ctx.q(".todo-toolbar__selection")?.textContent?.includes("todo-0050") === true
              );
            }, "todo-0050 selection");

            const cb = ctx.checkboxFor("todo-0050");
            ctx.assert(cb instanceof HTMLInputElement, "todo-0050 checkbox missing");
            const before = cb.checked;
            cb.click();
            await ctx.waitFor(() => {
              const current = ctx.q('.todo-item[data-todo-id="todo-0050"]');
              const currentCb = ctx.checkboxFor("todo-0050");
              const branch = before ? "pending" : "completed";
              return (
                currentCb?.checked === !before
                && current !== null
                && ctx.q(`.todo-badge[data-branch~="${branch}"]`, current) !== null
              );
            }, "todo-0050 completion toggle");
          },
          null,
          timeoutMs,
        );
        await maybeCapture("13-todos-select-and-toggle", workVariant);
      }

      if (wanted.has("14-todos-clear-completed")) {
        await runPageStep(
          page,
          async (ctx) => {
            const completedCount = ctx.allItems().filter(
              (item) => ctx.checkboxFor(item.dataset.todoId)?.checked === true,
            ).length;
            const expectedRemaining = 100 - completedCount;
            const clearBtn = ctx.q('.todo-button[data-action="clear-completed"]');
            ctx.assert(clearBtn instanceof HTMLButtonElement, "clear-completed button missing");
            clearBtn.click();
            await ctx.waitFor(
              () =>
                ctx.allItems().length === expectedRemaining
                && ctx.workspaceHas("data-result-count", expectedRemaining)
                && ctx.q('.todo-button[data-action="clear-completed"]')?.disabled === true
                && ctx.q('.todo-badge[data-branch~="completed"]') === null,
              "clear completed",
            );
          },
          null,
          timeoutMs,
        );
        await maybeCapture("14-todos-clear-completed", workVariant);
      }

      const needActivityJourney = needAfter01([
        "15-activity-initial",
        "16-activity-filter-deployment",
        "17-activity-expand-detail",
        "18-activity-mark-read",
      ]);
      if (needActivityJourney) {
        await alignServerRouteToVariant(baseUrl, product.id, "/activity", targetVariant);
        await runPageStep(
          page,
          async (ctx) => {
            const link = ctx.q('[data-route-link="activity"]');
            ctx.assert(link instanceof HTMLAnchorElement, "activity route link missing");
            link.click();
            await ctx.waitFor(() => {
              const routeEl = ctx.q('[data-route-page="activity"]');
              return (
                ctx.isVis(routeEl)
                && routeEl.hasAttribute("data-route-ready")
                && ctx.qAll(".activity-event[data-event-id]").filter(ctx.isVis).length === 48
              );
            }, "activity route navigation");
          },
          null,
          timeoutMs,
        );
        let activityVariant = await readRenderedVariant(page, "activity");
        if (activityVariant !== null && activityVariant !== targetVariant) {
          const extra =
            (activityVariant - targetVariant + STATE_VARIANT_COUNT)
            % STATE_VARIANT_COUNT;
          const adjustedTarget =
            ((targetVariant - 1 - extra + STATE_VARIANT_COUNT)
              % STATE_VARIANT_COUNT) + 1;
          await runPageStep(
            page,
            async (ctx) => {
              const link = ctx.q('[data-route-link="settings"]');
              ctx.assert(link instanceof HTMLAnchorElement, "settings link missing");
              link.click();
              await ctx.waitFor(() => {
                const routeEl = ctx.q('[data-route-page="settings"]');
                return ctx.isVis(routeEl) && routeEl.hasAttribute("data-route-ready");
              }, "settings detour for activity variant alignment");
            },
            null,
            timeoutMs,
          );
          await alignServerRouteToVariant(baseUrl, product.id, "/activity", adjustedTarget);
          await runPageStep(
            page,
            async (ctx) => {
              const link = ctx.q('[data-route-link="activity"]');
              ctx.assert(link instanceof HTMLAnchorElement, "activity route link missing");
              link.click();
              await ctx.waitFor(() => {
                const routeEl = ctx.q('[data-route-page="activity"]');
                return (
                  ctx.isVis(routeEl)
                  && routeEl.hasAttribute("data-route-ready")
                  && ctx.qAll(".activity-event[data-event-id]").filter(ctx.isVis).length === 48
                );
              }, "activity route re-alignment");
            },
            null,
            timeoutMs,
          );
          activityVariant = await readRenderedVariant(page, "activity");
        }
        await maybeCapture("15-activity-initial", activityVariant);

        if (
          needAfter01([
            "16-activity-filter-deployment",
            "17-activity-expand-detail",
            "18-activity-mark-read",
          ])
        ) {
          await runPageStep(
            page,
            async (ctx) => {
              const btn = ctx.q('[data-action="activity-filter"][data-filter="deployment"]');
              ctx.assert(btn instanceof HTMLButtonElement, "deployment filter button missing");
              btn.click();
              await ctx.waitFor(() => {
                const visible = ctx.qAll(".activity-event[data-event-id]").filter(ctx.isVis);
                return (
                  ctx.q('[data-action="activity-filter"][data-filter="deployment"]')?.getAttribute("aria-pressed") === "true"
                  && visible.length === 16
                );
              }, "deployment activity filter");
            },
            null,
            timeoutMs,
          );
          await maybeCapture("16-activity-filter-deployment", activityVariant);
        }

        if (needAfter01(["17-activity-expand-detail", "18-activity-mark-read"])) {
          await runPageStep(
            page,
            async (ctx) => {
              const toggle = ctx.q('[data-action="activity-expand"][data-event-id="activity-0026"]');
              ctx.assert(toggle instanceof HTMLButtonElement, "activity-0026 expand button missing");
              toggle.click();
              await ctx.waitFor(() => {
                const eventEl = ctx.q('.activity-event[data-event-id="activity-0026"]');
                return (
                  ctx.q('[data-action="activity-expand"][data-event-id="activity-0026"]')?.getAttribute("aria-expanded") === "true"
                  && eventEl !== null
                  && ctx.q(".activity-event__detail", eventEl) !== null
                );
              }, "activity-0026 detail expansion");
            },
            null,
            timeoutMs,
          );
          await maybeCapture("17-activity-expand-detail", activityVariant);
        }

        if (wanted.has("18-activity-mark-read")) {
          await runPageStep(
            page,
            async (ctx) => {
              const markRead = ctx.q('[data-action="activity-mark-read"]');
              ctx.assert(markRead instanceof HTMLButtonElement, "mark-all-read button missing");
              markRead.click();
              await ctx.waitFor(
                () =>
                  ctx.q('[data-action="activity-mark-read"]')?.disabled === true
                  && ctx.qAll(".activity-event[data-unread]").length === 0,
                "activity mark all read",
              );
            },
            null,
            timeoutMs,
          );
          await maybeCapture("18-activity-mark-read", activityVariant);
        }
      }

      const needSettingsJourney = needAfter01([
        "19-settings-initial",
        "20-settings-configured",
      ]);
      if (needSettingsJourney) {
        await runPageStep(
          page,
          async (ctx) => {
            const link = ctx.q('[data-route-link="settings"]');
            ctx.assert(link instanceof HTMLAnchorElement, "settings route link missing");
            link.click();
            await ctx.waitFor(() => {
              const routeEl = ctx.q('[data-route-page="settings"]');
              return ctx.isVis(routeEl) && routeEl.hasAttribute("data-route-ready");
            }, "settings route navigation");
          },
          null,
          timeoutMs,
        );
        await maybeCapture("19-settings-initial", targetVariant);

        if (wanted.has("20-settings-configured")) {
          await runPageStep(
            page,
            async (ctx) => {
              const digest = ctx.q('[data-action="setting-toggle"][data-setting-id="daily-digest"]');
              ctx.assert(digest instanceof HTMLInputElement, "daily-digest toggle missing");
              const before = digest.checked;
              digest.click();
              await ctx.waitFor(
                () =>
                  ctx.q('[data-action="setting-toggle"][data-setting-id="daily-digest"]')?.checked === !before,
                "daily-digest toggle",
              );

              const compact = ctx.q('[data-action="setting-density"][data-density="compact"]');
              ctx.assert(compact instanceof HTMLButtonElement, "compact density button missing");
              compact.click();
              await ctx.waitFor(
                () =>
                  ctx.q('[data-action="setting-density"][data-density="compact"]')?.getAttribute("aria-pressed") === "true"
                  && ctx.q('[data-route-page="settings"]')?.getAttribute("data-density") === "compact",
                "compact density selection",
              );

              const saveBtn = ctx.q('[data-action="settings-save"]');
              ctx.assert(saveBtn instanceof HTMLButtonElement, "settings save button missing");
              saveBtn.click();
              await ctx.waitFor(
                () =>
                  ctx.q('[data-action="settings-save"]')?.disabled === true
                  && ctx.q(".settings-status")?.textContent?.trim() === "Preferences saved",
                "settings save",
              );
            },
            null,
            timeoutMs,
          );
          await maybeCapture("20-settings-configured", targetVariant);
        }
      }

      if (wanted.has("21-work-return")) {
        // Ensure we are on another route before clicking Work return if caller filtered only 21-work-return
        if (!needActivityJourney && !needSettingsJourney) {
          await runPageStep(
            page,
            async (ctx) => {
              const link = ctx.q('[data-route-link="settings"]');
              ctx.assert(link instanceof HTMLAnchorElement, "settings route link missing");
              link.click();
              await ctx.waitFor(() => {
                const routeEl = ctx.q('[data-route-page="settings"]');
                return ctx.isVis(routeEl) && routeEl.hasAttribute("data-route-ready");
              }, "settings route before work return");
            },
            null,
            timeoutMs,
          );
        }
        await alignServerRouteToVariant(baseUrl, product.id, "/dynamic", targetVariant);
        await runPageStep(
          page,
          async (ctx) => {
            const link = ctx.q('[data-route-link="work"]');
            ctx.assert(link instanceof HTMLAnchorElement, "work route link missing");
            link.click();
            await ctx.waitFor(() => {
              const routeEl = ctx.q('[data-route-page="work"]');
              return ctx.isVis(routeEl) && ctx.allItems().length === 100;
            }, "work route return");
          },
          null,
          timeoutMs,
        );
        let returnVariant = await readRenderedVariant(page, "work");
        if (returnVariant !== null && returnVariant !== targetVariant) {
          const extra =
            (returnVariant - targetVariant + STATE_VARIANT_COUNT)
            % STATE_VARIANT_COUNT;
          const adjustedTarget =
            ((targetVariant - 1 - extra + STATE_VARIANT_COUNT)
              % STATE_VARIANT_COUNT) + 1;
          await runPageStep(
            page,
            async (ctx) => {
              const link = ctx.q('[data-route-link="settings"]');
              ctx.assert(link instanceof HTMLAnchorElement, "settings link missing");
              link.click();
              await ctx.waitFor(() => {
                const routeEl = ctx.q('[data-route-page="settings"]');
                return ctx.isVis(routeEl) && routeEl.hasAttribute("data-route-ready");
              }, "settings detour for work return alignment");
            },
            null,
            timeoutMs,
          );
          await alignServerRouteToVariant(baseUrl, product.id, "/dynamic", adjustedTarget);
          await runPageStep(
            page,
            async (ctx) => {
              const link = ctx.q('[data-route-link="work"]');
              ctx.assert(link instanceof HTMLAnchorElement, "work route link missing");
              link.click();
              await ctx.waitFor(() => {
                const routeEl = ctx.q('[data-route-page="work"]');
                return ctx.isVis(routeEl) && ctx.allItems().length === 100;
              }, "work route return re-alignment");
            },
            null,
            timeoutMs,
          );
          returnVariant = await readRenderedVariant(page, "work");
        }
        await maybeCapture("21-work-return", returnVariant);
      }
    }

    if (needsDirectActivity || needsDirectSettings || needsDirectCached) {
      if (!pinned) {
        await gotoWithRetry(
          page,
          `${baseUrl}/app/${product.id}/settings`,
          Math.max(timeoutMs, 30_000),
        );
        pinned = true;
      }

      if (needsDirectActivity) {
        const directActivityVariant = await openAlignedDirectActivity(page, {
          baseUrl,
          productId: product.id,
          targetVariant,
          timeoutMs,
        });
        await maybeCapture("22-direct-activity", directActivityVariant);
      }

      if (needsDirectSettings) {
        await gotoWithRetry(
          page,
          `${baseUrl}/settings`,
          Math.max(timeoutMs, 30_000),
        );
        await waitForRouteReady(page, "settings", {
          requireHydration: true,
          timeoutMs,
        });
        await maybeCapture("23-direct-settings", targetVariant);
      }

      if (needsDirectCached) {
        await gotoWithRetry(
          page,
          `${baseUrl}/cached`,
          Math.max(timeoutMs, 30_000),
        );
        const needsFastHydration = await page.evaluate(
          () => document.querySelector('script[src*="/__browser/webui-fast.js"]') !== null,
        );
        await waitForRouteReady(page, "work", {
          requireHydration: needsFastHydration,
          timeoutMs,
        });
        const cachedVariant = await readRenderedVariant(page, "work");
        await maybeCapture("24-direct-cached", cachedVariant);
      }
    }

    return {
      captures,
      diagnostics,
      durationMs: Math.round(performance.now() - startedAt),
      error: null,
    };
  } catch (error) {
    return {
      captures,
      diagnostics,
      durationMs: Math.round(performance.now() - startedAt),
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    await context.close();
  }
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async (_, workerIndex) => {
      while (true) {
        const index = nextIndex;
        nextIndex += 1;
        if (index >= items.length) {
          return;
        }
        results[index] = await worker(items[index], index, workerIndex);
      }
    }),
  );
  return results;
}

function sanitizeSegment(value) {
  return String(value).replace(/[^a-zA-Z0-9._-]+/gu, "_");
}

export async function runVisualParity(optionsInput = {}) {
  const startedAt = performance.now();
  const cpuCount = availableParallelism();
  const options = {
    appFilters: [],
    baseline: DEFAULT_BASELINE_PRODUCT_ID,
    concurrency: defaultConcurrency(cpuCount),
    embedImages: false,
    fullPage: true,
    githubSummary: false,
    headless: true,
    includeSelfCheck: false,
    mode: "all",
    normalizeTimestamps: true,
    outDir: DEFAULT_OUT_DIR,
    productFilters: [],
    progress: () => {},
    selfCheck: false,
    startDemo: false,
    stateFilters: [],
    summaryFile: null,
    targetVariant: 1,
    threshold: 0,
    timeoutMs: 15_000,
    url: DEFAULT_URL,
    viewport: { ...DEFAULT_VIEWPORT },
    ...optionsInput,
  };

  let managedDemo = null;
  let browsers = [];

  try {
    let baseUrl = normalizeBaseUrl(options.url);
    if (options.startDemo) {
      const demoConcurrency = Math.max(2, Math.min(Math.floor(cpuCount / 2), 4));
      options.progress(
        `Starting local todo/demo gateway (demo concurrency=${demoConcurrency})...`,
      );
      managedDemo = await runDemo({
        argv: [
          "--host",
          "127.0.0.1",
          "--port",
          "0",
          "--concurrency",
          String(demoConcurrency),
          "--rate-limit",
          "0",
        ],
        progress: options.progress,
      });
      baseUrl = `http://127.0.0.1:${managedDemo.gateway.port}`;
    }

    const selectedStates = selectVisualParityStates(options.stateFilters);
    const stateIds = selectedStates.map((state) => state.id);
    const allProducts = await fetchHostedProducts(baseUrl);
    const { baseline, targets } = selectVisualParityProducts(allProducts, options);

    const effectiveConcurrency = Math.min(options.concurrency, targets.length);
    const browserCount = browserPoolSize(effectiveConcurrency);

    const outDir = resolve(options.outDir);
    await rm(outDir, { force: true, recursive: true });
    const baselineDir = join(outDir, "baseline");
    await mkdir(baselineDir, { recursive: true });

    options.progress(
      `Launching ${browserCount} Chromium instance(s) for ${effectiveConcurrency} parallel worker(s) (${cpuCount} CPUs detected)...`,
    );
    browsers = await Promise.all(
      Array.from({ length: browserCount }, () =>
        chromium.launch({
          args: [...CHROMIUM_ARGS],
          headless: options.headless,
        }),
      ),
    );

    options.progress(
      `Capturing baseline ${baseline.id} (${selectedStates.length} states, ${options.viewport.width}x${options.viewport.height}, fullPage=${options.fullPage})...`,
    );

    const baselineCapture = await captureProductStates({
      baseUrl,
      browser: browsers[0],
      fullPage: options.fullPage,
      normalizeTimestamps: options.normalizeTimestamps,
      product: baseline,
      stateIds,
      targetVariant: options.targetVariant,
      timeoutMs: options.timeoutMs,
      viewport: options.viewport,
    });

    if (baselineCapture.error !== null) {
      throw new Error(
        `Baseline capture failed for ${baseline.id}: ${baselineCapture.error}`,
      );
    }

    const baselineStateEntries = [];
    for (const state of selectedStates) {
      const captured = baselineCapture.captures.get(state.id);
      if (captured === undefined) {
        throw new Error(
          `Baseline ${baseline.id} did not capture required state '${state.id}'`,
        );
      }
      const relativePath = `baseline/${sanitizeSegment(state.id)}.png`;
      let baselinePng = captured.png;
      if (baselinePng === null && Array.isArray(captured.tiles)) {
        captured.rgba = stitchTilesToRgba({
          height: captured.dimensions.height,
          tiles: captured.tiles,
          width: captured.dimensions.width,
        });
        baselinePng = encodePng(captured.rgba, { compressionLevel: 1 });
        captured.png = baselinePng;
      }
      await writeFile(join(outDir, relativePath), baselinePng);
      baselineStateEntries.push({
        artifactPath: relativePath,
        dimensions: captured.dimensions,
        id: state.id,
        normalizedTimestamps: captured.normalizedTimestamps,
        variant: captured.variant,
      });
    }

    const productResults = await runPool(
      targets,
      effectiveConcurrency,
      async (target, index, workerIndex) => {
        const tag = target.isSelfCheck
          ? `${target.product.id} (self-check)`
          : target.product.id;
        options.progress(
          `[${index + 1}/${targets.length}] Capturing ${tag}...`,
        );
        const capture = await captureProductStates({
          baseUrl,
          browser: browsers[workerIndex % browsers.length],
          fullPage: options.fullPage,
          normalizeTimestamps: options.normalizeTimestamps,
          product: target.product,
          stateIds,
          targetVariant: options.targetVariant,
          timeoutMs: options.timeoutMs,
          viewport: options.viewport,
        });

        const checks = [];
        const productSlug = target.isSelfCheck
          ? `${sanitizeSegment(target.product.id)}__self-check`
          : sanitizeSegment(target.product.id);
        let mismatchDirsReady = false;

        for (const state of selectedStates) {
          const baseShot = baselineCapture.captures.get(state.id);
          const actualShot = capture.captures.get(state.id);
          const baseArtifact = `baseline/${sanitizeSegment(state.id)}.png`;

          if (actualShot === undefined) {
            checks.push({
              actualDimensions: null,
              artifacts: { actual: null, baseline: baseArtifact, diff: null },
              baselineDimensions: baseShot.dimensions,
              boundingBox: null,
              diffPercent: null,
              diffPixels: null,
              dimensionMismatch: false,
              error: capture.error ?? `Missing screenshot for state '${state.id}'`,
              exactByteMatch: false,
              maxChannelDelta: null,
              stateId: state.id,
              status: "error",
              variant: null,
            });
            continue;
          }

          const diff = compareCapturedShots(baseShot, actualShot, {
            threshold: options.threshold,
          });

          let actualArtifact = null;
          let diffArtifact = null;
          if (!diff.match) {
            if (!mismatchDirsReady) {
              await mkdir(join(outDir, "actual", productSlug), { recursive: true });
              await mkdir(join(outDir, "diff", productSlug), { recursive: true });
              mismatchDirsReady = true;
            }
            actualArtifact = `actual/${productSlug}/${sanitizeSegment(state.id)}.png`;
            diffArtifact = `diff/${productSlug}/${sanitizeSegment(state.id)}.png`;
            if (diff.actualPng !== null) {
              await writeFile(join(outDir, actualArtifact), diff.actualPng);
            }
            if (diff.diffPng !== null) {
              await writeFile(join(outDir, diffArtifact), diff.diffPng);
            }
          }

          checks.push({
            actualDimensions: diff.actualDimensions,
            artifacts: {
              actual: actualArtifact,
              baseline: baseArtifact,
              diff: diffArtifact,
            },
            baselineDimensions: diff.baselineDimensions,
            boundingBox: diff.boundingBox,
            diffPercent: diff.diffPercent,
            diffPixels: diff.diffPixels,
            dimensionMismatch: diff.dimensionMismatch,
            error: null,
            exactByteMatch: diff.exactByteMatch,
            maxChannelDelta: diff.maxChannelDelta,
            normalizedTimestamps: actualShot.normalizedTimestamps,
            observedTimestamp: actualShot.observedTimestamp ?? null,
            stateId: state.id,
            status: diff.match ? "pass" : "fail",
            variant: actualShot.variant,
          });
        }

        const passCount = checks.filter((c) => c.status === "pass").length;
        const failCount = checks.filter((c) => c.status === "fail").length;
        const errCount = checks.filter((c) => c.status === "error").length;
        options.progress(
          `[${index + 1}/${targets.length}] ${tag}: ${passCount}/${checks.length} exact`
            + (failCount > 0 ? `, ${failCount} diff(s)` : "")
            + (errCount > 0 ? `, ${errCount} error(s)` : ""),
        );

        return {
          checks,
          diagnostics: capture.diagnostics,
          durationMs: capture.durationMs,
          error: capture.error,
          isSelfCheck: target.isSelfCheck,
          product: target.product,
        };
      },
    );

    const report = buildVisualParityReport({
      baseUrl,
      baseline: {
        durationMs: baselineCapture.durationMs,
        error: null,
        product: baseline,
        states: baselineStateEntries,
      },
      browsers: browserCount,
      concurrency: effectiveConcurrency,
      cpuCount,
      durationMs: Math.round(performance.now() - startedAt),
      fullPage: options.fullPage,
      normalizeTimestamps: options.normalizeTimestamps,
      products: productResults,
      states: selectedStates,
      targetVariant: options.targetVariant,
      threshold: options.threshold,
      viewport: options.viewport,
    });

    const jsonPath = join(outDir, "report.json");
    const htmlPath = join(outDir, "index.html");
    await writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    const html = renderVisualParityHtmlReport(report, {
      embedImages: options.embedImages,
      outDir,
    });
    await writeFile(htmlPath, html, "utf8");

    if (options.summaryFile !== null) {
      const markdown = renderVisualParityMarkdownSummary(report);
      await writeFile(resolve(options.summaryFile), `${markdown}\n`, "utf8");
    }
    if (options.githubSummary && process.env.GITHUB_STEP_SUMMARY) {
      const markdown = renderVisualParityMarkdownSummary(report);
      await appendFile(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`, "utf8");
    }

    return {
      htmlPath,
      jsonPath,
      outDir,
      passed: report.passed,
      report,
    };
  } finally {
    await Promise.allSettled(browsers.map((browser) => browser.close()));
    if (managedDemo !== null) {
      await managedDemo.shutdown();
    }
  }
}

export function visualParityHelp() {
  return [
    "Usage: node todo/browser/visual-parity.mjs [options]",
    "",
    "Strict 100% pixel-perfect visual parity checker against an active demo server.",
    "",
    "Options:",
    `  --url URL                    Active demo server URL (default ${DEFAULT_URL})`,
    "  --start-demo                 Launch and cleanly stop local todo/demo gateway automatically",
    `  --baseline PRODUCT_ID        Baseline product id (default ${DEFAULT_BASELINE_PRODUCT_ID})`,
    "  --apps LIST                  Comma-separated application or case ids to test",
    "  --products LIST              Comma-separated exact product ids to test",
    "  --mode MODE                  Response mode filter: all | progressive | complete (default all)",
    "  --states LIST                Comma-separated state ids or groups (work, workspace, todos, activity, settings, navigation, direct-routes)",
    `  --viewport WxH               Chromium viewport (default ${DEFAULT_VIEWPORT.width}x${DEFAULT_VIEWPORT.height})`,
    "  --full-page / --no-full-page Capture full scrollable page (default --full-page)",
    `  --concurrency N|auto         Parallel browser workers 1..${MAX_CONCURRENCY} or 'auto' (default auto = min(CPUs, 16))`,
    `  --out DIR                    Output directory for report & diff PNGs (default ${DEFAULT_OUT_DIR})`,
    "  --threshold 0..255           Max allowed per-channel RGBA delta (default 0 = strict pixel-perfect)",
    "  --variant 1..32              Target state variant to align across servers (default 1)",
    "  --normalize-timestamps       Normalize live microsecond request timestamps during capture (default on)",
    "  --no-normalize-timestamps    Compare raw live timestamps without normalization",
    "  --self-check                 Re-capture only the baseline to prove 0-pixel determinism",
    "  --include-self-check         Include baseline self-check alongside all target products",
    "  --github-summary             Append Markdown matrix summary to $GITHUB_STEP_SUMMARY when set",
    "  --summary-file PATH          Write Markdown matrix summary to PATH",
    "  --embed-images               Inline PNG artifacts as data URIs inside index.html",
    "  --timeout MS                 Per-step wait timeout in milliseconds (default 15000)",
    "  --headed                     Show Chromium window",
    "  --json                       Print JSON report to stdout",
    "  --help                       Show this help text",
  ].join("\n");
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseVisualParityOptions(argv);
  if (options.help) {
    process.stdout.write(`${visualParityHelp()}\n`);
    return null;
  }

  const result = await runVisualParity({
    ...options,
    progress(message) {
      process.stderr.write(`${message}\n`);
    },
  });

  process.stderr.write(`\n${formatVisualParitySummary(result.report)}\n`);
  process.stderr.write(`\nHTML report: ${result.htmlPath}\n`);
  process.stderr.write(`JSON report: ${result.jsonPath}\n`);

  if (options.json) {
    process.stdout.write(`${JSON.stringify(result.report, null, 2)}\n`);
  }
  if (!result.passed) {
    process.exitCode = 1;
  }
  return result;
}

if (isMainModule(import.meta.url)) {
  await main();
}
