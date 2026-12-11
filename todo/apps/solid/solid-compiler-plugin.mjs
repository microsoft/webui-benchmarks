// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { transform } from "@solidjs/compiler";
import { readFile } from "node:fs/promises";

export function solidCompilerPlugin(options = {}) {
  return {
    name: "solid-compiler",
    setup(build) {
      build.onLoad({ filter: /\.(?:jsx|tsx)$/ }, async (args) => {
        const source = await readFile(args.path, "utf8");
        const { code } = transform(source, {
          filename: args.path,
          ...options,
        });
        return { contents: code, loader: "js" };
      });
    },
  };
}
