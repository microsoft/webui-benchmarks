// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { createRouter } from "@solidjs/router";
import { Loading, createContext, lazy, useContext } from "solid-js";
import { TodoApp } from "./todo-app.jsx";
import { WorkspaceShell } from "./workspace-shell.jsx";

const WorkspaceContext = createContext();

const ActivityPage = lazy(
  () => import("./activity-page.jsx"),
  { export: "ActivityPage" },
);
const SettingsPage = lazy(
  () => import("./settings-page.jsx"),
  { export: "SettingsPage" },
);

export async function loadInitialWorkspaceRoute(pathname) {
  if (pathname === "/activity") {
    const { ActivityPage: activityPage } = await import("./activity-page.jsx");
    return { activityPage };
  }
  if (pathname === "/settings") {
    const { SettingsPage: settingsPage } = await import("./settings-page.jsx");
    return { settingsPage };
  }
  return {};
}

const WorkRoute = () => {
  const workspace = useContext(WorkspaceContext);
  return <TodoApp state={workspace.state} />;
};

const ActivityRoute = () => {
  const workspace = useContext(WorkspaceContext);
  if (workspace.activityPage !== undefined) {
    return <workspace.activityPage state={workspace.state} />;
  }
  return (
    <Loading>
      <ActivityPage state={workspace.state} />
    </Loading>
  );
};

const SettingsRoute = () => {
  const workspace = useContext(WorkspaceContext);
  if (workspace.settingsPage !== undefined) {
    return <workspace.settingsPage state={workspace.state} />;
  }
  return (
    <Loading>
      <SettingsPage state={workspace.state} />
    </Loading>
  );
};

const routes = [
  { path: ["/", "/dynamic", "/cached"], component: WorkRoute },
  { path: "/activity", component: ActivityRoute },
  { path: "/settings", component: SettingsRoute },
];

const Router = createRouter({ routes });

export function WorkspaceApp(props) {
  return (
    <WorkspaceContext value={props}>
      <Router url={props.url}>
        {(routeProps) => (
          <WorkspaceShell>{routeProps.children}</WorkspaceShell>
        )}
      </Router>
    </WorkspaceContext>
  );
}
