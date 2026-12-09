// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import type { TodoState } from "./types.js";

export function SettingsPage({ settings, routeReady }: Pick<TodoState, "settings"> & {
  routeReady?: boolean;
}) {
  return (
    <main
      class="workspace-page settings-page"
      data-density={settings.density}
      data-route-page="settings"
      data-route-ready={routeReady ? "" : null}
    >
      <header class="workspace-page__header">
        <div>
          <h1>{settings.title}</h1>
          <p>{settings.description}</p>
        </div>
        <span class="settings-status" role="status">
          {settings.statusLabel}
        </span>
      </header>
      <section class="settings-section">
        <h2>Interface density</h2>
        <div
          class="settings-density"
          role="group"
          aria-label="Interface density"
        >
          {settings.densityOptions.map((option) => (
            <button
              aria-pressed={option.selected}
              data-action="setting-density"
              data-density={option.id}
              type="button"
            >
              {option.label}
            </button>
          ))}
        </div>
      </section>
      <section class="settings-section">
        <h2>Workspace behavior</h2>
        <div class="settings-grid">
          {settings.toggles.map((setting) => (
            <label class="setting-control">
              <span>
                <strong>{setting.label}</strong>
                <small>{setting.description}</small>
              </span>
              <input
                checked={setting.enabled}
                data-action="setting-toggle"
                data-setting-id={setting.id}
                type="checkbox"
              />
            </label>
          ))}
        </div>
      </section>
      <footer class="settings-actions">
        <button
          class="workspace-action"
          data-action="settings-save"
          disabled={!settings.dirty}
          type="button"
        >
          Save preferences
        </button>
      </footer>
    </main>
  );
}
