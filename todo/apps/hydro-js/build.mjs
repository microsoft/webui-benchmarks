// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { build as buildBundle } from "esbuild";
import { compileSSR } from "hydro-js-integrations/compiler";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const directory = new URL("./dist/", import.meta.url);
const artifact = new URL("server.mjs", directory);
let buildPromise;

export function build() {
  buildPromise ??= (async () => {
    const { outputFiles } = await buildBundle({
      absWorkingDir: here,
      bundle: true,
      entryPoints: ["view.tsx"],
      format: "esm",
      jsx: "transform",
      jsxFactory: "h",
      jsxFragment: "h",
      platform: "node",
      tsconfigRaw: { compilerOptions: { jsx: "react" } },
      write: false,
    });
    const source = `import { h } from "hydro-js";\n${outputFiles[0].text}`;
    const compiled = compileSSR(source, {
      entries: ["renderWorkQueue", "renderActivity", "renderSettings"],
      filename: "view.tsx",
    });
    await mkdir(directory, { recursive: true });
    await writeFile(artifact, compiled);
    return { artifactPath: fileURLToPath(artifact) };
  })();
  return buildPromise;
}
