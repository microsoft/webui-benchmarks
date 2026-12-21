<!-- Copyright (c) Microsoft Corporation. -->
<!-- Licensed under the MIT license. -->

<script>
  import { flushSync, onMount } from "svelte";
  import DeepLevel from "./DeepLevel.svelte";
  import { installDriver } from "../../shared/driver.mjs";

  let headerText = $state("DOM Ops Benchmark");
  let parentTick = $state(0);
  let urgentInput = $state("");
  let rows = $state.raw([]);
  let deepDepth = $state(0);
  let richOpen = $state(false);
  let richItems = $state.raw([]);

  let setLeafValue = null;

  function registerLeaf(fn) {
    setLeafValue = fn;
  }

  onMount(() => {
    globalThis.__DOM_OPS_APP__ = Object.freeze({
      framework: "svelte",
      getRoot: () => document,
      setRows(nextRows) {
        flushSync(() => {
          rows = nextRows;
        });
      },
      setParentTick(tick, nextHeader) {
        flushSync(() => {
          parentTick = tick;
          headerText = nextHeader;
        });
      },
      setUrgentInput(text) {
        flushSync(() => {
          urgentInput = text;
        });
      },
      mountDeepTree(depth) {
        flushSync(() => {
          deepDepth = depth;
        });
      },
      updateDeepLeaf(value) {
        if (setLeafValue === null) {
          throw new Error("Svelte DeepLeaf is not mounted");
        }
        flushSync(() => {
          setLeafValue(value);
        });
      },
      unmountDeepTree() {
        flushSync(() => {
          deepDepth = 0;
        });
      },
      openRichView(items) {
        flushSync(() => {
          richItems = items;
          richOpen = true;
        });
        return Promise.resolve(performance.now());
      },
      closeRichView() {
        flushSync(() => {
          richOpen = false;
          richItems = [];
        });
      },
    });
    installDriver();
    globalThis.__DOM_OPS_READY__ = true;
  });
</script>

<div class="bench-surface" data-bench-surface>
  <header class="bench-header">
    <h1 class="bench-title" data-bench-title>{headerText}</h1>
    <span class="bench-tick" data-bench-tick>{parentTick}</span>
    <span class="bench-urgent" data-bench-urgent>{urgentInput}</span>
  </header>

  <table class="bench-table">
    <tbody data-bench-list>
      {#each rows as row (row.id)}
        <tr
          class="bench-row"
          data-row-id={row.id}
          data-selected={row.selected ? "" : null}
        >
          <td class="col-id">{row.id}</td>
          <td class="col-label">
            <a class="row-link" tabindex="0">{row.label}</a>
          </td>
          <td class="col-action">
            <button type="button" class="row-remove" data-remove-id={row.id}>x</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>

  <section class="bench-deep" data-bench-deep>
    {#if deepDepth > 0}
      <DeepLevel depth={deepDepth} {registerLeaf} />
    {/if}
  </section>

  <section class="bench-rich" data-bench-rich>
    {#if richOpen}
      {#each richItems as item (item.id)}
        <article class="rich-card" data-rich-id={item.id}>
          <header class="rich-head">
            <h3 class="rich-title">{item.title}</h3>
            <span class="rich-badge">{item.category}</span>
          </header>
          <p class="rich-summary">{item.summary}</p>
          <footer class="rich-meta">
            <span>{item.metricA}</span>
            <span>{item.metricB}</span>
            <span>{item.metricC}</span>
          </footer>
        </article>
      {/each}
    {/if}
  </section>
</div>
