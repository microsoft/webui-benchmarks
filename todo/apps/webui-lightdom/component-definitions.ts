// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { startRuntime } from "@microsoft/webui-framework/runtime.js";
import "@microsoft/webui-framework/lazy-hydration.js";
import "./src/app-shell/app-shell.js";
import "./src/todo-app/todo-app.js";
import "./src/workspace-intelligence/workspace-intelligence.js";

startRuntime();
