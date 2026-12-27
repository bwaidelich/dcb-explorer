<script lang="ts">
  import { age, now } from '../age';

  let { at }: { at: string } = $props();
  let date = $derived(new Date(at));
</script>

{#if Number.isNaN(date.getTime())}{at}{:else}<time datetime={at} title={date.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'medium' })}>{age(date.getTime(), now())}</time>{/if}
