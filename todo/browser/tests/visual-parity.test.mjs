// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { deflateSync } from "node:zlib";
import {
  comparePngBuffers,
  compareRgbaImages,
  decodePng,
  encodePng,
  readPngDimensions,
} from "../png-diff.mjs";
import {
  DEFAULT_BASELINE_PRODUCT_ID,
  DEFAULT_URL,
  VISUAL_PARITY_STATES,
  browserPoolSize,
  compareCapturedShots,
  defaultConcurrency,
  parseVariantFromResponse,
  parseVisualParityOptions,
  selectVisualParityProducts,
  selectVisualParityStates,
  tilesMatchByteForByte,
} from "../visual-parity.mjs";
import {
  buildVisualParityReport,
  formatVisualParitySummary,
  renderVisualParityHtmlReport,
  renderVisualParityMarkdownSummary,
} from "../visual-parity-report.mjs";

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function solidRgba(width, height, [r, g, b, a]) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = a;
  }
  return data;
}

function makeCustomPng({
  colorType = 6,
  filterTypes = null,
  height,
  palette = null,
  rawRows,
  width,
}) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, payload) => {
    const typeBytes = Buffer.from(type, "ascii");
    const len = Buffer.alloc(4);
    len.writeUInt32BE(payload.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, payload])), 0);
    return Buffer.concat([len, typeBytes, payload, crc]);
  };
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 1;
  const stride = width * bpp;
  const filtered = Buffer.alloc(height * (1 + stride));
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < height; y += 1) {
    const ft = filterTypes ? filterTypes[y % filterTypes.length] : 0;
    const rowStart = y * (1 + stride);
    filtered[rowStart] = ft;
    for (let x = 0; x < stride; x += 1) {
      const val = rawRows[y * stride + x];
      const left = x >= bpp ? rawRows[y * stride + x - bpp] : 0;
      const up = y > 0 ? rawRows[(y - 1) * stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? rawRows[(y - 1) * stride + x - bpp] : 0;
      let enc = val;
      if (ft === 1) enc = (val - left) & 0xff;
      else if (ft === 2) enc = (val - up) & 0xff;
      else if (ft === 3) enc = (val - ((left + up) >>> 1)) & 0xff;
      else if (ft === 4) enc = (val - paeth(left, up, upLeft)) & 0xff;
      filtered[rowStart + 1 + x] = enc;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  const parts = [PNG_SIG, chunk("IHDR", ihdr)];
  if (palette !== null) {
    parts.push(chunk("PLTE", Buffer.from(palette)));
  }
  parts.push(chunk("IDAT", deflateSync(filtered)));
  parts.push(chunk("IEND", Buffer.alloc(0)));
  return Buffer.concat(parts);
}

test("png-diff encodes, decodes, and compares identical PNG buffers", () => {
  const rgba = solidRgba(4, 3, [25, 110, 220, 255]);
  const png = encodePng({ data: rgba, height: 3, width: 4 });
  assert.deepEqual(readPngDimensions(png), { height: 3, width: 4 });

  const decoded = decodePng(png);
  assert.equal(decoded.width, 4);
  assert.equal(decoded.height, 3);
  assert.deepEqual(decoded.data, rgba);

  const exact = comparePngBuffers(png, Buffer.from(png));
  assert.equal(exact.match, true);
  assert.equal(exact.exactByteMatch, true);
  assert.equal(exact.diffPixels, 0);
  assert.equal(exact.diffPercent, 0);
  assert.equal(exact.maxChannelDelta, 0);
  assert.equal(exact.boundingBox, null);
  assert.equal(exact.diffPng, null);
});

test("png-diff decodes all 5 PNG scanline filters and RGB/indexed/grayscale color types", () => {
  const width = 5;
  const height = 5;
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < rgba.length; i += 1) {
    rgba[i] = (i * 37 + 19) & 0xff;
  }
  const filteredRgbaPng = makeCustomPng({
    colorType: 6,
    filterTypes: [0, 1, 2, 3, 4],
    height,
    rawRows: rgba,
    width,
  });
  const plainRgbaPng = encodePng({ data: rgba, height, width });
  const compare = comparePngBuffers(plainRgbaPng, filteredRgbaPng);
  assert.equal(compare.exactByteMatch, false);
  assert.equal(compare.match, true);
  assert.equal(compare.diffPixels, 0);

  const rgbPng = makeCustomPng({
    colorType: 2,
    filterTypes: [4, 1],
    height: 2,
    rawRows: new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]),
    width: 2,
  });
  const rgbDecoded = decodePng(rgbPng);
  assert.deepEqual(Array.from(rgbDecoded.data.subarray(0, 8)), [10, 20, 30, 255, 40, 50, 60, 255]);

  const indexedPng = makeCustomPng({
    colorType: 3,
    height: 1,
    palette: [255, 0, 0, 0, 255, 0],
    rawRows: new Uint8Array([0, 1]),
    width: 2,
  });
  const indexedDecoded = decodePng(indexedPng);
  assert.deepEqual(Array.from(indexedDecoded.data), [255, 0, 0, 255, 0, 255, 0, 255]);

  const grayPng = makeCustomPng({
    colorType: 0,
    height: 1,
    rawRows: new Uint8Array([128, 255]),
    width: 2,
  });
  const grayDecoded = decodePng(grayPng);
  assert.deepEqual(Array.from(grayDecoded.data), [128, 128, 128, 255, 255, 255, 255, 255]);
});

