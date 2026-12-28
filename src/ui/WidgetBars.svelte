<script lang="ts">
  let { rows, names }: { rows: { name: string; amount: number }[]; names: string } = $props();

  const FEW = 8;
  const MORE = 50;
  let search = $state('');
  let limit = $state(FEW);

  let most = $derived(rows.reduce((most, { amount }) => Math.max(most, amount), 1));
  let ordered = $derived(rows.toSorted((a, b) => b.amount - a.amount));
  let found = $derived(ordered.filter(({ name }) => name.toLowerCase().includes(search.trim().toLowerCase())));
</script>

{#if rows.length > FEW}
  <input type="search" placeholder="Find one of {rows.length.toLocaleString()}" aria-label="Find a {names}" bind:value={search} oninput={() => (limit = FEW)} />
{/if}
<dl class="rows">
  {#each found.slice(0, limit) as { name, amount } (name)}
    <div>
      <dt class="mono" title={name}>{name}</dt>
      <div class="track"><div class="fill" style:width="{Math.max(0, (amount / most) * 100)}%"></div></div>
      <dd>{amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}</dd>
    </div>
  {/each}
</dl>
{#if found.length === 0}<p class="muted">{rows.length > 0 ? 'Nothing found.' : 'No value yet.'}</p>{/if}
{#if found.length > limit}
  <button type="button" class="btn ghost more" onclick={() => (limit += MORE)}>Show more of {found.length.toLocaleString()}</button>
{/if}
