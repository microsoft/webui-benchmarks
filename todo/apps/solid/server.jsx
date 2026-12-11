// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import {
  generateHydrationScript,
  renderToStream,
  renderToString,
} from "@solidjs/web";
import { PassThrough, Readable } from "node:stream";
import { ActivityPage } from "./components/activity-page.jsx";
import { SettingsPage } from "./components/settings-page.jsx";
import { WorkspaceApp } from "./components/workspace-app.jsx";

function workspace(state, requestPath) {
  return (
    <WorkspaceApp
      activityPage={requestPath === "/activity" ? ActivityPage : undefined}
      settingsPage={requestPath === "/settings" ? SettingsPage : undefined}
      state={state}
      url={requestPath}
    />
  );
}

export function renderTodo(state, requestPath = "/dynamic") {
  return renderToString(() => workspace(state, requestPath));
}

export function renderTodoStream(state, requestPath = "/dynamic") {
  const output = new PassThrough();
  renderToStream(
    () => workspace(state, requestPath),
    { onError: (error) => output.destroy(error) },
  ).pipe(output);
  return Readable.toWeb(output);
}

export function renderHydrationScript() {
  return generateHydrationScript();
}
