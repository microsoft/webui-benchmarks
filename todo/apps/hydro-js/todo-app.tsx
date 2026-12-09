// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import type { TodoState } from "./types.js";
import {
  TodoFooter,
  TodoHeader,
  TodoList,
  TodoSummary,
  TodoToolbar,
} from "./todo.js";
import { WorkspaceIntelligence } from "./workspace.js";

export interface TodoAppProps {
  averageTagsLabel: string;
  state: TodoState;
  todos: TodoState["todos"];
}

export function TodoApp({ averageTagsLabel, state, todos }: TodoAppProps) {
  return (
    <todo-app data-component="todo-app" data-variant-id={state.variantId}>
      <main
        aria-labelledby="todo-app-title"
        class="todo-app"
        data-route-page="work"
      >
        <TodoHeader app={state.app} variantLabel={state.variantLabel} />
        <TodoSummary summary={state.summary} />
        <WorkspaceIntelligence
          averageTagsLabel={averageTagsLabel}
          model={state.intelligence}
        />
        <TodoToolbar selection={state.selection} toolbar={state.toolbar} />
        <TodoList todos={todos} />
        <TodoFooter footer={state.footer} />
      </main>
    </todo-app>
  );
}
