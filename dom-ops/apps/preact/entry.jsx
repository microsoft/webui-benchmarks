// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { render } from "preact";
import { useLayoutEffect, useState } from "preact/hooks";
import { memo } from "preact/compat";
import { installDriver } from "../../shared/driver.mjs";

let setLeafValueExternal = null;
let lastLeafValue = 0;
let pendingCommitResolvers = [];

function notifyCommit() {
  if (pendingCommitResolvers.length === 0) return;
  const resolvers = pendingCommitResolvers;
  pendingCommitResolvers = [];
  const now = performance.now();
  for (let i = 0; i < resolvers.length; i += 1) {
    resolvers[i](now);
  }
}

function waitCommit(trigger) {
  return new Promise((resolve) => {
    pendingCommitResolvers.push(resolve);
    trigger();
  });
}

function DeepLeaf() {
  const [value, setValue] = useState(0);
  setLeafValueExternal = setValue;
  lastLeafValue = value;
  useLayoutEffect(() => {
    notifyCommit();
  });
  useLayoutEffect(() => () => {
    if (setLeafValueExternal === setValue) {
      setLeafValueExternal = null;
      lastLeafValue = 0;
    }
  }, []);
  return <span data-deep-leaf="">{value}</span>;
}

function DeepLevel({ depth }) {
  return (
    <div className="deep-node">
      {depth > 1 ? <DeepLevel depth={depth - 1} /> : <DeepLeaf />}
    </div>
  );
}

const RowList = memo(function RowList({ rows }) {
  return (
    <tbody data-bench-list="">
      {rows.map((row) => (
        <tr
          key={row.id}
          className="bench-row"
          data-row-id={row.id}
          data-selected={row.selected ? "" : undefined}
        >
          <td className="col-id">{row.id}</td>
          <td className="col-label">
            <a className="row-link" tabIndex={0}>{row.label}</a>
          </td>
          <td className="col-action">
            <button
              type="button"
              className="row-remove"
              data-remove-id={row.id}
            >
              x
            </button>
          </td>
        </tr>
      ))}
    </tbody>
  );
});

const RichView = memo(function RichView({ items, open }) {
  if (!open) return null;
  return (
    <>
      {items.map((item) => (
        <article key={item.id} className="rich-card" data-rich-id={item.id}>
          <header className="rich-head">
            <h3 className="rich-title">{item.title}</h3>
            <span className="rich-badge">{item.category}</span>
          </header>
          <p className="rich-summary">{item.summary}</p>
          <footer className="rich-meta">
            <span>{item.metricA}</span>
            <span>{item.metricB}</span>
            <span>{item.metricC}</span>
          </footer>
        </article>
      ))}
    </>
  );
});

function BenchApp() {
  const [headerText, setHeaderText] = useState("DOM Ops Benchmark");
  const [parentTick, setParentTickState] = useState(0);
  const [urgentInput, setUrgentInputState] = useState("");
  const [rows, setRowsState] = useState([]);
  const [deepDepth, setDeepDepth] = useState(0);
  const [richOpen, setRichOpen] = useState(false);
  const [richItems, setRichItems] = useState([]);

  useLayoutEffect(() => {
    notifyCommit();
  });

  useLayoutEffect(() => {
    const state = {
      headerText: "DOM Ops Benchmark",
      parentTick: 0,
      urgentInput: "",
      deepDepth: 0,
      richOpen: false,
    };

    globalThis.__DOM_OPS_APP__ = Object.freeze({
      framework: "preact",
      getRoot: () => document,
      setRows(nextRows) {
        return waitCommit(() => setRowsState(nextRows));
      },
      setParentTick(tick, nextHeader) {
        if (state.parentTick === tick && state.headerText === nextHeader) {
          return Promise.resolve();
        }
        state.parentTick = tick;
        state.headerText = nextHeader;
        return waitCommit(() => {
          setParentTickState(tick);
          setHeaderText(nextHeader);
        });
      },
      setUrgentInput(text) {
        if (state.urgentInput === text) {
          return Promise.resolve();
        }
        state.urgentInput = text;
        return waitCommit(() => setUrgentInputState(text));
      },
      mountDeepTree(depth) {
        if (state.deepDepth === depth) {
          return Promise.resolve();
        }
        state.deepDepth = depth;
        return waitCommit(() => setDeepDepth(depth));
      },
      updateDeepLeaf(value) {
        if (setLeafValueExternal === null) {
          throw new Error("Preact DeepLeaf is not mounted");
        }
        if (lastLeafValue === value) {
          return Promise.resolve();
        }
        return waitCommit(() => setLeafValueExternal(value));
      },
      unmountDeepTree() {
        if (state.deepDepth === 0) {
          return Promise.resolve();
        }
        state.deepDepth = 0;
        return waitCommit(() => setDeepDepth(0));
      },
      openRichView(items) {
        state.richOpen = true;
        return waitCommit(() => {
          setRichItems(items);
          setRichOpen(true);
        });
      },
      closeRichView() {
        if (!state.richOpen) {
          return Promise.resolve();
        }
        state.richOpen = false;
        return waitCommit(() => {
          setRichOpen(false);
          setRichItems([]);
        });
      },
    });
    installDriver();
    globalThis.__DOM_OPS_READY__ = true;
  }, []);

  return (
    <div className="bench-surface" data-bench-surface="">
      <header className="bench-header">
        <h1 className="bench-title" data-bench-title="">{headerText}</h1>
        <span className="bench-tick" data-bench-tick="">{parentTick}</span>
        <span className="bench-urgent" data-bench-urgent="">{urgentInput}</span>
      </header>
      <table className="bench-table">
        <RowList rows={rows} />
      </table>
      <section className="bench-deep" data-bench-deep="">
        {deepDepth > 0 ? <DeepLevel depth={deepDepth} /> : null}
      </section>
      <section className="bench-rich" data-bench-rich="">
        <RichView open={richOpen} items={richItems} />
      </section>
    </div>
  );
}

render(<BenchApp />, document.getElementById("bench-root"));
