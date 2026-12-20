<!-- Copyright (c) Microsoft Corporation. -->
<!-- Licensed under the MIT license. -->

<script>
  import DeepLevel from "./DeepLevel.svelte";

  let { depth, registerLeaf } = $props();
  let leafValue = $state(0);

  $effect(() => {
    if (depth === 1) {
      registerLeaf((nextVal) => {
        leafValue = nextVal;
      });
      return () => {
        registerLeaf(null);
      };
    }
  });
</script>

<div class="deep-node">
  {#if depth > 1}
    <DeepLevel depth={depth - 1} {registerLeaf} />
  {:else}
    <span data-deep-leaf>{leafValue}</span>
  {/if}
</div>
