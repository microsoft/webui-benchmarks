// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { Window } from "happy-dom";
import {
  collectHtmlObservation,
  semanticObservation,
} from "../../../shared/observation.mjs";
import {
  createRequestTodoState,
  TODO_STATE_VARIANTS,
} from "../../../shared/state.mjs";
import { selectWorkspaceView } from "../../../shared/workspace-intelligence.mjs";
import { createRenderer as createPreactRenderer } from "../../preact/adapter.mjs";
import { createRenderer } from "../adapter.mjs";
import { build } from "../build.mjs";

const [hydro, preact] = await Promise.all([
  createRenderer(),
  createPreactRenderer(),
]);
const observe = (markup) => semanticObservation(collectHtmlObservation(markup));

test("Hydro renders all 32 request variants with the reference semantics", () => {
  for (const state of TODO_STATE_VARIANTS) {
    const requestState = createRequestTodoState(
      state,
      "2026-12-06T12:00:00.000001Z",
    );
    const markup = hydro.render(requestState);
    assert.deepEqual(
      observe(markup),
      observe(preact.render(requestState)),
      state.variantId,
    );
    assert.match(markup, /<option value="[^"]+" selected="">/);
    assert.match(markup, /tabindex="0"/);
  }
});

test("Hydro serves independent work, activity, and settings fragments", () => {
  for (const [path, page] of [
    ["/dynamic", "work"],
    ["/activity", "activity"],
    ["/settings", "settings"],
  ]) {
    const markup = hydro.render(TODO_STATE_VARIANTS[0], path);
    assert.deepEqual(
      [...markup.matchAll(/data-route-page="([^"]+)"/g)].map(
        (match) => match[1],
      ),
      [page],
    );
    assert.match(markup, /^<div class="workspace-shell">/);
  }
});

test("Hydro renders fresh inputs and escapes restored HTML attributes", () => {
  const state = TODO_STATE_VARIANTS[0];
  const title = 'New <title> & "value"';
  const changed = hydro.render({
    ...state,
    intelligence: { ...state.intelligence, query: title },
    todos: [{ ...state.todos[0], title }, ...state.todos.slice(1)],
  });
  assert.match(changed, /value="New &lt;title&gt; &amp; &quot;value&quot;"/);
  assert.match(changed, />New &lt;title&gt; &amp; "value"</);
  assert.doesNotMatch(hydro.render(state), /New &lt;title&gt;/);
});

test("Hydro preserves native options, board rows, and insight charts", () => {
  const { document } = new Window();
  function renderView(renderer, view) {
    const template = document.createElement("template");
    template.innerHTML = renderer.render(
      selectWorkspaceView(TODO_STATE_VARIANTS[0], view),
    );
    return template.content;
  }
  const board = (root) =>
    Array.from(
      root.querySelectorAll(".workspace-board li"),
      (item) => item.textContent,
    );
  assert.deepEqual(
    board(renderView(hydro, "board")),
    board(renderView(preact, "board")),
  );
  function controls(root) {
    return {
      select: Array.from(root.querySelectorAll("select option"), (option) => [
        option.getAttribute("value"),
        option.hasAttribute("selected"),
      ]),
      charts: Array.from(root.querySelectorAll("svg"), (chart) => [
        chart.namespaceURI,
        chart.getAttribute("viewBox"),
        Array.from(chart.querySelectorAll("path"), (path) =>
          path.getAttribute("d"),
        ),
      ]),
      bars: Array.from(root.querySelectorAll("progress"), (bar) => [
        bar.getAttribute("max"),
        bar.getAttribute("value"),
      ]),
    };
  }
  const insights = controls(renderView(hydro, "insights"));
  assert.equal(insights.charts.length, 2);
  assert.ok(insights.bars.length > 0);
  assert.deepEqual(insights, controls(renderView(preact, "insights")));
});

test("Hydro build emits no server DOM dependency or markup aliases", async () => {
  const { artifactPath } = await build();
  assert.doesNotMatch(
    await readFile(artifactPath, "utf8"),
    /(^import\s|data-aot-|<\/?aot-)/m,
  );
});
