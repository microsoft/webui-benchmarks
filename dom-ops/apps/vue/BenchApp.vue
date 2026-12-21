<!-- Copyright (c) Microsoft Corporation. -->
<!-- Licensed under the MIT license. -->

<script setup>
import { nextTick, onMounted, ref, shallowRef } from "vue";
import DeepLevel from "./DeepLevel.vue";
import RowList from "./RowList.vue";
import { installDriver } from "../../shared/driver.mjs";

const headerText = ref("DOM Ops Benchmark");
const parentTick = ref(0);
const urgentInput = ref("");
const rows = shallowRef([]);
const deepDepth = ref(0);
const richOpen = ref(false);
const richItems = shallowRef([]);

let setLeafValue = null;

function registerLeaf(fn) {
  setLeafValue = fn;
}

onMounted(() => {
  globalThis.__DOM_OPS_APP__ = Object.freeze({
    framework: "vue",
    getRoot: () => document,
    setRows(nextRows) {
      rows.value = nextRows;
      return nextTick();
    },
    setParentTick(tick, nextHeader) {
      parentTick.value = tick;
      headerText.value = nextHeader;
      return nextTick();
    },
    setUrgentInput(text) {
      urgentInput.value = text;
      return nextTick();
    },
    mountDeepTree(depth) {
      deepDepth.value = depth;
      return nextTick();
    },
    updateDeepLeaf(value) {
      if (setLeafValue === null) {
        throw new Error("Vue DeepLeaf is not mounted");
      }
      setLeafValue(value);
      return nextTick();
    },
    unmountDeepTree() {
      deepDepth.value = 0;
      return nextTick();
    },
    async openRichView(items) {
      richItems.value = items;
      richOpen.value = true;
      await nextTick();
      return performance.now();
    },
    closeRichView() {
      richOpen.value = false;
      richItems.value = [];
      return nextTick();
    },
  });
  installDriver();
  globalThis.__DOM_OPS_READY__ = true;
});
</script>

<template>
  <div class="bench-surface" data-bench-surface>
    <header class="bench-header">
      <h1 class="bench-title" data-bench-title>{{ headerText }}</h1>
      <span class="bench-tick" data-bench-tick>{{ parentTick }}</span>
      <span class="bench-urgent" data-bench-urgent>{{ urgentInput }}</span>
    </header>

    <table class="bench-table">
      <RowList :rows="rows" />
    </table>

    <section class="bench-deep" data-bench-deep>
      <DeepLevel
        v-if="deepDepth > 0"
        :depth="deepDepth"
        :register-leaf="registerLeaf"
      />
    </section>

    <section class="bench-rich" data-bench-rich>
      <template v-if="richOpen">
        <article
          v-for="item in richItems"
          :key="item.id"
          class="rich-card"
          :data-rich-id="item.id"
        >
          <header class="rich-head">
            <h3 class="rich-title">{{ item.title }}</h3>
            <span class="rich-badge">{{ item.category }}</span>
          </header>
          <p class="rich-summary">{{ item.summary }}</p>
          <footer class="rich-meta">
            <span>{{ item.metricA }}</span>
            <span>{{ item.metricB }}</span>
            <span>{{ item.metricC }}</span>
          </footer>
        </article>
      </template>
    </section>
  </div>
</template>
