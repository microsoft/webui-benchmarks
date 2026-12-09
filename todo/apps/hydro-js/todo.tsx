// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import type { TodoState } from "./types.js";

function TodoBadge({ branch, label }: { branch: string; label: string }) {
  return (
    <todo-badge
      class="todo-badge"
      data-branch={branch}
      data-component="todo-badge"
    >
      {label}
    </todo-badge>
  );
}

function TodoCheckbox({ todo }: { todo: TodoState["todos"][number] }) {
  return (
    <todo-checkbox data-component="todo-checkbox">
      <input
        aria-label={`${todo.statusLabel}: ${todo.title}`}
        checked={todo.completed}
        class="todo-checkbox"
        data-action="toggle-completion"
        data-todo-id={todo.id}
        type="checkbox"
      />
    </todo-checkbox>
  );
}

function TodoButton({ action, ariaLabel, disabled, label, pressed, todoId }: {
  action: string;
  ariaLabel: string;
  disabled?: boolean;
  label: string;
  pressed?: boolean;
  todoId?: string;
}) {
  return (
    <todo-button data-component="todo-button">
      <button
        aria-label={ariaLabel}
        aria-pressed={pressed}
        class="todo-button"
        data-action={action}
        data-todo-id={todoId}
        disabled={disabled}
        type="button"
      >
        {label}
      </button>
    </todo-button>
  );
}

function TodoFilter({ filter }: { filter: TodoState["toolbar"]["filters"][number] }) {
  return (
    <todo-filter data-component="todo-filter">
      <button
        aria-label={`${filter.label}: ${filter.countLabel}`}
        aria-pressed={filter.active}
        class="todo-filter"
        data-action="filter"
        data-active={filter.active || null}
        data-filter={filter.id}
        type="button"
      >
        <span>{filter.label}</span>
        <span class="todo-filter__count">{filter.countLabel}</span>
      </button>
    </todo-filter>
  );
}

export function TodoToolbar({ selection, toolbar }: Pick<TodoState, "selection" | "toolbar">) {
  return (
    <todo-toolbar data-component="todo-toolbar">
      <section aria-label="Todo controls" class="todo-toolbar">
        <div
          aria-label="Filter todos"
          class="todo-toolbar__filters"
          role="group"
        >
          {toolbar.filters.map((filter) => (
            <TodoFilter filter={filter} />
          ))}
        </div>
        <span aria-live="polite" class="todo-toolbar__selection">
          {selection.label}
        </span>
        <TodoButton
          action="clear-completed"
          ariaLabel={toolbar.clearCompletedLabel}
          disabled={!toolbar.hasCompleted}
          label={toolbar.clearCompletedLabel}
        />
      </section>
    </todo-toolbar>
  );
}

function TodoTagList({ todo }: { todo: TodoState["todos"][number] }) {
  return (
    <todo-tag-list data-component="todo-tag-list">
      <div aria-label={todo.tagCountLabel} class="todo-tag-list">
        {todo.tags.map((tag) => (
          <span class="todo-tag" data-tag-id={tag.id} data-tone={tag.tone}>
            {tag.label}
          </span>
        ))}
      </div>
    </todo-tag-list>
  );
}

