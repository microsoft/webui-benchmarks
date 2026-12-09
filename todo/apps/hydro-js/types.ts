// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

export interface TodoItem {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  pending: boolean;
  isHighPriority: boolean;
  isMediumPriority: boolean;
  overdue: boolean;
  dueToday: boolean;
  blocked: boolean;
  recurring: boolean;
  assigned: boolean;
  hasTags: boolean;
  hasSubtasks: boolean;
  selected: boolean;
  statusLabel: string;
  priorityLabel: string;
  dueLabel: string;
  blockedLabel: string;
  recurringLabel: string;
  assigneeLabel: string;
  tagCountLabel: string;
  subtaskCountLabel: string;
  subtaskProgressLabel: string;
  selectionLabel: string;
  tags: { id: string; label: string; tone: string }[];
}

interface Option {
  id: string;
  label: string;
}

interface WorkspaceRow {
  id: string;
  title: string;
  assignment: string;
  priority: string;
  status: string;
  bulkSelected: boolean;
  statusLabel: string;
  priorityLabel: string;
  owner: string;
  dueLabel: string;
  tagLabel: string;
}

interface WorkspaceModel {
  archivedCount: number;
  exportRows: number;
  resultCount: number;
  savedViewCount: number;
  selectedCount: number;
  schedule: string;
  view: string;
  resultLabel: string;
  query: string;
  status: string;
  priority: string;
  assignment: string;
  sort: string;
  statusOptions: Option[];
  priorityOptions: Option[];
  assignmentOptions: Option[];
  sortOptions: Option[];
  viewOptions: (Option & { active: boolean })[];
  selectedLabel: string;
  exportGeneratedLabel: string;
  validationMessage: string;
  previewRows: WorkspaceRow[];
  boardColumns: { id: string; label: string; count: number; items: WorkspaceRow[] }[];
  analytics: {
    averageTags: number;
    areaPath: string;
    trendPath: string;
    priorityBars: { label: string; percent: number; count: number }[];
    donutSegments: { id: string; path: string }[];
  };
  scheduleOptions: Option[];
  schedulePreview: { label: string; humanized: string; dates: { label: string }[] };
}

export interface TodoState {
  variantId: string;
  variantLabel: string;
  app: { eyebrow: string; title: string; subtitle: string; description: string };
  summary: Record<
    | "totalCount"
    | "completedCount"
    | "pendingCount"
    | "highPriorityCount"
    | "overdueCount",
    number
  > &
    Record<
      | "totalLabel"
      | "completedLabel"
      | "pendingLabel"
      | "highPriorityLabel"
      | "overdueLabel",
      string
    >;
  footer: { label: string; itemCountLabel: string; variantLabel: string };
  selection: { label: string };
  toolbar: {
    activeFilter: string;
    clearCompletedLabel: string;
    hasCompleted: boolean;
    filters: (Option & { countLabel: string; active: boolean })[];
  };
  todos: TodoItem[];
  intelligence: WorkspaceModel;
  activity: {
    title: string;
    description: string;
    unreadCount: number;
    unreadLabel: string;
    filters: (Option & { active: boolean; countLabel: string })[];
    events: {
      id: string;
      unread: boolean;
      visible: boolean;
      expanded: boolean;
      typeLabel: string;
      actor: string;
      action: string;
      target: string;
      timeLabel: string;
      detail: string;
    }[];
  };
  settings: {
    density: string;
    title: string;
    description: string;
    statusLabel: string;
    densityOptions: (Option & { selected: boolean })[];
    toggles: (Option & { description: string; enabled: boolean })[];
    dirty: boolean;
  };
}
