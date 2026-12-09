// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { ActivityPage } from "./activity-page.js";
import { SettingsPage } from "./settings-page.js";
import { WorkspaceShell } from "./shell.js";
import { TodoApp, type TodoAppProps } from "./todo-app.js";
import type { TodoState } from "./types.js";

export function renderWorkQueue({ averageTagsLabel, state, todos }: TodoAppProps) {
  return (
    <WorkspaceShell>
      <TodoApp averageTagsLabel={averageTagsLabel} state={state} todos={todos} />
    </WorkspaceShell>
  );
}

export function renderActivity({ activity }: Pick<TodoState, "activity">) {
  return (
    <WorkspaceShell>
      <ActivityPage activity={activity} />
    </WorkspaceShell>
  );
}

export function renderSettings({ settings }: Pick<TodoState, "settings">) {
  return (
    <WorkspaceShell>
      <SettingsPage settings={settings} />
    </WorkspaceShell>
  );
}
