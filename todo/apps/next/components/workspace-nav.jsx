// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function WorkspaceNav() {
  const pathname = usePathname();
  return (
    <header className="workspace-nav">
      <Link className="workspace-brand" href="/dynamic">
        <span className="workspace-brand__mark" aria-hidden="true">W</span>
        <span>
          <strong>Workstream</strong>
          <small>Migration benchmark</small>
        </span>
      </Link>
      <nav aria-label="Workspace">
        <Link aria-current={pathname === "/dynamic" ? "page" : undefined} data-route-link="work" href="/dynamic">Work queue</Link>
        <Link aria-current={pathname === "/activity" ? "page" : undefined} data-route-link="activity" href="/activity">Activity</Link>
        <Link aria-current={pathname === "/settings" ? "page" : undefined} data-route-link="settings" href="/settings">Settings</Link>
      </nav>
    </header>
  );
}
