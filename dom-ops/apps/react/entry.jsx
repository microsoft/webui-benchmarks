// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import {
  memo,
  startTransition,
  useLayoutEffect,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { installDriver } from "../../shared/driver.mjs";

const FRAMEWORK_ID = typeof __DOM_OPS_FRAMEWORK_ID__ === "string"
  ? __DOM_OPS_FRAMEWORK_ID__
  : "react";
const MEMO_ROWS = typeof __DOM_OPS_REACT_MEMO_ROWS__ === "boolean"
  ? __DOM_OPS_REACT_MEMO_ROWS__
  : false;

let setLeafValueExternal = null;

function DeepLeaf() {
  const [value, setValue] = useState(0);
  setLeafValueExternal = setValue;
  useLayoutEffect(() => () => {
    if (setLeafValueExternal === setValue) {
      setLeafValueExternal = null;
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

const MemoRow = memo(function MemoRow({ row }) {
  return (
    <tr
      className="bench-row"
      data-row-id={row.id}
      data-selected={row.selected ? "" : undefined}
    >
      <td className="col-id">{row.id}</td>
      <td className="col-label">
        <a className="row-link" tabIndex={0}>{row.label}</a>
      </td>
      <td className="col-action">
        <button type="button" className="row-remove" data-remove-id={row.id}>
          x
        </button>
      </td>
    </tr>
  );
});

const RowList = memo(function RowList({ rows }) {
  if (MEMO_ROWS) {
    return (
      <tbody data-bench-list="">
        {rows.map((row) => <MemoRow key={row.id} row={row} />)}
      </tbody>
    );
  }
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

const RichView = memo(function RichView({ items, open, onCommitted }) {
  useLayoutEffect(() => {
    if (open && items.length > 0) {
      onCommitted(performance.now());
    }
  }, [open, items, onCommitted]);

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

let pendingRichResolve = null;

function handleRichCommitted(timestamp) {
  if (pendingRichResolve !== null) {
    const resolve = pendingRichResolve;
    pendingRichResolve = null;
    resolve(timestamp);
  }
}

function BenchApp() {
  const [headerText, setHeaderText] = useState("DOM Ops Benchmark");
  const [parentTick, setParentTickState] = useState(0);
  const [urgentInput, setUrgentInputState] = useState("");
  const [rows, setRowsState] = useState([]);
  const [deepDepth, setDeepDepth] = useState(0);
  const [richOpen, setRichOpen] = useState(false);
  const [richItems, setRichItems] = useState([]);

  useLayoutEffect(() => {
    globalThis.__DOM_OPS_APP__ = Object.freeze({
      framework: FRAMEWORK_ID,
      getRoot: () => document,
      setRows(nextRows) {
        flushSync(() => {
          setRowsState(nextRows);
        });
      },
      setParentTick(tick, nextHeader) {
        flushSync(() => {
          setParentTickState(tick);
          setHeaderText(nextHeader);
        });
      },
      setUrgentInput(text) {
        flushSync(() => {
          setUrgentInputState(text);
        });
      },
      mountDeepTree(depth) {
        flushSync(() => {
          setDeepDepth(depth);
        });
      },
      updateDeepLeaf(value) {
        if (setLeafValueExternal === null) {
          throw new Error("React DeepLeaf is not mounted");
        }
        flushSync(() => {
          setLeafValueExternal(value);
        });
      },
      unmountDeepTree() {
        flushSync(() => {
          setDeepDepth(0);
        });
      },
      openRichView(items) {
        return new Promise((resolve) => {
          pendingRichResolve = resolve;
          startTransition(() => {
            setRichItems(items);
            setRichOpen(true);
          });
        });
      },
      closeRichView() {
        pendingRichResolve = null;
        flushSync(() => {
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
        <RichView
          open={richOpen}
          items={richItems}
          onCommitted={handleRichCommitted}
        />
      </section>
    </div>
  );
}

const root = createRoot(document.getElementById("bench-root"));
flushSync(() => {
  root.render(<BenchApp />);
});
