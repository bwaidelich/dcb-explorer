<script lang="ts">
  import type { SequencedEvent } from '../api/client';
  import { payloadOf } from '../feed/payload';

  let { event: sequenced }: { event: SequencedEvent | null } = $props();
  let payload = $derived(sequenced && payloadOf(sequenced));

  function download(bytes: Uint8Array<ArrayBuffer>, position: string): void {
    // Never with its own content type, so that the browser does not open it.
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `event-${position}.bin`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
</script>

<section class="panel detail" aria-label="Event details">
  {#if sequenced && payload}
    {const { position, recordedAt, event } = $derived(sequenced)}
    <h2><span class="chip type">{event.type}</span></h2>
    <dl>
      <dt>Position</dt><dd class="mono">{position}</dd>
      {#if recordedAt}<dt>Recorded</dt><dd>{new Date(recordedAt).toLocaleString()}</dd>{/if}
      {#if event.id}<dt>Id</dt><dd class="mono">{event.id}</dd>{/if}
      <dt>Tags</dt>
      <dd><div class="chips">{#each event.tags as tag}<span class="chip tag">{tag}</span>{:else}<span class="muted">none</span>{/each}</div></dd>
    </dl>

    <h3>Data <span class="muted">{payload.contentType}</span></h3>
    {#if payload.kind === 'binary'}
      {const { bytes } = $derived(payload)}
      <p>
        Binary data, {bytes.length.toLocaleString()} {bytes.length === 1 ? 'byte' : 'bytes'}
        <button class="btn" onclick={() => download(bytes, position)}>Download</button>
      </p>
    {:else}
      {#if payload.kind === 'text' && payload.broken}<p class="problem">This is not valid JSON, so it is shown as it is.</p>{/if}
      {#if payload.text === ''}<p class="muted">empty</p>{:else}<pre>{payload.text}</pre>{/if}
    {/if}

    {#if Object.keys(event.metadata ?? {}).length > 0}
      <h3>Metadata</h3>
      <dl>{#each Object.entries(event.metadata ?? {}) as [key, value]}<dt>{key}</dt><dd class="mono">{value}</dd>{/each}</dl>
    {/if}
  {:else}
    <p class="muted">Select an event to see its data, tags and metadata.</p>
  {/if}
</section>
