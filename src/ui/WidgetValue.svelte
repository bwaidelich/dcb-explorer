<script lang="ts">
  import { DEFAULT_GOAL, nameOf, type Display } from '../dashboard/display';
  import { countsOf } from '../dashboard/summary';
  import type { Widget } from '../dashboard/widget.svelte';
  import Age from './Age.svelte';
  import { amount, shown } from './value';
  import WidgetBars from './WidgetBars.svelte';
  import WidgetDays from './WidgetDays.svelte';
  import WidgetDistribution from './WidgetDistribution.svelte';
  import WidgetLine from './WidgetLine.svelte';
  import WidgetShare from './WidgetShare.svelte';
  import WidgetTable from './WidgetTable.svelte';
  import WidgetTotal from './WidgetTotal.svelte';
  import WidgetTrends from './WidgetTrends.svelte';

  let { widget, display }: { widget: Widget; display: Display } = $props();

  const MAX_ELEMENTS = 14;
  const FEW = 8;
  const MORE = 50;
  const MAX_JSON = 20_000;
  let limit = $state(FEW);

  let projection = $derived(widget.projection!);
  let names = $derived(projection.parameters.map(({ type }) => type).join(' and '));
  let rows = $derived(widget.rows.map(({ key, value }) => ({ name: nameOf(key), value })));
  let amounts = $derived(rows.flatMap(({ name, value }) => (amount(value) === null ? [] : [{ name, amount: amount(value)! }])));
  /** Of a projection without tags. */
  let value = $derived(widget.rows[0]?.value);
  let list = $derived(Array.isArray(value) ? (value as unknown[]) : []);
  let goal = $derived(display.goal ?? DEFAULT_GOAL);
  let reached = $derived(typeof value === 'number' ? value / goal : 0);
  let json = $derived(JSON.stringify(projection.grouped ? Object.fromEntries(rows.map(({ name, value }) => [name, value])) : (value ?? null), null, 2));

  let line = $derived.by(() => {
    const [low, high] = [Math.min(...widget.history), Math.max(...widget.history)];
    const step = 100 / Math.max(widget.history.length - 1, 1);
    return widget.history.map((value, index) => `${(index * step).toFixed(2)},${(30 - ((value - low) / (high - low || 1)) * 28).toFixed(2)}`).join(' ');
  });

  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  const isDate = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));

  /** The declared fields, or else those that the records have. */
  function fieldsOf(records: unknown[]): string[] {
    const { fields } = projection.value;
    return fields.length > 0 ? fields : [...new Set(records.filter(isRecord).flatMap(Object.keys))];
  }
  const cellsOf = (record: unknown, fields: string[]): unknown[] => fields.map((field) => (isRecord(record) ? record[field] : undefined));
</script>