test("png-diff detects a 1px single-LSB difference and emits magenta diff PNG", () => {
  const baseData = solidRgba(6, 4, [240, 240, 240, 255]);
  const actualData = new Uint8Array(baseData);
  const diffPixelOffset = (2 * 6 + 4) * 4; // (x=4, y=2)
  actualData[diffPixelOffset + 1] = 239; // 1 LSB difference on green channel

  const basePng = encodePng({ data: baseData, height: 4, width: 6 });
  const actualPng = encodePng({ data: actualData, height: 4, width: 6 });

  const strict = comparePngBuffers(basePng, actualPng, { threshold: 0 });
  assert.equal(strict.match, false);
  assert.equal(strict.dimensionMismatch, false);
  assert.equal(strict.diffPixels, 1);
  assert.equal(strict.totalPixels, 24);
  assert.equal(strict.maxChannelDelta, 1);
  assert.deepEqual(strict.boundingBox, { height: 1, width: 1, x: 4, y: 2 });
  assert.ok(Buffer.isBuffer(strict.diffPng));

  const diffDecoded = decodePng(strict.diffPng);
  assert.deepEqual(
    Array.from(diffDecoded.data.subarray(diffPixelOffset, diffPixelOffset + 4)),
    [255, 0, 128, 255],
  );

  const tolerant = comparePngBuffers(basePng, actualPng, { threshold: 1 });
  assert.equal(tolerant.match, true);
  assert.equal(tolerant.diffPixels, 0);
  assert.equal(tolerant.maxChannelDelta, 1);
  assert.equal(tolerant.diffPng, null);
});

test("png-diff reports dimension mismatches and highlights out-of-bounds area in orange", () => {
  const basePng = encodePng({
    data: solidRgba(4, 3, [200, 200, 200, 255]),
    height: 3,
    width: 4,
  });
  const actualPng = encodePng({
    data: solidRgba(4, 5, [200, 200, 200, 255]),
    height: 5,
    width: 4,
  });

  const diff = comparePngBuffers(basePng, actualPng);
  assert.equal(diff.match, false);
  assert.equal(diff.dimensionMismatch, true);
  assert.deepEqual(diff.baselineDimensions, { height: 3, width: 4 });
  assert.deepEqual(diff.actualDimensions, { height: 5, width: 4 });
  assert.equal(diff.width, 4);
  assert.equal(diff.height, 5);
  assert.equal(diff.diffPixels, 8);
  assert.equal(diff.maxChannelDelta, 255);
  assert.deepEqual(diff.boundingBox, { height: 2, width: 4, x: 0, y: 3 });

  const diffDecoded = decodePng(diff.diffPng);
  const extraOffset = (3 * 4 + 0) * 4;
  assert.deepEqual(
    Array.from(diffDecoded.data.subarray(extraOffset, extraOffset + 4)),
    [255, 115, 0, 255],
  );
});

