// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { mount } from "svelte";
import BenchApp from "./BenchApp.svelte";

mount(BenchApp, {
  target: document.getElementById("bench-root"),
});
