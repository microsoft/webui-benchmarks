// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { build as buildProtocol, createRuntimeDefines } from "@microsoft/webui/build.js";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isMainModule } from "../../servers/lib/cli.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const sourcePath = resolve(here, "src");
const outputPath = resolve(here, "dist");
const generatedSourcePath = resolve(outputPath, "src");
const protocolPath = resolve(outputPath, "protocol.bin");
const linkedStylesPath = resolve(outputPath, "browser", "fast");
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

export function build() {
  buildPromise ??= Promise.all([
    readFile(stylesPath, "utf8"),
    rm(generatedSourcePath, { force: true, recursive: true }),
    mkdir(outputPath, { recursive: true }),
  ]).then(async ([css]) => {
    await cp(sourcePath, generatedSourcePath, { recursive: true });
    await Promise.all(
      [
        "app-shell",
        "activity-page",
        "settings-page",
        "workspace-intelligence",
      ].map(async (component) => {
        await mkdir(resolve(generatedSourcePath, component), {
          recursive: true,
        });
        await writeFile(
          resolve(generatedSourcePath, component, `${component}.css`),
          css,
          "utf8",
        );
      }),
    );
    const result = buildProtocol({
      appDir: generatedSourcePath,
      assetBase: "/__browser/fast/",
      css: "link",
      dom: "shadow",
      entry: "index.html",
      minify: true,
      plugin: "fast-v3",
    });
    await Promise.all([
      writeFile(protocolPath, result.protocol),
      writeFile(
        runtimeDefinesPath,
        JSON.stringify(createRuntimeDefines(result), null, 2),
        "utf8",
      ),
      writeCssFiles(result.cssFiles),
      writeClientFiles(generatedSourcePath, result.jsClientFiles),
    ]);
    return {
      cssFiles: result.cssFiles,
      jsClientEntry: result.jsClientEntry,
      jsClientFiles: result.jsClientFiles,
      jsClientRoutesEntry: result.jsClientRoutesEntry,
      protocol: result.protocol,
      protocolPath,
      runtimeDefines: createRuntimeDefines(result),
    };
  });
  return buildPromise;
}

if (isMainModule(import.meta.url)) {
  await build();
}
