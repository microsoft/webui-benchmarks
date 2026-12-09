// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { render, setInsertDiffing } from "hydro-js";
import { hydrate } from "hydro-js/hydrate";
import { publishHydrated } from "../../shared/hydration.mjs";
import {
  archiveWorkspaceSelection,
  exportWorkspaceRows,
  filterWorkspace,
  resetWorkspaceIntelligence,
  saveWorkspaceView,
  searchWorkspace,
  selectWorkspaceResults,
  selectWorkspaceView,
  setWorkspaceSchedule,
  toggleWorkspaceRow,
} from "../../shared/workspace-intelligence-client.mjs";
import {
  filterActivity,
  markActivityRead,
  saveSettings,
  selectDensity,
  toggleActivityDetail,
  toggleSetting,
} from "../../shared/workspace-interactions.mjs";
import {
  clearCompletedTodos,
  filterTodos,
  selectTodo,
  toggleTodoCompletion,
  workQueueProps,
} from "./interactions.mjs";
import { WorkspaceShell } from "./shell.js";
import { TodoApp } from "./todo-app.js";
import {
  TodoFooter,
  TodoHeader,
  TodoList,
  TodoSummary,
  TodoToolbar,
} from "./todo.js";
import type { TodoState } from "./types.js";
import { WorkspaceIntelligence } from "./workspace.js";

type Page = (state: TodoState, routeReady: boolean) => unknown;
type Reducer = (
  state: () => TodoState,
  element: HTMLElement,
) => TodoState | Promise<TodoState>;

const workQueue: Page = (state) => <TodoApp {...workQueueProps(state)} />;
const routes: Record<string, () => Page | Promise<Page>> = {
  "/": () => workQueue,
  "/cached": () => workQueue,
  "/dynamic": () => workQueue,
  "/activity": () =>
    import("./activity-page.js").then(
      ({ ActivityPage }): Page =>
        (state, routeReady) => (
          <ActivityPage activity={state.activity} routeReady={routeReady} />
        ),
    ),
  "/settings": () =>
    import("./settings-page.js").then(
      ({ SettingsPage }): Page =>
        (state, routeReady) => (
          <SettingsPage settings={state.settings} routeReady={routeReady} />
        ),
    ),
};

const value = (element: HTMLElement) =>
  (element as HTMLInputElement | HTMLSelectElement).value;
const data = (element: HTMLElement, key: string) => element.dataset[key] ?? "";

const reducers: Record<string, Reducer> = {
  "activity-expand": (state, element) =>
    toggleActivityDetail(state(), data(element, "eventId")),
  "activity-filter": (state, element) =>
    filterActivity(state(), data(element, "filter")),
  "activity-mark-read": (state) => markActivityRead(state()),
  "clear-completed": (state) => clearCompletedTodos(state()),
  filter: (state, element) => filterTodos(state(), data(element, "filter")),
  select: (state, element) => selectTodo(state(), data(element, "todoId")),
  "setting-density": (state, element) =>
    selectDensity(state(), data(element, "density")),
  "setting-toggle": (state, element) =>
    toggleSetting(state(), data(element, "settingId")),
  "settings-save": (state) => saveSettings(state()),
  "toggle-completion": (state, element) =>
    toggleTodoCompletion(state(), data(element, "todoId")),
  "workspace-archive": (state) => archiveWorkspaceSelection(state),
  "workspace-export": (state) => exportWorkspaceRows(state),
  "workspace-filter": (state, element) =>
    filterWorkspace(state, data(element, "facet"), value(element)),
  "workspace-reset": (state) => resetWorkspaceIntelligence(state),
  "workspace-row-select": (state, element) =>
    toggleWorkspaceRow(state, data(element, "todoId")),
  "workspace-save-view": (state) => saveWorkspaceView(state),
  "workspace-schedule": (state, element) =>
    setWorkspaceSchedule(state, value(element)),
  "workspace-search": (state, element) =>
    searchWorkspace(state, value(element)),
  "workspace-select-all": (state) => selectWorkspaceResults(state),
  "workspace-view": (state, element) =>
    selectWorkspaceView(state, data(element, "view")),
};

