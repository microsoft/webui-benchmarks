// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { build, removeLightDomStylesheet } from "../build.mjs";
import { build as buildLight } from "../../webui-lightdom/build.mjs";

test("removes the Light DOM stylesheet with either line ending", () => {
  const link = '<link rel="stylesheet" href="/__browser/styles.css" />';
  for (const newline of ["\n", "\r\n"]) {
    assert.equal(
      removeLightDomStylesheet(`<head>${newline}  ${link}${newline}</head>`),
      `<head>${newline}  ${newline}</head>`,
    );
  }
});

test("builds a distinct Shadow DOM protocol from the shared WebUI source", async () => {
  const [shadow, lightBuild] = await Promise.all([build(), buildLight()]);
  const light = await readFile(
    new URL("../../webui-lightdom/dist/protocol.bin", import.meta.url),
  );
  assert.ok(shadow.protocol.byteLength > 0);
  assert.notDeepEqual(Buffer.from(shadow.protocol), light);
  assert.ok(light.includes(Buffer.from("/__browser/styles.css")));
  assert.ok(
    !Buffer.from(shadow.protocol).includes(Buffer.from("/__browser/styles.css")),
  );
  assert.ok(!lightBuild.cssFiles.includes("todo-app.css"));
  assert.ok(shadow.cssFiles.includes("todo-app.css"));
  assert.ok(shadow.cssFiles.length > lightBuild.cssFiles.length);
  const appShellCss = shadow.cssFiles[shadow.cssFiles.indexOf("app-shell.css") + 1];
  assert.equal(appShellCss.includes("\n"), false, "Shadow DOM CSS should be minified");
});
