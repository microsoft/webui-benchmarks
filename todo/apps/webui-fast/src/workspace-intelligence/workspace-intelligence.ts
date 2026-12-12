// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { FASTElement, observable } from "@microsoft/fast-element";
import { declarativeTemplate } from "@microsoft/fast-element/declarative.js";
import { observerMap } from "@microsoft/fast-element/observer-map.js";
import {
  archiveWorkspaceSelection,
  createClientWorkspaceIntelligence,
  exportWorkspaceRows,
  filterWorkspace,
  resetWorkspaceIntelligence,
  saveWorkspaceView,
  searchWorkspace,
  selectWorkspaceResults,
  selectWorkspaceView,
  setWorkspaceSchedule,
  toggleWorkspaceRow,
} from "../../../../shared/workspace-intelligence-client.mjs";

type WorkspaceModel = Record<string, unknown>;
type WorkspaceState = {
  intelligence: WorkspaceModel;
  todos: Array<Record<string, unknown>>;
};
type WorkspaceReducer = (
  state: () => WorkspaceState,
) => Promise<WorkspaceState>;

function isWorkspaceRow(
  value: unknown,
): value is Record<string, unknown> & { id: string } {
  return value !== null
    && typeof value === "object"
    && "id" in value
    && typeof value.id === "string";
}

export class WorkspaceIntelligence extends FASTElement {
  @observable intelligence: WorkspaceModel = {};
  @observable todos: Array<Record<string, unknown>> = [];
  @observable boardHigh: Record<string, unknown> = {
    count: 0,
    id: "high",
    items: [],
    label: "High priority",
  };
  @observable boardMedium: Record<string, unknown> = {
    count: 0,
    id: "medium",
    items: [],
    label: "Medium priority",
  };
  @observable boardLow: Record<string, unknown> = {
    count: 0,
    id: "low",
    items: [],
    label: "Low priority",
  };
  @observable donutPendingPath = "";
  @observable donutCompletedPath = "";
  @observable averageTagsLabel = "";
  @observable savedViewsLabel = "0 saved views";
  @observable archivedLabel = "0 archived";
  @observable scheduleSummaryLabel = "Automation schedule · Weekdays";
  @observable nextRunLabel = "";
  private applyQueue = Promise.resolve();

  override connectedCallback(): void {
    this.syncDerivedViews(this.intelligence);
    super.connectedCallback();
  }

  intelligenceChanged(_previous: WorkspaceModel, next: WorkspaceModel): void {
    this.syncDerivedViews(next);
  }

  private syncDerivedViews(model: WorkspaceModel): void {
    const columns = Array.isArray(model?.boardColumns)
      ? model.boardColumns as Array<Record<string, unknown>>
      : [];
    const mapColumn = (col: Record<string, unknown>) => ({
      ...col,
      items: Array.isArray(col.items)
        ? (col.items as Array<Record<string, unknown>>).map((row) => ({
            ...row,
            metaSummary: `${row.statusLabel} · ${row.dueLabel}`,
          }))
        : [],
    });
    const byId = new Map(columns.map((col) => [col.id, mapColumn(col)]));
    if (byId.has("high")) this.boardHigh = byId.get("high")!;
    if (byId.has("medium")) this.boardMedium = byId.get("medium")!;
    if (byId.has("low")) this.boardLow = byId.get("low")!;

    if (typeof model?.savedViewCount === "number") {
      this.savedViewsLabel = `${model.savedViewCount} saved views`;
    }
    if (typeof model?.archivedCount === "number") {
      this.archivedLabel = `${model.archivedCount} archived`;
    }

    const analytics = model?.analytics as Record<string, unknown> | undefined;
    const segments = Array.isArray(analytics?.donutSegments)
      ? analytics.donutSegments as Array<Record<string, unknown>>
      : [];
    const pendingSeg = segments.find((s) => s.id === "pending");
    const completedSeg = segments.find((s) => s.id === "completed");
    this.donutPendingPath = typeof pendingSeg?.path === "string" ? pendingSeg.path : "";
    this.donutCompletedPath = typeof completedSeg?.path === "string" ? completedSeg.path : "";
    this.averageTagsLabel = typeof analytics?.averageTagsDisplay === "string"
      ? `${analytics.averageTagsDisplay} average tags per item`
      : "";

    const preview = model?.schedulePreview as Record<string, unknown> | undefined;
    if (typeof preview?.label === "string") {
      this.scheduleSummaryLabel = `Automation schedule · ${preview.label}`;
    }
    this.nextRunLabel = typeof preview?.humanized === "string"
      ? `Next run ${preview.humanized}`
      : "";
  }

