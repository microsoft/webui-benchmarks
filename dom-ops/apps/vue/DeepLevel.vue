<!-- Copyright (c) Microsoft Corporation. -->
<!-- Licensed under the MIT license. -->

<script setup>
import { onUnmounted, ref } from "vue";
import DeepLevel from "./DeepLevel.vue";

const props = defineProps({
  depth: { type: Number, required: true },
  registerLeaf: { type: Function, required: true },
});

const leafValue = ref(0);

if (props.depth === 1) {
  props.registerLeaf((nextVal) => {
    leafValue.value = nextVal;
  });
  onUnmounted(() => {
    props.registerLeaf(null);
  });
}
</script>

<template>
  <div class="deep-node">
    <DeepLevel
      v-if="depth > 1"
      :depth="depth - 1"
      :register-leaf="registerLeaf"
    />
    <span v-else data-deep-leaf>{{ leafValue }}</span>
  </div>
</template>
