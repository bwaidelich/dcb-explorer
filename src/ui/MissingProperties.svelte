<script lang="ts">
  import type { Missing } from '../dashboard/widget.svelte';

  let { missing }: { missing: Missing[] } = $props();
</script>

{#each missing as { type, path, similar } (`${type} ${path}`)}
  <p class="missing">
    No {type} event has <code>event.data.{path}</code>.{#if similar}{' '}There is <code>event.data.{similar}</code>.{/if}
  </p>
{/each}
