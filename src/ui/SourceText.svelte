<script lang="ts">
  import { SOURCE_KEYWORDS } from 'virtual:playground';

  let { text }: { text: string } = $props();

  const keywords = new Set(SOURCE_KEYWORDS);
  const TOKEN = /(\/\/.*)|("(?:[^"\\\n]|\\.)*"?)|(@[\p{L}_]+)|(\p{Lu}[\p{L}\p{M}\p{Nd}_]*)|([\p{L}_][\p{L}\p{M}\p{Nd}_]*)|([^\p{L}_@"/]+|.)/gu;
  let tokens = $derived(
    [...text.matchAll(TOKEN)].map(([source, comment, string, annotation, type, word]) => ({
      source,
      kind: comment ? 'comment' : string ? 'string' : annotation ? 'or' : type ? 'type' : word && keywords.has(word) ? 'or' : '',
    })),
  );
</script>

{#each tokens as { source, kind }}<span class="token {kind}">{source}</span>{/each}
