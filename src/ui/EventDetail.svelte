<script lang="ts">
  import type { Position, SequencedEvent } from '../api/client';
  import { payloadOf } from '../feed/payload';
  import Age from './Age.svelte';
  import { download } from './download';

  interface Props {
    event: SequencedEvent | null;
    filterByTag: (tag: string) => void;
    readFrom: (position: Position) => void;
    /** If the details cover the list. */
    close?: () => void;
  }
  let { event: sequenced, filterByTag, readFrom, close }: Props = $props();
  const dateTime = (at: string) => (Number.isNaN(Date.parse(at)) ? at : new Date(at).toLocaleString());
  let payload = $derived(sequenced && payloadOf(sequenced));
</script>

<section class="panel detail" aria-label="Event details">
  {#if sequenced && payload}
    {const { position, recordedAt, event } = $derived(sequenced)}
    <div class="head">
      <h2><span class="chip type">{event.type}</span></h2>
      {#if close}<button class="btn" onclick={close}>Close</button>{/if}
    </div>
    <dl>
      <dt>Position</dt><dd class="mono">{position}</dd>
      {#if recordedAt}<dt>Recorded</dt><dd>{dateTime(recordedAt)} <span class="muted">(<Age at={recordedAt} />)</span></dd>{/if}
      {#if event.id}<dt>Id</dt><dd class="mono">{event.id}</dd>{/if}
      <dt>Tags</dt>
      <dd><div class="chips">{#each event.tags as tag}<button class="chip tag" title="Only events with this tag" onclick={() => filterByTag(tag)}>{tag}</button>{:else}<span class="muted">none</span>{/each}</div></dd>
    </dl>

    <h3>Data <span class="muted">{payload.contentType}</span></h3>
    {#if payload.kind === 'binary'}
      {const { bytes } = $derived(payload)}
      <p>
        Binary data, {bytes.length.toLocaleString()} {bytes.length === 1 ? 'byte' : 'bytes'}
        <button class="btn" onclick={() => download(bytes, `event-${position}.bin`)}>Download</button>
      </p>
    {:else}
      {#if payload.kind === 'text' && payload.broken}<p class="problem">This is not valid JSON, so it is shown as it is.</p>{/if}
      {#if payload.text === ''}<p class="muted">empty</p>{:else}<pre>{payload.text}</pre>{/if}
    {/if}

    {#if Object.keys(event.metadata ?? {}).length > 0}
      <h3>Metadata</h3>
      <dl>{#each Object.entries(event.metadata ?? {}) as [key, value]}<dt>{key}</dt><dd class="mono">{value}</dd>{/each}</dl>
    {/if}
    <button class="btn from-here" onclick={() => readFrom(position)}>List events from here</button>
  {:else}
    <p class="muted">Select an event to see its data, tags and metadata.</p>
  {/if}
</section>