const changeActions = new Set([
  "setting-toggle",
  "toggle-completion",
  "workspace-filter",
  "workspace-row-select",
  "workspace-schedule",
]);

export async function hydrateTodoApp(target: HTMLElement, initial: TodoState) {
  let state = initial;
  let page: Page;
  let navigation = 0;
  let updates = Promise.resolve();
  setInsertDiffing(true);

  const tree = (routeReady: boolean) => (
    <WorkspaceShell>{page(state, routeReady)}</WorkspaceShell>
  );
  const paint = () =>
    render(tree(true) as Element, target.firstElementChild as Element, false);

  function updateWork(previous: TodoState) {
    const update = (section: Element) => {
      const current = target.querySelector(section.localName);
      if (!current) throw new Error(`Missing work queue section: ${section.localName}`);
      render(section, current, false);
    };
    const { averageTagsLabel, todos } = workQueueProps(state);
    if (previous.app !== state.app || previous.variantLabel !== state.variantLabel) {
      update(<TodoHeader app={state.app} variantLabel={state.variantLabel} />);
    }
    if (previous.summary !== state.summary) {
      update(<TodoSummary summary={state.summary} />);
    }
    if (previous.intelligence !== state.intelligence) {
      update(
        <WorkspaceIntelligence averageTagsLabel={averageTagsLabel} model={state.intelligence} />,
      );
    }
    if (previous.toolbar !== state.toolbar || previous.selection !== state.selection) {
      update(<TodoToolbar selection={state.selection} toolbar={state.toolbar} />);
    }
    if (previous.todos !== state.todos || previous.toolbar.activeFilter !== state.toolbar.activeFilter) {
      update(<TodoList todos={todos} />);
    }
    if (previous.footer !== state.footer) {
      update(<TodoFooter footer={state.footer} />);
    }
  }

  // Like the other fixtures, each route mounts with its own fresh state.
  async function navigate(pathname: string) {
    const token = ++navigation;
    const next = await routes[pathname]!();
    if (token !== navigation) return;
    page = next;
    state = initial;
    paint();
  }

  function dispatch(event: Event, type: "change" | "click" | "input") {
    const element = (event.target as Element).closest<HTMLElement>(
      "[data-action]",
    );
    const action = element?.dataset["action"];
    if (!element || !action || !target.contains(element)) return;
    const expected =
      action === "workspace-search"
        ? "input"
        : changeActions.has(action)
          ? "change"
          : "click";
    const reducer = reducers[action];
    if (type !== expected || !reducer) return;
    const run = async () => {
      const next = await reducer(() => state, element);
      const previous = state;
      state = next;
      if (page === workQueue && state.variantId === previous.variantId) {
        updateWork(previous);
      } else {
        paint();
      }
    };
    updates = updates.then(run, run);
  }

  page = await routes[location.pathname]!();
  hydrate(tree(false) as Element, target);
  if (page !== workQueue) paint();
  publishHydrated("hydro-js");

  target.addEventListener("click", (event) => dispatch(event, "click"));
  target.addEventListener("change", (event) => dispatch(event, "change"));
  target.addEventListener("input", (event) => dispatch(event, "input"));
  target.addEventListener("click", (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = (event.target as Element).closest("a[href]");
    if (
      !(link instanceof HTMLAnchorElement) ||
      link.hasAttribute("download") ||
      (link.target && link.target !== "_self")
    )
      return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || !Object.hasOwn(routes, url.pathname))
      return;
    event.preventDefault();
    if (url.href !== location.href) history.pushState(null, "", url);
    void navigate(url.pathname);
  });
  window.addEventListener("popstate", () => {
    if (Object.hasOwn(routes, location.pathname)) void navigate(location.pathname);
  });
}
