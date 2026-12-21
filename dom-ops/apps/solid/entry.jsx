// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { For, Show, createSignal, flush, onCleanup } from "solid-js";
import { render } from "@solidjs/web";
import { installDriver } from "../../shared/driver.mjs";

let setLeafValueExternal = null;

function DeepLeaf() {
  const [value, setValue] = createSignal(0);
  setLeafValueExternal = setValue;
  onCleanup(() => {
    if (setLeafValueExternal === setValue) {
      setLeafValueExternal = null;
    }
  });
  return <span data-deep-leaf="">{value()}</span>;
}

function DeepLevel(props) {
  return (
    <div class="deep-node">
      {props.depth > 1 ? <DeepLevel depth={props.depth - 1} /> : <DeepLeaf />}
    </div>
  );
}

function BenchApp() {
  const [headerText, setHeaderText] = createSignal("DOM Ops Benchmark");
  const [parentTick, setParentTickState] = createSignal(0);
  const [urgentInput, setUrgentInputState] = createSignal("");
  const [rows, setRowsState] = createSignal([]);
  const [deepDepth, setDeepDepth] = createSignal(0);
  const [richOpen, setRichOpen] = createSignal(false);
  const [richItems, setRichItems] = createSignal([]);

  globalThis.__DOM_OPS_APP__ = Object.freeze({
    framework: "solid",
    getRoot: () => document,
    setRows(nextRows) {
      setRowsState(nextRows);
      flush();
    },
    setParentTick(tick, nextHeader) {
      setParentTickState(tick);
      setHeaderText(nextHeader);
      flush();
    },
    setUrgentInput(text) {
      setUrgentInputState(text);
      flush();
    },
    mountDeepTree(depth) {
      setDeepDepth(depth);
      flush();
    },
    updateDeepLeaf(value) {
      if (setLeafValueExternal === null) {
        throw new Error("Solid DeepLeaf is not mounted");
      }
      setLeafValueExternal(value);
      flush();
    },
    unmountDeepTree() {
      setDeepDepth(0);
      flush();
    },
    openRichView(items) {
      setRichItems(items);
      setRichOpen(true);
      flush();
      return Promise.resolve(performance.now());
    },
    closeRichView() {
      setRichOpen(false);
      setRichItems([]);
      flush();
    },
  });

  return (
    <div class="bench-surface" data-bench-surface="">
      <header class="bench-header">
        <h1 class="bench-title" data-bench-title="">{headerText()}</h1>
        <span class="bench-tick" data-bench-tick="">{parentTick()}</span>
        <span class="bench-urgent" data-bench-urgent="">{urgentInput()}</span>
      </header>

      <table class="bench-table">
        <tbody data-bench-list="">
          <For each={rows()} keyed={(item) => item.id}>
            {(row) => (
              <tr
                class="bench-row"
                data-row-id={row().id}
                data-selected={row().selected ? "" : undefined}
              >
                <td class="col-id">{row().id}</td>
                <td class="col-label">
                  <a class="row-link" tabIndex={0}>{row().label}</a>
                </td>
                <td class="col-action">
                  <button
                    type="button"
                    class="row-remove"
                    data-remove-id={row().id}
                  >
                    x
                  </button>
                </td>
              </tr>
            )}
          </For>
        </tbody>
      </table>

      <section class="bench-deep" data-bench-deep="">
        <Show when={deepDepth() > 0}>
          <DeepLevel depth={deepDepth()} />
        </Show>
      </section>

      <section class="bench-rich" data-bench-rich="">
        <Show when={richOpen()}>
          <For each={richItems()} keyed={(item) => item.id}>
            {(item) => (
              <article class="rich-card" data-rich-id={item().id}>
                <header class="rich-head">
                  <h3 class="rich-title">{item().title}</h3>
                  <span class="rich-badge">{item().category}</span>
                </header>
                <p class="rich-summary">{item().summary}</p>
                <footer class="rich-meta">
                  <span>{item().metricA}</span>
                  <span>{item().metricB}</span>
                  <span>{item().metricC}</span>
                </footer>
              </article>
            )}
          </For>
        </Show>
      </section>
    </div>
  );
}

render(() => <BenchApp />, document.getElementById("bench-root"));
flush();
installDriver();
globalThis.__DOM_OPS_READY__ = true;