test("png-diff rejects corrupted PNG buffers", () => {
  assert.throws(() => decodePng(Buffer.from("not a png")), /missing PNG signature/u);
  assert.throws(() => readPngDimensions(Buffer.from("short")), /Invalid PNG buffer/u);
});

test("parseVisualParityOptions parses defaults and CLI flags cleanly", () => {
  const defaults = parseVisualParityOptions([], { cpuCount: 8 });
  assert.equal(defaults.url, DEFAULT_URL);
  assert.equal(defaults.baseline, DEFAULT_BASELINE_PRODUCT_ID);
  assert.equal(defaults.concurrency, 8);
  assert.equal(defaults.fullPage, true);
  assert.equal(defaults.threshold, 0);
  assert.equal(defaults.mode, "all");
  assert.equal(defaults.targetVariant, 1);
  assert.equal(defaults.normalizeTimestamps, true);
  assert.equal(defaults.startDemo, false);
  assert.equal(defaults.includeSelfCheck, false);
  assert.equal(defaults.githubSummary, false);
  assert.equal(defaults.summaryFile, null);
  assert.deepEqual(defaults.viewport, { height: 900, width: 1280 });

  assert.equal(defaultConcurrency(1), 1);
  assert.equal(defaultConcurrency(4), 4);
  assert.equal(defaultConcurrency(24), 16);
  assert.equal(browserPoolSize(1), 1);
  assert.equal(browserPoolSize(4), 2);
  assert.equal(browserPoolSize(16), 6);

  const autoParsed = parseVisualParityOptions(
    ["--concurrency", "auto", "--start-demo", "--include-self-check", "--github-summary", "--summary-file", "out/summary.md"],
    { cpuCount: 12 },
  );
  assert.equal(autoParsed.concurrency, 12);
  assert.equal(autoParsed.startDemo, true);
  assert.equal(autoParsed.includeSelfCheck, true);
  assert.equal(autoParsed.githubSummary, true);
  assert.equal(autoParsed.summaryFile, "out/summary.md");

  const parsed = parseVisualParityOptions([
    "--",
    "--url",
    "http://localhost:9000/",
    "--baseline",
    "webui-rust-actix--complete",
    "--apps",
    "react,vue",
    "--mode",
    "progressive",
    "--states",
    "01-work-initial,activity",
    "--viewport",
    "1440x900",
    "--no-full-page",
    "--concurrency",
    "4",
    "--out",
    "tmp/out",
    "--threshold",
    "2",
    "--variant",
    "5",
    "--no-normalize-timestamps",
    "--self-check",
    "--embed-images",
    "--json",
  ]);
  assert.equal(parsed.url, "http://localhost:9000");
  assert.equal(parsed.baseline, "webui-rust-actix--complete");
  assert.deepEqual(parsed.appFilters, ["react", "vue"]);
  assert.equal(parsed.mode, "progressive");
  assert.deepEqual(parsed.stateFilters, ["01-work-initial", "activity"]);
  assert.deepEqual(parsed.viewport, { height: 900, width: 1440 });
  assert.equal(parsed.fullPage, false);
  assert.equal(parsed.concurrency, 4);
  assert.equal(parsed.outDir, "tmp/out");
  assert.equal(parsed.threshold, 2);
  assert.equal(parsed.targetVariant, 5);
  assert.equal(parsed.normalizeTimestamps, false);
  assert.equal(parsed.selfCheck, true);
  assert.equal(parsed.embedImages, true);
  assert.equal(parsed.json, true);

  assert.throws(() => parseVisualParityOptions(["--unknown"]), /Unknown visual parity option/u);
  assert.throws(() => parseVisualParityOptions(["--mode", "invalid"]), /--mode must be/u);
  assert.throws(() => parseVisualParityOptions(["--viewport", "1280"]), /WIDTHxHEIGHT/u);
  assert.throws(() => parseVisualParityOptions(["--threshold", "300"]), /0 and 255/u);
  assert.throws(() => parseVisualParityOptions(["--variant", "33"]), /between 1 and 32/u);
});

