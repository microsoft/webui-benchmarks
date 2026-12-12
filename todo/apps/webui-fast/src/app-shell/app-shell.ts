// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { FASTElement, observable } from "@microsoft/fast-element";
import { declarativeTemplate } from "@microsoft/fast-element/declarative.js";
import { observerMap } from "@microsoft/fast-element/observer-map.js";

export class AppShell extends FASTElement {
  @observable workCurrent: string | null = null;
  @observable activityCurrent: string | null = null;
  @observable settingsCurrent: string | null = null;

  private readonly onRouteChange = (): void => {
    this.syncRoute();
  };

  override connectedCallback(): void {
    this.syncRoute();
    super.connectedCallback();
    queueMicrotask(() => this.syncRoute());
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
    const root = this.shadowRoot;
    if (root === null) return;
    const map: Record<string, string | null> = {
      activity: this.activityCurrent,
      settings: this.settingsCurrent,
      work: this.workCurrent,
    };
    for (const link of root.querySelectorAll<HTMLAnchorElement>("nav a[data-route-link]")) {
      const value = map[link.dataset.routeLink ?? ""] ?? null;
      if (value === null) {
        link.removeAttribute("aria-current");
      } else {
        link.setAttribute("aria-current", value);
      }
    }
  }
}

void AppShell.define(
  { name: "app-shell", template: declarativeTemplate() },
  [observerMap()],
);