{#snippet single(value: unknown)}
  <div class={['big', { text: typeof value !== 'number' }]}>{shown(value)}</div>
{/snippet}

{#snippet more(length: number)}
  {#if length > limit}
    <button type="button" class="btn ghost more" onclick={() => (limit += MORE)}>Show more of {length.toLocaleString()}</button>
  {/if}
{/snippet}

{#if projection.grouped && rows.length === 0}
  {#if widget.phase === 'live'}
    <p class="muted">No event with a tag for {names} yet. If its tags look different, declare them above the projection: <code>@tagSchema("course:{'{value}'}") tag type CourseId = string</code></p>
  {/if}
{:else if display.type === 'json'}
  <pre class="json">{json.length > MAX_JSON ? `${json.slice(0, MAX_JSON)}…` : json}</pre>
{:else if display.type === 'bars'}
  <WidgetBars rows={amounts} {names} />
{:else if display.type === 'groups'}
  <WidgetBars rows={countsOf(rows.map(({ value }) => shown(value)))} names="value" />
{:else if display.type === 'total'}
  <WidgetTotal amounts={amounts.map(({ amount }) => amount)} {names} />
{:else if display.type === 'share'}
  <WidgetShare rows={amounts} />
{:else if display.type === 'distribution'}
  <WidgetDistribution amounts={amounts.map(({ amount }) => amount)} {names} />
{:else if display.type === 'trends'}
  <WidgetTrends rows={widget.rows.map(({ key, value, course = [] }) => ({ name: nameOf(key), value, course }))} {names} />
{:else if display.type === 'one'}
  {const found = $derived(rows.find(({ name }) => name === display.tag))}
  {#if display.tag}<div class="chips"><span class="chip mono">{display.tag}</span></div>{/if}
  {#if found}
    {@render single(found.value)}
  {:else}
    <p class="muted">{display.tag ? 'No event with this tag yet.' : `Edit the widget to choose a ${names}.`}</p>
  {/if}
{:else if display.type === 'table'}
  {#if projection.grouped}
    {const record = $derived(projection.value.kind === 'record' && !projection.value.list)}
    {const fields = $derived(record ? fieldsOf(rows.map(({ value }) => value)) : [])}
    <WidgetTable
      columns={[...projection.parameters.map(({ type }) => type), ...(record ? fields : ['Value'])]}
      rows={widget.rows.map(({ key, value }) => [...key, ...(record ? cellsOf(value, fields) : [value])]).reverse()}
    />
  {:else if list.length === 0}
    <p class="muted">The list is empty.</p>
  {:else}
    {const fields = $derived(fieldsOf(list))}
    <WidgetTable columns={fields} rows={list.map((record) => cellsOf(record, fields)).reverse()} />
  {/if}
{:else if display.type === 'count' || display.type === 'items'}
  <div class="big">{list.length.toLocaleString()}</div>
  {#if display.type === 'items'}
    <div class="chips">
      {#each list.slice(-MAX_ELEMENTS) as element}<span class="chip">{shown(element)}</span>{/each}
      {#if list.length > MAX_ELEMENTS}<span class="muted">and {(list.length - MAX_ELEMENTS).toLocaleString()} before</span>{/if}
    </div>
  {/if}
{:else if display.type === 'list'}
  {#if list.length === 0}<p class="muted">The list is empty.</p>{/if}
  <ul class="elements">
    {#each list.toReversed().slice(0, limit) as element}<li>{shown(element)}</li>{/each}
  </ul>
  {@render more(list.length)}
{:else if display.type === 'fields' && isRecord(value)}
  <dl class="fields">
    {#each fieldsOf([value]) as field (field)}<dt>{field}</dt><dd>{shown(value[field])}</dd>{/each}
  </dl>
{:else if display.type === 'yes-no' && typeof value === 'boolean'}
  <div class="big text yes-no">
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" class={{ yes: value }}>
      <circle cx="13" cy="13" r="12" /><path d={value ? 'M7.5 13.5 l4 4 l7.5 -8.5' : 'M8.5 8.5 l9 9 M17.5 8.5 l-9 9'} />
    </svg>
    {shown(value)}
  </div>
{:else if display.type === 'line' && widget.course.length > 0}
  <WidgetLine points={widget.course} />
{:else if display.type === 'per-day' && widget.days.length > 0}
  <WidgetDays days={widget.days} />
{:else if display.type === 'per-day' && widget.recent.length > 0}
  <p class="muted">This store does not say when it recorded an event, so the changes belong to no day.</p>
{:else if display.type === 'recent' && widget.recent.length > 0}
  <ol class="elements latest">
    {#each widget.recent.toReversed().slice(0, limit) as [value, at]}
      <li><span>{shown(value)}</span>{#if at !== null}<span class="muted"><Age at={new Date(at).toISOString()} /></span>{/if}</li>
    {/each}
  </ol>
  {@render more(widget.recent.length)}
{:else if display.type === 'date' && isDate(value)}
  <div class="big text"><Age at={value} /></div>
  <div class="muted">{new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</div>
{:else if display.type === 'goal' && typeof value === 'number'}
  <div class="big">{shown(value)} <small>of {goal.toLocaleString()}</small></div>
  <div class="goal" role="img" aria-label="{Math.round(reached * 100)} percent of the goal"><div style:width="{Math.min(Math.max(reached, 0), 1) * 100}%"></div></div>
  <div class="muted">{Math.round(reached * 100).toLocaleString()} % of the goal</div>
{:else}
  {@render single(value)}
  {#if display.type === 'trend' && widget.history.length > 1}
    <svg class="spark" viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-label="The last {widget.history.length} changes">
      <polygon points="0,32 {line} 100,32" /><polyline points={line} />
    </svg>
  {/if}
{/if}