test("selectVisualParityProducts and selectVisualParityStates filter accurately", () => {
  const registry = [
    { application: "webui-lightdom", caseId: "webui-rust-actix", id: "webui-rust-actix--progressive", label: "WebUI Light", responseMode: "progressive" },
    { application: "webui-lightdom", caseId: "webui-rust-actix", id: "webui-rust-actix--complete", label: "WebUI Light", responseMode: "complete" },
    { application: "react", caseId: "react", id: "react--progressive", label: "React", responseMode: "progressive" },
    { application: "react", caseId: "react", id: "react--complete", label: "React", responseMode: "complete" },
    { application: "lit", caseId: "lit", id: "lit--progressive", label: "Lit", responseMode: "progressive" },
  ];

  const all = selectVisualParityProducts(registry, parseVisualParityOptions([]));
  assert.equal(all.baseline.id, "webui-rust-actix--progressive");
  assert.deepEqual(
    all.targets.map((t) => t.product.id),
    ["webui-rust-actix--complete", "react--progressive", "react--complete", "lit--progressive"],
  );

  const selfOnly = selectVisualParityProducts(registry, parseVisualParityOptions(["--self-check"]));
  assert.equal(selfOnly.targets.length, 1);
  assert.equal(selfOnly.targets[0].isSelfCheck, true);
  assert.equal(selfOnly.targets[0].product.id, "webui-rust-actix--progressive");

  const withSelf = selectVisualParityProducts(registry, parseVisualParityOptions(["--include-self-check"]));
  assert.equal(withSelf.targets.length, 5);
  assert.equal(withSelf.targets[0].isSelfCheck, true);
  assert.equal(withSelf.targets[0].product.id, "webui-rust-actix--progressive");
  assert.deepEqual(
    withSelf.targets.slice(1).map((t) => t.product.id),
    ["webui-rust-actix--complete", "react--progressive", "react--complete", "lit--progressive"],
  );

  const filtered = selectVisualParityProducts(
    registry,
    parseVisualParityOptions(["--apps", "react", "--mode", "complete"]),
  );
  assert.deepEqual(filtered.targets.map((t) => t.product.id), ["react--complete"]);

  assert.throws(
    () => selectVisualParityProducts(registry, parseVisualParityOptions(["--baseline", "nope"])),
    /Baseline product 'nope' not found/u,
  );
  assert.throws(
    () => selectVisualParityProducts(registry, parseVisualParityOptions(["--apps", "missing"])),
    /Unknown app filter 'missing'/u,
  );

  assert.equal(selectVisualParityStates([]).length, VISUAL_PARITY_STATES.length);
  const subset = selectVisualParityStates(["01-work-initial", "settings"]);
  assert.deepEqual(
    subset.map((s) => s.id),
    ["01-work-initial", "19-settings-initial", "20-settings-configured"],
  );
  assert.throws(() => selectVisualParityStates(["does-not-exist"]), /Unknown state or group/u);
});

test("parseVariantFromResponse extracts 1-based variants from headers and body", () => {
  const headers = new Headers({ "x-webui-bench-variant": "0" });
  assert.equal(parseVariantFromResponse(headers, ""), 1);
  assert.equal(parseVariantFromResponse(new Headers(), "Variant 14 of 32"), 14);
  assert.equal(parseVariantFromResponse(new Headers(), "work for snapshot 07."), 7);
  assert.equal(parseVariantFromResponse(new Headers(), '{"variantIndex":31}'), 32);
  assert.equal(parseVariantFromResponse(new Headers(), "plain text"), null);
});

