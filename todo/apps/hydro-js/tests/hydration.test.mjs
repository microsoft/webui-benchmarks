// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { createBrowserCases } from "../../../browser/apps.mjs";
import { buildControlledClients } from "../../../browser/build-clients.mjs";
import { startControlledBrowserServer } from "../../../browser/controlled-browser-server.mjs";
import { createRenderer } from "../adapter.mjs";

test("workspace updates preserve the hydrated queue and its live controls", {
  skip: !existsSync(chromium.executablePath()),
}, async (t) => {
  const [browserCase] = createBrowserCases(["hydro-js"]);
  const clients = await buildControlledClients([browserCase]);
  assert.deepEqual([...clients.failures], []);
  const server = await startControlledBrowserServer({
    browserCase,
    clientBundle: clients.bundles.get("hydro-js"),
    serverRenderer: await createRenderer(),
  });
  t.after(() => server.stop());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ ignoreHTTPSErrors: true });
  await page.goto(`${server.url}/dynamic`);
  await page.waitForFunction(() => window.__TODO_BENCH_READY__?.status === "ready");
  assert.equal(await page.locator(".todo-item__badges").evaluateAll((badges) =>
    badges.some((badge) => [...badge.childNodes].some((node) =>
      node.nodeType === Node.TEXT_NODE && !node.data))), false);

  const control = await page.locator("todo-checkbox input").first().elementHandle();
  await control.evaluate((input) => {
    input.focus();
    input.checked = !input.defaultChecked;
  });
  await page.locator('[data-action="workspace-view"][data-view="board"]')
    .evaluate((button) => button.click());
  await page.locator('[data-workspace-panel="board"]').waitFor();
  assert.ok(await control.evaluate((input) =>
    input.isConnected && input === document.activeElement &&
    input.checked !== input.defaultChecked));
});
