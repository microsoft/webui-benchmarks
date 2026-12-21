// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { startRuntime } from "@microsoft/webui-framework/runtime.js";
import { inlineStyles } from "@microsoft/webui-framework/styles/style.js";
import { renderCompletion } from "@microsoft/webui-framework/render-completion.js";
import "../webui-light/src/deep-leaf/deep-leaf.ts";
import "../webui-light/src/bench-app/bench-app.ts";

startRuntime({ styles: inlineStyles, renderCompletion });
