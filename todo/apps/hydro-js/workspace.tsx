// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import type { TodoState } from "./types.js";

type Model = TodoState["intelligence"];

function Facet({ facet, label, options, selected }: {
  facet: string;
  label: string;
  options: Model["statusOptions"];
  selected: string;
}) {
  return (
    <label>
      <span>{label}</span>
      <select data-action="workspace-filter" data-facet={facet}>
        {options.map((option) => (
          <option value={option.id} selected={option.id === selected}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function WorkspaceTable({ rows }: { rows: Model["previewRows"] }) {
  return (
    <div class="workspace-table-wrap" data-workspace-panel="table">
      <table class="workspace-table">
        <thead>
          <tr>
            <th scope="col">Select</th>
            <th scope="col">Item</th>
            <th scope="col">Status</th>
            <th scope="col">Priority</th>
            <th scope="col">Owner</th>
            <th scope="col">Due</th>
            <th scope="col">Tags</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              data-assignment={row.assignment}
              data-priority={row.priority}
              data-status={row.status}
              data-workspace-row={row.id}
            >
              <td>
                <input
                  aria-label={`Select ${row.id}`}
                  checked={row.bulkSelected}
                  data-action="workspace-row-select"
                  data-todo-id={row.id}
                  type="checkbox"
                />
              </td>
              <th scope="row">
                <span>{row.id}</span>
                <strong>{row.title}</strong>
              </th>
              <td>{row.statusLabel}</td>
              <td>{row.priorityLabel}</td>
              <td>{row.owner}</td>
              <td>{row.dueLabel}</td>
              <td>{row.tagLabel}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WorkspaceBoard({ columns }: { columns: Model["boardColumns"] }) {
  return (
    <div class="workspace-board" data-workspace-panel="board">
      {columns.map((column) => (
        <section data-priority={column.id}>
          <header>
            <h3>{column.label}</h3>
            <span>{column.count}</span>
          </header>
          <ol>
            {column.items.map((row) => (
              <li>
                <strong>{row.title}</strong>
                <span>{row.owner}</span>
                <small>
                  {row.statusLabel} &#183; {row.dueLabel}
                </small>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function WorkspaceInsights({ analytics, averageTagsLabel }: {
  analytics: Model["analytics"];
  averageTagsLabel: string;
}) {
  return (
    <div class="workspace-insights" data-workspace-panel="insights">
      <section class="workspace-chart">
        <h3>Queue momentum</h3>
        <svg
          aria-label="Work queue trend"
          role="img"
          viewBox="0 0 300 120"
        >
          <path
            class="workspace-chart__area"
            d={analytics.areaPath}
          />
          <path
            class="workspace-chart__line"
            d={analytics.trendPath}
          />
        </svg>
      </section>
      <section class="workspace-priority-bars">
        <h3>Priority distribution</h3>
        {analytics.priorityBars.map((bar) => (
          <label>
            <span>{bar.label}</span>
            <progress max="100" value={bar.percent} />
            <strong>{bar.count}</strong>
          </label>
        ))}
      </section>
      <section class="workspace-donut">
        <h3>Status mix</h3>
        <svg
          aria-label="Pending and completed work"
          role="img"
          viewBox="0 0 144 124"
        >
          <g transform="translate(72 62)">
            {analytics.donutSegments.map((segment) => (
              <path
                class={`workspace-donut__${segment.id}`}
                d={segment.path}
              />
            ))}
          </g>
        </svg>
        <p>{averageTagsLabel} average tags per item</p>
      </section>
    </div>
  );
}

export function WorkspaceIntelligence({ averageTagsLabel, model }: {
  averageTagsLabel: string;
  model: Model;
}) {
  return (
    <workspace-intelligence data-component="workspace-intelligence">
      <section
        class="workspace-intelligence"
        data-archived-count={model.archivedCount}
        data-export-rows={model.exportRows}
        data-result-count={model.resultCount}
        data-saved-view-count={model.savedViewCount}
        data-selected-count={model.selectedCount}
        data-workspace-schedule={model.schedule}
        data-workspace-view={model.view}
      >
        <header class="workspace-intelligence__header">
          <div>
            <h2>Workspace intelligence</h2>
            <p>
              Search, segment, compare, and automate the complete work queue.
            </p>
          </div>
          <output class="workspace-intelligence__result">
            {model.resultLabel}
          </output>
        </header>
        <div class="workspace-intelligence__filters">
          <label class="workspace-search">
            <span>Search work</span>
            <input
              data-action="workspace-search"
              placeholder="Title, owner, tag, status&#8230;"
              type="search"
              defaultValue={model.query}
            />
          </label>
          <Facet
            facet="status"
            label="Status"
            options={model.statusOptions}
            selected={model.status}
          />
          <Facet
            facet="priority"
            label="Priority"
            options={model.priorityOptions}
            selected={model.priority}
          />
          <Facet
            facet="assignment"
            label="Assignment"
            options={model.assignmentOptions}
            selected={model.assignment}
          />
          <Facet
            facet="sort"
            label="Sort by"
            options={model.sortOptions}
            selected={model.sort}
          />
        </div>
        <div class="workspace-intelligence__commandbar">
          <div
            class="workspace-view-switch"
            role="group"
            aria-label="Work view"
          >
            {model.viewOptions.map((option) => (
              <button
                aria-pressed={option.active}
                data-action="workspace-view"
                data-view={option.id}
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>
          <div class="workspace-intelligence__actions">
            <button data-action="workspace-select-all" type="button">
              Select preview
            </button>
            <button
              data-action="workspace-archive"
              disabled={model.selectedCount === 0}
              type="button"
            >
              Archive selected
            </button>
            <button data-action="workspace-save-view" type="button">
              Save view
            </button>
            <button data-action="workspace-export" type="button">
              Export CSV
            </button>
            <button data-action="workspace-reset" type="button">
              Reset
            </button>
          </div>
        </div>
        <div class="workspace-intelligence__status" aria-live="polite">
          <span>{model.selectedLabel}</span>
          <span>{model.savedViewCount} saved views</span>
          <span>{model.archivedCount} archived</span>
          <span>{model.exportGeneratedLabel}</span>
          <span>{model.validationMessage}</span>
        </div>
        {model.view === "table" ? (
          <WorkspaceTable rows={model.previewRows} />
        ) : (
          ""
        )}
        {model.view === "board" ? (
          <WorkspaceBoard columns={model.boardColumns} />
        ) : (
          ""
        )}
        {model.view === "insights" ? (
          <WorkspaceInsights
            analytics={model.analytics}
            averageTagsLabel={averageTagsLabel}
          />
        ) : (
          ""
        )}
        <footer class="workspace-intelligence__automation">
          <details>
            <summary>
              Automation schedule &#183; {model.schedulePreview.label}
            </summary>
            <label>
              <span>Digest cadence</span>
              <select data-action="workspace-schedule">
                {model.scheduleOptions.map((option) => (
                  <option
                    value={option.id}
                    selected={option.id === model.schedule}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <p>Next run {model.schedulePreview.humanized}</p>
            <ol>
              {model.schedulePreview.dates.map((date) => (
                <li>{date.label}</li>
              ))}
            </ol>
          </details>
        </footer>
      </section>
    </workspace-intelligence>
  );
}
