// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { useLocation } from "preact-iso";

export function WorkspaceShell({ children }) {
  const { path } = useLocation();
  return (
    <div className="workspace-shell">
      <header className="workspace-nav">
        <a className="workspace-brand" href="/dynamic">
          <span className="workspace-brand__mark" aria-hidden="true">W</span>
          <span>
            <strong>Workstream</strong>
            <small>Migration benchmark</small>
          </span>
        </a>
        <nav aria-label="Workspace">
          <a aria-current={path === "/dynamic" ? "page" : undefined} data-route-link="work" href="/dynamic">Work queue</a>
          <a aria-current={path === "/activity" ? "page" : undefined} data-route-link="activity" href="/activity">Activity</a>
          <a aria-current={path === "/settings" ? "page" : undefined} data-route-link="settings" href="/settings">Settings</a>
        </nav>
      </header>
      {children}
    </div>
  );
}
