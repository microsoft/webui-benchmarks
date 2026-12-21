<!-- Copyright (c) Microsoft Corporation. -->
<!-- Licensed under the MIT license. -->

<script setup>
defineProps({
  rows: { type: Array, required: true },
});
</script>

<template>
  <tbody data-bench-list>
    <tr
      v-for="row in rows"
      :key="row.id"
      class="bench-row"
      :data-row-id="row.id"
      :data-selected="row.selected ? '' : null"
    >
      <td class="col-id">{{ row.id }}</td>
      <td class="col-label">
        <a class="row-link" tabindex="0">{{ row.label }}</a>
      </td>
      <td class="col-action">
        <button type="button" class="row-remove" :data-remove-id="row.id">x</button>
      </td>
    </tr>
  </tbody>
</template>
