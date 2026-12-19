// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { existsSync } from "node:fs";
import process from "node:process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { TODO_STATE_VARIANTS } from "../../shared/state.mjs";
import { createWebuiRenderState } from "../../shared/webui-state.mjs";
import { createRouteController } from "./contract.mjs";
import { runtimeVersion } from "./runtime.mjs";
import { assertRuntime, streamWebuiSession } from "./webui-engine.mjs";

// Resolved against the working directory for the same reason as the native
// protocol path in webui-engine.mjs: every launcher starts from the repository root.
const defaultModulePath = resolve(
  process.cwd(),
  "todo",
  "apps",
  "webui-lightdom",
  "dist",
  "protocol.ssr.mjs",
);

/**
 * WebUI's zero-addon AOT JS renderer: the Light DOM protocol compiled at
 * build time (`emitJsSsr`) into a plain ES module. No Node-API addon or
 * protocol.bin is loaded, and state crosses no native boundary.
 */
export async function createWebuiAotRouteController({
  modulePath = defaultModulePath,
  responseMode = "progressive",
  runtimeId,
  serverId,
}) {
  assertRuntime(runtimeId);
  const resolvedModulePath = resolve(modulePath);
  if (!existsSync(resolvedModulePath)) {
    throw new Error(
      `Missing ${resolvedModulePath}. Build the WebUI Light DOM renderer before starting the AOT server.`,
    );
  }
  const ssr = await import(pathToFileURL(resolvedModulePath).href);
  for (const name of ["renderToBytes", "renderPartial", "streamResponse"]) {
    if (typeof ssr[name] !== "function") {
      throw new TypeError(`${resolvedModulePath} does not export ${name}()`);
    }
  }

  return createRouteController({
    addonCapability: {
      fallback: "not-applicable",
      kind: "aot-js",
      required: false,
      supported: true,
    },
    appId: "webui",
    render(state, requestPath) {
      return ssr.renderToBytes(createWebuiRenderState(state), { requestPath });
    },
    renderStream(state, requestPath) {
      return streamWebuiSession(
        ssr.streamResponse({ requestPath }),
        createWebuiRenderState(state),
      );
    },
    renderPartial(state, requestPath, inventoryHex) {
      return ssr.renderPartial(
        createWebuiRenderState(state),
        "index.html",
        requestPath,
        inventoryHex,
      );
    },
    responseMode,
    runtimeId,
    runtimeVersion: runtimeVersion(runtimeId),
    serverId,
    states: TODO_STATE_VARIANTS,
    streaming: "progressive-boundaries",
  });
}

export const WEBUI_AOT_MODULE_PATH = defaultModulePath;
