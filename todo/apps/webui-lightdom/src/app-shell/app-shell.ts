// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { WebUIElement, observable } from "@microsoft/webui-framework";

export class AppShell extends WebUIElement {
  @observable workCurrent: string | null = null;
  @observable activityCurrent: string | null = null;
  @observable settingsCurrent: string | null = null;

  private readonly onRouteChange = (): void => {
    this.syncRoute();
  };

  protected override hydratedCallback(): void {
    this.syncRoute();
    window.addEventListener("webui:route:navigated", this.onRouteChange);
    window.addEventListener("popstate", this.onRouteChange);
  }

  override disconnectedCallback(): void {
    window.removeEventListener("webui:route:navigated", this.onRouteChange);
    window.removeEventListener("popstate", this.onRouteChange);
    super.disconnectedCallback();
  }

  private syncRoute(): void {
    const pathname = window.location.pathname;
    this.workCurrent = pathname === "/dynamic" ? "page" : null;
    this.activityCurrent = pathname === "/activity" ? "page" : null;
    this.settingsCurrent = pathname === "/settings" ? "page" : null;
  }
}

AppShell.define("app-shell");