test("visual-parity-report summarizes results and renders interactive HTML", () => {
  const states = selectVisualParityStates(["01-work-initial", "19-settings-initial"]);
  const report = buildVisualParityReport({
    baseUrl: "http://127.0.0.1:8080",
    baseline: {
      durationMs: 1200,
      error: null,
      product: { application: "webui-lightdom", id: "webui-rust-actix--progressive", label: "WebUI Light", responseMode: "progressive" },
      states: states.map((s) => ({ artifactPath: `baseline/${s.id}.png`, dimensions: { height: 900, width: 1280 }, id: s.id })),
    },
    durationMs: 3000,
    fullPage: true,
    normalizeTimestamps: true,
    products: [
      {
        checks: [
          { actualDimensions: { height: 900, width: 1280 }, artifacts: { actual: null, baseline: "baseline/01-work-initial.png", diff: null }, baselineDimensions: { height: 900, width: 1280 }, boundingBox: null, diffPercent: 0, diffPixels: 0, dimensionMismatch: false, error: null, maxChannelDelta: 0, stateId: "01-work-initial", status: "pass" },
          { actualDimensions: { height: 900, width: 1280 }, artifacts: { actual: null, baseline: "baseline/19-settings-initial.png", diff: null }, baselineDimensions: { height: 900, width: 1280 }, boundingBox: null, diffPercent: 0, diffPixels: 0, dimensionMismatch: false, error: null, maxChannelDelta: 0, stateId: "19-settings-initial", status: "pass" },
        ],
        durationMs: 800,
        error: null,
        isSelfCheck: false,
        product: { application: "react", caseId: "react", id: "react--progressive", label: "React", renderer: "react", responseMode: "progressive" },
      },
      {
        checks: [
          { actualDimensions: { height: 900, width: 1280 }, artifacts: { actual: "actual/vue/01.png", baseline: "baseline/01-work-initial.png", diff: "diff/vue/01.png" }, baselineDimensions: { height: 900, width: 1280 }, boundingBox: { height: 10, width: 20, x: 5, y: 6 }, diffPercent: 0.01, diffPixels: 12, dimensionMismatch: false, error: null, maxChannelDelta: 120, stateId: "01-work-initial", status: "fail" },
          { actualDimensions: { height: 900, width: 1280 }, artifacts: { actual: null, baseline: "baseline/19-settings-initial.png", diff: null }, baselineDimensions: { height: 900, width: 1280 }, boundingBox: null, diffPercent: 0, diffPixels: 0, dimensionMismatch: false, error: null, maxChannelDelta: 0, stateId: "19-settings-initial", status: "pass" },
        ],
        durationMs: 900,
        error: null,
        isSelfCheck: false,
        product: { application: "vue", caseId: "vue", id: "vue--progressive", label: "Vue", renderer: "vue", responseMode: "progressive" },
      },
    ],
    states,
    targetVariant: 1,
    threshold: 0,
    viewport: { height: 900, width: 1280 },
  });

  assert.equal(report.passed, false);
  assert.equal(report.summary.passingProducts, 1);
  assert.equal(report.summary.failingProducts, 1);
  assert.equal(report.summary.passingChecks, 3);
  assert.equal(report.summary.failingChecks, 1);

  const html = renderVisualParityHtmlReport(report);
  assert.match(html, /Visual Parity Report/u);
  assert.match(html, /FAIL — PIXEL DIFFS DETECTED/u);
  assert.match(html, /react--progressive/u);
  assert.match(html, /vue--progressive/u);

  const summary = formatVisualParitySummary(report);
  assert.match(summary, /\[PASS\] react--progressive/u);
  assert.match(summary, /\[FAIL\] vue--progressive/u);
  assert.match(summary, /12 px/u);

  const dir = mkdtempSync(join(tmpdir(), "visual-parity-embed-"));
  try {
    const png = encodePng({
      data: solidRgba(2, 2, [10, 20, 30, 255]),
      height: 2,
      width: 2,
    });
    writeFileSync(join(dir, "a.png"), png);
    writeFileSync(join(dir, "b.png"), png);
    const embedReport = {
      ...report,
      baseline: {
        ...report.baseline,
        states: [{ artifactPath: "a.png", dimensions: { height: 2, width: 2 }, id: "01-work-initial" }],
      },
      products: [
        {
          ...report.products[1],
          checks: [
            {
              ...report.products[1].checks[0],
              artifacts: { actual: "b.png", baseline: "a.png", diff: "b.png" },
            },
          ],
        },
      ],
    };
    const embeddedHtml = renderVisualParityHtmlReport(embedReport, {
      embedImages: true,
      outDir: dir,
    });
    const matches = embeddedHtml.match(/data:image\/png;base64,/gu) ?? [];
    assert.equal(matches.length, 1, "identical PNGs should be deduplicated in embedded HTML");
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }

  const md = renderVisualParityMarkdownSummary(report);
  assert.match(md, /Visual Parity Gate: FAIL/u);
  assert.match(md, /react--progressive/u);
  assert.match(md, /vue--progressive/u);
  assert.match(md, /Full 2 × 2 Visual Parity Matrix/u);
  assert.match(md, /visual-parity-report/u);
});

