// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { startRuntime, withRouteLoaders } from "@microsoft/webui-framework/runtime.js";
import { staticHosts } from "@microsoft/webui-framework/static-hosts.js";
import { linkStyles } from "@microsoft/webui-framework/styles/link.js";
import "@microsoft/webui-framework/lazy-hydration.js";
import "./src/app-shell/app-shell.js";
import "./src/todo-app/todo-app.js";
import "./src/workspace-intelligence/workspace-intelligence.js";

export const routeLoaders = {
  "activity-page": () => import("./src/activity-page/activity-page.js"),
  "settings-page": () => import("./src/settings-page/settings-page.js"),
} as const;

function isShadowDomApp(): boolean {
  const root = document.querySelector("app-shell") ?? document.querySelector("todo-app");
  return !!root?.shadowRoot || !!document.querySelector("template[shadowrootmode]");
}

async function loadAotClient() {
  return isShadowDomApp()
    ? import("../webui-shadowdom/dist/src/aot/entry.client.mjs")
    : import("./dist/src/aot/entry.client.mjs");
}

export async function loadRouteAotClient(pathname: string): Promise<boolean | void> {
  const mod = isShadowDomApp()
    ? await import("../webui-shadowdom/dist/src/aot/routes.client.mjs")
    : await import("./dist/src/aot/routes.client.mjs");
  return mod.loadRouteAotClient(pathname);
}

export async function startWebUIRuntime(): Promise<void> {
  const { registerAotClient } = await loadAotClient();
  startRuntime({
    client: registerAotClient,
    aotRoutes: withRouteLoaders(loadRouteAotClient, routeLoaders),
    styles: linkStyles,
    staticHosts,
  });
}
