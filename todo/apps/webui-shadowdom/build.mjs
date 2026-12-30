// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { build as buildProtocol, createRuntimeDefines } from "@microsoft/webui/build.js";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build as buildLightDom } from "../webui-lightdom/build.mjs";
import { isMainModule } from "../../servers/lib/cli.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const outputPath = resolve(here, "dist");
const generatedSourcePath = resolve(outputPath, "src");
const protocolPath = resolve(outputPath, "protocol.bin");
const runtimeDefinesPath = resolve(outputPath, "runtime-defines.json");
const lightAppPath = resolve(here, "..", "webui-lightdom");
const linkedStylesPath = resolve(
  lightAppPath,
  "dist",
  "browser",
  "shadow",
);
const stylesPath = resolve(here, "styles");
const sharedStylesPath = resolve(
  lightAppPath,
  "..",
  "..",
  "shared",
  "styles.css",
);
const lightDomStylesheet =
  '<link rel="stylesheet" href="/__browser/styles.css" />';

const COMPONENTS = Object.freeze([
  "todo-app",
  "todo-badge",
  "todo-button",
  "todo-checkbox",
  "todo-filter",
  "todo-footer",
  "todo-header",
  "todo-item",
  "todo-list",
  "todo-summary",
  "todo-tag-list",
  "todo-toolbar",
]);

let buildPromise;

export function removeLightDomStylesheet(indexHtml) {
  const parts = indexHtml.split(lightDomStylesheet);
  if (parts.length !== 2) {
    throw new Error(
      "Expected exactly one Light DOM document stylesheet in index.html",
    );
  }
  return parts.join("");
}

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
  buildPromise ??= buildLightDom().then(async () => {
    await rm(generatedSourcePath, { force: true, recursive: true });
    await mkdir(outputPath, { recursive: true });
    await cp(
      resolve(lightAppPath, "dist", "src"),
      generatedSourcePath,
      { recursive: true },
    );
    const indexPath = resolve(generatedSourcePath, "index.html");
    const indexHtml = await readFile(indexPath, "utf8");
    await writeFile(
      indexPath,
      removeLightDomStylesheet(indexHtml),
      "utf8",
    );
    await writeFile(
      resolve(generatedSourcePath, "todo-badge", "todo-badge.html"),
      "<slot></slot>\n",
      "utf8",
    );
    const sharedStyles = await readFile(sharedStylesPath, "utf8");
    await Promise.all(
      [
        ...COMPONENTS.map(async (component) => {
          const target = resolve(
            generatedSourcePath,
            component,
            `${component}.css`,
          );
          await rm(target, { force: true });
          const css = await readFile(
            resolve(stylesPath, `${component}.css`),
            "utf8",
          );
          await writeFile(target, css, "utf8");
        }),
        ...[
          "activity-page",
          "app-shell",
          "settings-page",
          "workspace-intelligence",
        ].map(async (component) => {
          const target = resolve(
            generatedSourcePath,
            component,
            `${component}.css`,
          );
          await writeFile(target, sharedStyles, "utf8");
        }),
      ],
    );
    const result = buildProtocol({
      appDir: generatedSourcePath,
      assetBase: "/__browser/shadow/",
      css: "link",
      dom: "shadow",
      entry: "index.html",
      minify: true,
      plugin: "webui",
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
