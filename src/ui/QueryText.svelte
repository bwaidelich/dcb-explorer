<script lang="ts">
  import { tokenize } from '../queries/text';

  let { text }: { text: string } = $props();
</script>

{#each tokenize(text) as { kind, start, end } (start)}<span class="token {kind}">{text.slice(start, end)}</span>{/each}
