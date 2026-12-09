// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { pathToFileURL } from "node:url";
import { COMPONENTS } from "../../shared/contract.mjs";
import { createTodoState } from "../../shared/state.mjs";
import { build } from "./build.mjs";
import { workQueueProps } from "./interactions.mjs";

const defaultState = createTodoState(0);
let rendererPromise;

export const metadata = Object.freeze({
  async: false,
  componentNames: COMPONENTS,
  id: "hydro-js",
  label: "Hydro.js",
});

export function createRenderer() {
  rendererPromise ??= build().then(async ({ artifactPath }) => {
    const { renderActivity, renderSettings, renderWorkQueue } = await import(
      pathToFileURL(artifactPath).href
    );
    return Object.freeze({
      ...metadata,
      render(state = defaultState, requestPath = "/dynamic") {
        if (requestPath === "/activity") return renderActivity(state);
        if (requestPath === "/settings") return renderSettings(state);
        return renderWorkQueue(workQueueProps(state));
      },
    });
  });
  return rendererPromise;
}