function TodoItem({ todo }: { todo: TodoState["todos"][number] }) {
  return (
    <todo-item data-component="todo-item">
      <li
        aria-selected={todo.selected}
        class="todo-item"
        data-selected={todo.selected || null}
        data-todo-id={todo.id}
        role="option"
        tabindex="0"
      >
        <TodoCheckbox todo={todo} />
        <div class="todo-item__content">
          <strong class="todo-item__title">{todo.title}</strong>
          <span class="todo-item__description">{todo.description}</span>
          <div aria-label="Todo attributes" class="todo-item__badges">
            {todo.completed ? (
              <TodoBadge branch="completed" label={todo.statusLabel} />
            ) : []}
            {todo.pending ? (
              <TodoBadge branch="pending" label={todo.statusLabel} />
            ) : []}
            {todo.isHighPriority ? (
              <TodoBadge branch="high-priority" label={todo.priorityLabel} />
            ) : []}
            {todo.isMediumPriority ? (
              <TodoBadge branch="medium-priority" label={todo.priorityLabel} />
            ) : []}
            {todo.overdue ? (
              <TodoBadge branch="overdue" label={todo.dueLabel} />
            ) : []}
            {todo.dueToday ? (
              <TodoBadge branch="due-today" label={todo.dueLabel} />
            ) : []}
            {todo.blocked ? (
              <TodoBadge branch="blocked" label={todo.blockedLabel} />
            ) : []}
            {todo.recurring ? (
              <TodoBadge branch="recurring" label={todo.recurringLabel} />
            ) : []}
            {todo.assigned ? (
              <TodoBadge branch="assigned" label={todo.assigneeLabel} />
            ) : []}
            {todo.hasTags ? (
              <TodoBadge branch="has-tags" label={todo.tagCountLabel} />
            ) : []}
            {todo.hasSubtasks ? (
              <TodoBadge
                branch="has-subtasks"
                label={todo.subtaskProgressLabel}
              />
            ) : []}
            {todo.selected ? (
              <TodoBadge branch="selected" label={todo.selectionLabel} />
            ) : []}
          </div>
          <TodoTagList todo={todo} />
        </div>
        <div class="todo-item__meta">
          <span>{todo.priorityLabel}</span>
          <span>{todo.dueLabel}</span>
          <span>{todo.assigneeLabel}</span>
          <span>{todo.subtaskCountLabel}</span>
          <TodoButton
            action="select"
            ariaLabel={`Select ${todo.title}`}
            label="Select"
            pressed={todo.selected}
            todoId={todo.id}
          />
        </div>
      </li>
    </todo-item>
  );
}

export function TodoList({ todos }: Pick<TodoState, "todos">) {
  return (
    <todo-list data-component="todo-list">
      <ul aria-label="Todo items" class="todo-list" role="listbox">
        {todos.map((todo) => (
          <TodoItem todo={todo} />
        ))}
      </ul>
    </todo-list>
  );
}

export function TodoHeader({ app, variantLabel }: Pick<
  TodoState,
  "app" | "variantLabel"
>) {
  return (
    <todo-header data-component="todo-header">
      <header class="todo-header">
        <div>
          <p class="todo-header__eyebrow">{app.eyebrow}</p>
          <h1 id="todo-app-title">{app.title}</h1>
          <p>
            <strong>{app.subtitle}</strong>
          </p>
          <p>{app.description}</p>
        </div>
        <strong>{variantLabel}</strong>
      </header>
    </todo-header>
  );
}

export function TodoSummary({ summary }: Pick<TodoState, "summary">) {
  return (
    <todo-summary data-component="todo-summary">
      <section aria-label="Todo summary" class="todo-summary">
        <article class="todo-summary__metric">
          <span>Total</span>
          <strong>{summary.totalCount}</strong>
          <small>{summary.totalLabel}</small>
        </article>
        <article class="todo-summary__metric">
          <span>Completed</span>
          <strong>{summary.completedCount}</strong>
          <small>{summary.completedLabel}</small>
        </article>
        <article class="todo-summary__metric">
          <span>Pending</span>
          <strong>{summary.pendingCount}</strong>
          <small>{summary.pendingLabel}</small>
        </article>
        <article class="todo-summary__metric">
          <span>High priority</span>
          <strong>{summary.highPriorityCount}</strong>
          <small>{summary.highPriorityLabel}</small>
        </article>
        <article class="todo-summary__metric">
          <span>Overdue</span>
          <strong>{summary.overdueCount}</strong>
          <small>{summary.overdueLabel}</small>
        </article>
      </section>
    </todo-summary>
  );
}

export function TodoFooter({ footer }: Pick<TodoState, "footer">) {
  return (
    <todo-footer data-component="todo-footer">
      <footer class="todo-footer">
        <span>{footer.label}</span>
        <span>{footer.itemCountLabel}</span>
        <span>{footer.variantLabel}</span>
      </footer>
    </todo-footer>
  );
}
