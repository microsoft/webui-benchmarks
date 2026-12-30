// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { build as buildProtocol, createRuntimeDefines } from "@microsoft/webui/build.js";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const sourcePath = resolve(here, "src");
const outputPath = resolve(here, "dist");
const generatedSourcePath = resolve(outputPath, "src");
const protocolPath = resolve(outputPath, "protocol.bin");
const jsSsrPath = resolve(outputPath, "protocol.ssr.mjs");
const jsSsrDeclarationPath = resolve(outputPath, "protocol.ssr.d.mts");
const browserStylesPath = resolve(outputPath, "browser", "styles.css");
const linkedStylesPath = resolve(outputPath, "browser", "light");
const runtimeDefinesPath = resolve(outputPath, "runtime-defines.json");
const stylesPath = resolve(here, "..", "..", "shared", "styles.css");
let buildPromise;

async function writeCssFiles(cssFiles) {
  await rm(linkedStylesPath, { force: true, recursive: true });
  await mkdir(linkedStylesPath, { recursive: true });
  for (let index = 0; index < cssFiles.length; index += 2) {
    await writeFile(
      resolve(linkedStylesPath, cssFiles[index]),
      cssFiles[index + 1],
      "utf8",
    );
  }
}

async function writeClientFiles(root, files) {
  await Promise.all(
    Object.entries(files ?? {}).map(async ([relativePath, content]) => {
      const destination = resolve(root, relativePath);
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, content, "utf8");
    }),
  );
}

async function writeProtocolShards(root, shardsOutput) {
  if (shardsOutput === undefined) return;
  const shardsRoot = resolve(root, shardsOutput.outDir);
  await mkdir(shardsRoot, { recursive: true });
  await writeFile(resolve(shardsRoot, "shards.json"), shardsOutput.manifestJson, "utf8");
  await writeFile(resolve(root, shardsOutput.shell.href), shardsOutput.shell.bytes);
  for (const shard of shardsOutput.shards) {
    const destination = resolve(root, shard.href);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, shard.bytes);
  }
}

export function build() {
  buildPromise ??= Promise.all([
    readFile(stylesPath, "utf8"),
    rm(generatedSourcePath, { force: true, recursive: true }),
    mkdir(outputPath, { recursive: true }),
  ]).then(async ([css]) => {
    await cp(sourcePath, generatedSourcePath, { recursive: true });
    const result = buildProtocol({
      appDir: generatedSourcePath,
      assetBase: "/__browser/light/",
      css: "link",
      cssBundle: true,
      dom: "light",
      emitJsSsr: true,
      entry: "index.html",
      minify: true,
      plugin: "webui",
      protocolShards: true,
    });
    await mkdir(dirname(browserStylesPath), { recursive: true });
    await Promise.all([
      writeFile(protocolPath, result.protocol),
      writeFile(jsSsrPath, result.jsSsr, "utf8"),
      writeFile(jsSsrDeclarationPath, result.jsSsrDeclaration, "utf8"),
      writeFile(browserStylesPath, css, "utf8"),
      writeFile(
        runtimeDefinesPath,
        JSON.stringify(createRuntimeDefines(result), null, 2),
        "utf8",
      ),
      writeCssFiles(result.cssFiles),
      writeClientFiles(generatedSourcePath, result.jsClientFiles),
      writeProtocolShards(outputPath, result.protocolShards),
    ]);
    return {
      css,
      cssFiles: result.cssFiles,
      jsClientEntry: result.jsClientEntry,
      jsClientFiles: result.jsClientFiles,
      jsClientRoutesEntry: result.jsClientRoutesEntry,
      jsSsrPath,
      protocol: result.protocol,
      protocolPath,
      protocolShards: result.protocolShards,
      runtimeDefines: createRuntimeDefines(result),
    };
  });
  return buildPromise;
}
