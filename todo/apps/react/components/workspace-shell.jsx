// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { Link, Outlet, useLocation } from "react-router";

export function WorkspaceShell() {
  const { pathname } = useLocation();
  return (
    <div className="workspace-shell">
      <header className="workspace-nav">
        <Link className="workspace-brand" to="/dynamic">
          <span className="workspace-brand__mark" aria-hidden="true">W</span>
          <span>
            <strong>Workstream</strong>
            <small>Migration benchmark</small>
          </span>
        </Link>
        <nav aria-label="Workspace">
          <Link aria-current={pathname === "/dynamic" ? "page" : undefined} data-route-link="work" to="/dynamic">Work queue</Link>
          <Link aria-current={pathname === "/activity" ? "page" : undefined} data-route-link="activity" to="/activity">Activity</Link>
          <Link aria-current={pathname === "/settings" ? "page" : undefined} data-route-link="settings" to="/settings">Settings</Link>
        </nav>
      </header>
      <Outlet />
    </div>
  );
}
