// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { startRuntime } from "@microsoft/webui-framework/runtime.js";
import { staticHosts } from "@microsoft/webui-framework/static-hosts.js";
import { linkStyles } from "@microsoft/webui-framework/styles/link.js";
import "@microsoft/webui-framework/lazy-hydration.js";
import "./src/app-shell/app-shell.js";
import "./src/todo-app/todo-app.js";
import "./src/workspace-intelligence/workspace-intelligence.js";

// linkStyles (not lightLinkStyles): this entry also hydrates the Shadow DOM product.
startRuntime({ styles: linkStyles, staticHosts });