  setWorkspaceState(
    todos: Array<Record<string, unknown>>,
    intelligence: WorkspaceModel,
  ): void {
    const todosChanged = this.todos !== todos;
    this.todos = todos;
    this.commitIntelligence(
      todosChanged
        ? createClientWorkspaceIntelligence(todos, intelligence)
        : intelligence,
    );
  }

  onSearch(event: Event): void {
    const input = event.currentTarget;
    if (input instanceof HTMLInputElement) {
      this.apply((state) => searchWorkspace(state, input.value));
    }
  }

  onFilter(event: Event): void {
    const select = event.currentTarget;
    if (select instanceof HTMLSelectElement) {
      const facet = select.dataset.facet;
      if (facet === undefined) {
        throw new Error("Workspace filter is missing its facet");
      }
      this.apply((state) => filterWorkspace(state, facet, select.value));
    }
  }

  onSchedule(event: Event): void {
    const select = event.currentTarget;
    if (select instanceof HTMLSelectElement) {
      this.apply((state) => setWorkspaceSchedule(state, select.value));
    }
  }

  onClick(event: MouseEvent): boolean {
    const action = event.composedPath().find(
      (candidate): candidate is HTMLElement =>
        candidate instanceof HTMLElement
        && candidate.dataset.action !== undefined,
    );
    if (action === undefined) return true;
    const actionId = action.dataset.action;
    const view = action.dataset.view;
    const todoId = action.dataset.todoId;
    if (actionId === "workspace-view" && view !== undefined) {
      this.apply((state) => selectWorkspaceView(state, view));
    } else if (actionId === "workspace-row-select" && todoId !== undefined) {
      this.apply((state) => toggleWorkspaceRow(state, todoId));
    } else if (actionId === "workspace-select-all") {
      this.apply(selectWorkspaceResults);
    } else if (actionId === "workspace-archive") {
      this.apply(archiveWorkspaceSelection);
    } else if (actionId === "workspace-save-view") {
      this.apply(saveWorkspaceView);
    } else if (actionId === "workspace-export") {
      this.apply(exportWorkspaceRows);
    } else if (actionId === "workspace-reset") {
      this.apply(resetWorkspaceIntelligence);
    }
    return true;
  }

  private apply(reducer: WorkspaceReducer): void {
    const run = async () => {
      const next = await reducer(() => ({
        intelligence: this.intelligence,
        todos: this.todos,
      }));
      this.commitIntelligence(next.intelligence);
    };
    this.applyQueue = this.applyQueue.then(run, run);
  }

  private commitIntelligence(next: WorkspaceModel): void {
    const currentRows = Array.isArray(this.intelligence.previewRows)
      ? this.intelligence.previewRows.filter(isWorkspaceRow)
      : [];
    if (Array.isArray(next.previewRows)) {
      const currentById = new Map(currentRows.map((row) => [row.id, row]));
      next.previewRows = next.previewRows.map((value) => {
        if (!isWorkspaceRow(value)) return value;
        const current = currentById.get(value.id);
        if (current === undefined) return value;
        Object.assign(current, value);
        return current;
      });
    }
    this.intelligence = next;
    this.$emit("workspace-change", { intelligence: next });
    queueMicrotask(() => this.synchronizeControls(next));
  }

  private synchronizeControls(model: WorkspaceModel): void {
    const root = this.shadowRoot;
    if (root === null) return;

    const search = root.querySelector<HTMLInputElement>(
      '[data-action="workspace-search"]',
    );
    if (search !== null && typeof model.query === "string") {
      search.value = model.query;
    }

    for (
      const select of root.querySelectorAll<HTMLSelectElement>(
        '[data-action="workspace-filter"][data-facet]',
      )
    ) {
      const facet = select.dataset.facet;
      const value = facet === undefined ? undefined : model[facet];
      if (typeof value === "string") select.value = value;
    }

    const schedule = root.querySelector<HTMLSelectElement>(
      '[data-action="workspace-schedule"]',
    );
    if (schedule !== null && typeof model.schedule === "string") {
      schedule.value = model.schedule;
    }

    const selected = new Set(
      Array.isArray(model.selectedIds)
        ? model.selectedIds.filter(isWorkspaceRow).map(({ id }) => id)
        : [],
    );
    for (
      const input of root.querySelectorAll<HTMLInputElement>(
        '[data-action="workspace-row-select"][data-todo-id]',
      )
    ) {
      input.checked = selected.has(input.dataset.todoId ?? "");
    }
  }
}

void WorkspaceIntelligence.define(
  { name: "workspace-intelligence", template: declarativeTemplate() },
  [observerMap()],
);
