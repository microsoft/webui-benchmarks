// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import process from "node:process";
import { TODO_STATE_VARIANTS } from "../../shared/state.mjs";
import { createRouteController } from "./contract.mjs";
import { runtimeVersion } from "./runtime.mjs";
import { createWebuiRouteController } from "./webui-engine.mjs";

const adapterLoaders = Object.freeze({
  "hydro-js": () => import("../../apps/hydro-js/adapter.mjs"),
  lit: () => import("../../apps/lit/adapter.mjs"),
  preact: () => import("../../apps/preact/adapter.mjs"),
  react: () => import("../../apps/react/adapter.mjs"),
  "react-tanstack": () => import("../../apps/react-tanstack/adapter.mjs"),
  solid: () => import("../../apps/solid/adapter.mjs"),
  vue: () => import("../../apps/vue/adapter.mjs"),
  webui: () => import("../../apps/webui-lightdom/adapter.mjs"),
});

export const RENDERER_IDS = Object.freeze(
  Object.keys(adapterLoaders),
);

export async function createAdapterRouteController({
  addonPath = undefined,
  appId,
  responseMode = "progressive",
  serverId = "node-http",
}) {
  if (!Object.hasOwn(adapterLoaders, appId)) {
    throw new RangeError(
      `Unknown product renderer '${appId}'. Expected one of: ${RENDERER_IDS.join(", ")}`,
    );
  }
  if (appId === "webui") {
    return createWebuiRouteController({
      addonPath,
      responseMode,
      runtimeId: "node",
      serverId,
    });
  }

  process.env.NODE_ENV = "production";
  const adapter = await adapterLoaders[appId]();
  if (adapter.metadata?.id !== appId || typeof adapter.createRenderer !== "function") {
    throw new TypeError(`Renderer adapter '${appId}' has invalid metadata`);
  }
  const renderer = await adapter.createRenderer();
  if (typeof renderer.render !== "function") {
    throw new TypeError(`Renderer adapter '${appId}' did not provide render()`);
  }
  return createRouteController({
    addonCapability: {
      fallback: "not-applicable",
      kind: "not-required",
      path: null,
      required: false,
      supported: true,
    },
    appId,
    document: renderer.ownsDocument === true
      ? null
      : {
          appId,
          bootstrap: renderer.bootstrap ?? "",
          clientPath: `/__browser/${appId}.js`,
          initialStateSource: "browser-wrapper",
        },
    render(state, requestPath) {
      return renderer.render(state, requestPath);
    },
    renderStream: typeof renderer.renderStream === "function"
      ? (state, requestPath, options) =>
        renderer.renderStream(state, requestPath, options)
      : null,
    responseMode,
    runtimeId: "node",
    runtimeVersion: runtimeVersion("node"),
    serverId,
    states: TODO_STATE_VARIANTS,
  });
}
