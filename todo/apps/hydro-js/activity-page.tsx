// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import type { TodoState } from "./types.js";

export function ActivityPage({ activity, routeReady }: Pick<TodoState, "activity"> & {
  routeReady?: boolean;
}) {
  return (
    <main
      class="workspace-page activity-page"
      data-route-page="activity"
      data-route-ready={routeReady ? "" : null}
    >
      <header class="workspace-page__header">
        <div>
          <h1>{activity.title}</h1>
          <p>{activity.description}</p>
        </div>
        <button
          class="workspace-action"
          data-action="activity-mark-read"
          disabled={activity.unreadCount === 0}
          type="button"
        >
          Mark all read
          <span>{activity.unreadLabel}</span>
        </button>
      </header>
      <div class="activity-filters" aria-label="Activity filters">
        {activity.filters.map((filter) => (
          <button
            aria-pressed={filter.active}
            class="activity-filter"
            data-action="activity-filter"
            data-filter={filter.id}
            type="button"
          >
            {filter.label}
            <span>{filter.countLabel}</span>
          </button>
        ))}
      </div>
      <ol class="activity-list">
        {activity.events.map((event) => (
          <li
            class="activity-event"
            data-event-id={event.id}
            data-unread={event.unread || null}
            hidden={!event.visible}
          >
            <button
              aria-expanded={event.expanded}
              class="activity-event__toggle"
              data-action="activity-expand"
              data-event-id={event.id}
              type="button"
            >
              <span class="activity-event__type">{event.typeLabel}</span>
              <strong>
                {event.actor} {event.action} {event.target}
              </strong>
              <time>{event.timeLabel}</time>
            </button>
            {event.expanded ? (
              <p class="activity-event__detail">{event.detail}</p>
            ) : (
              ""
            )}
          </li>
        ))}
      </ol>
    </main>
  );
}
