// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { html } from "lit";
import { matchRoute } from "./routes.mjs";

export function workspace(state, requestPath = "/dynamic") {
  return html`<workspace-app
    pathname="${requestPath}"
    route="${matchRoute(requestPath)}"
    .state=${state}
  ></workspace-app>`;
}
