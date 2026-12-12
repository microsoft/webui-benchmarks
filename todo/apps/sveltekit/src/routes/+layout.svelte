<!-- Copyright (c) Microsoft Corporation. -->
<!-- Licensed under the MIT license. -->

<script>
  import { page } from "$app/state";
  import "../../../../shared/styles.css";
</script>

<div class="workspace-shell">
  <header class="workspace-nav">
    <a class="workspace-brand" href="/dynamic">
      <span class="workspace-brand__mark" aria-hidden="true">W</span>
      <span>
        <strong>Workstream</strong>
        <small>Migration benchmark</small>
      </span>
    </a>
    <nav aria-label="Workspace">
      <a aria-current={page.url.pathname === "/dynamic" ? "page" : undefined} data-route-link="work" href="/dynamic">Work queue</a>
      <a aria-current={page.url.pathname === "/activity" ? "page" : undefined} data-route-link="activity" href="/activity">Activity</a>
      <a aria-current={page.url.pathname === "/settings" ? "page" : undefined} data-route-link="settings" href="/settings">Settings</a>
    </nav>
  </header>
  <slot />
</div>