test("compareRgbaImages and compareCapturedShots fast-path identical tiles and catch 1px diffs", () => {
  const tileData = solidRgba(4, 2, [10, 20, 30, 255]);
  const tilePng = encodePng({ data: tileData, height: 2, width: 4 }, { compressionLevel: 1 });
  const baseShot = {
    dimensions: { height: 4, width: 4 },
    png: null,
    rgba: null,
    tiles: [
      { dstY: 0, png: tilePng, rowCount: 2, srcStartY: 0 },
      { dstY: 2, png: tilePng, rowCount: 2, srcStartY: 0 },
    ],
  };
  const sameShot = {
    dimensions: { height: 4, width: 4 },
    png: null,
    rgba: null,
    tiles: [
      { dstY: 0, png: Buffer.from(tilePng), rowCount: 2, srcStartY: 0 },
      { dstY: 2, png: Buffer.from(tilePng), rowCount: 2, srcStartY: 0 },
    ],
  };

  assert.equal(tilesMatchByteForByte(baseShot, sameShot), true);
  const fastMatch = compareCapturedShots(baseShot, sameShot);
  assert.equal(fastMatch.match, true);
  assert.equal(fastMatch.exactByteMatch, true);
  assert.equal(fastMatch.diffPixels, 0);
  assert.equal(baseShot.rgba, null, "fast path must not decode baseline tiles");

  const mutated = new Uint8Array(tileData);
  mutated[4] = 11; // 1 LSB difference at (1, 0) in second tile -> (1, 2) in stitched image
  const diffTilePng = encodePng({ data: mutated, height: 2, width: 4 }, { compressionLevel: 1 });
  const diffShot = {
    dimensions: { height: 4, width: 4 },
    png: null,
    rgba: null,
    tiles: [
      { dstY: 0, png: Buffer.from(tilePng), rowCount: 2, srcStartY: 0 },
      { dstY: 2, png: diffTilePng, rowCount: 2, srcStartY: 0 },
    ],
  };
  assert.equal(tilesMatchByteForByte(baseShot, diffShot), false);
  const diffRes = compareCapturedShots(baseShot, diffShot);
  assert.equal(diffRes.match, false);
  assert.equal(diffRes.diffPixels, 1);
  assert.equal(diffRes.maxChannelDelta, 1);
  assert.deepEqual(diffRes.boundingBox, { height: 1, width: 1, x: 1, y: 2 });
  assert.ok(Buffer.isBuffer(diffRes.actualPng));
  assert.ok(Buffer.isBuffer(diffRes.diffPng));

  const rgbaEq = compareRgbaImages(
    { data: tileData, height: 2, width: 4 },
    { data: new Uint8Array(tileData), height: 2, width: 4 },
  );
  assert.equal(rgbaEq.match, true);
  assert.equal(rgbaEq.diffPixels, 0);
});
