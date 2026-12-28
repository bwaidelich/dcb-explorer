<script lang="ts">
  import type { DisplayType } from '../dashboard/display';

  let { types, chosen, choose }: { types: DisplayType[]; chosen: DisplayType; choose: (type: DisplayType) => void } = $props();

  const DISPLAYS: Record<DisplayType, [name: string, icon: string]> = {
    trend: ['Number with trend', 'M3 6 H9 M3 16 L8 12 L12 14 L17 8'],
    number: ['Number', 'M5 15 V5 L3 7 M10 7 a3 3 0 1 1 5 2 L10 15 H16'],
    line: ['Line chart', 'M3 3 V17 H17 M5 13 L9 9 L12 11 L17 5'],
    'per-day': ['Change per day', 'M4 17 V11 M8 17 V6 M12 17 V9 M16 17 V4'],
    goal: ['Goal', 'M10 3 a7 7 0 1 1 0 14 a7 7 0 1 1 0 -14 M10 7.5 a2.5 2.5 0 1 1 0 5 a2.5 2.5 0 1 1 0 -5'],
    text: ['Text', 'M4 5 H16 M10 5 V16'],
    recent: ['Recent values', 'M4 5 H16 M4 10 H16 M4 15 H12'],
    'yes-no': ['Yes or no', 'M4 10 l4 4 l8 -9'],
    date: ['Date and age', 'M4 5 H16 V16 H4 Z M4 9 H16 M8 3 V6 M12 3 V6'],
    count: ['Count', 'M7 4 L6 16 M13 4 L12 16 M4 8 H16 M4 12 H16'],
    items: ['Count with items', 'M3 4 H9 M3 9 H8 V13 H3 Z M11 9 H17 V13 H11 Z'],
    list: ['List', 'M4 5 H5 M8 5 H16 M4 10 H5 M8 10 H16 M4 15 H5 M8 15 H16'],
    table: ['Table', 'M3 4 H17 V16 H3 Z M3 8 H17 M9 4 V16'],
    fields: ['Fields', 'M3 5 H7 M10 5 H17 M3 10 H7 M10 10 H17 M3 15 H7 M10 15 H17'],
    json: ['JSON', 'M8 3 C5 3 7 9 4 10 C7 11 5 17 8 17 M12 3 C15 3 13 9 16 10 C13 11 15 17 12 17'],
    bars: ['Bars', 'M4 5 H16 M4 10 H12 M4 15 H8'],
    total: ['Total', 'M15 5 H5 L11 10 L5 15 H15'],
    share: ['Share', 'M3 8 H10 V13 H3 Z M12 8 H17 V13 H12 Z'],
    distribution: ['Distribution', 'M3 17 H17 M5 17 V13 M8.5 17 V8 M12 17 V5 M15.5 17 V11'],
    trends: ['Trend per tag', 'M3 8 L6 5 L9 6 M11 8 L14 4 L17 5 M3 16 L6 13 L9 12 M11 16 L14 14 L17 11'],
    one: ['One tag', 'M4 4 H10 L17 11 L11 17 L4 10 Z M7.5 7.5 H7.6'],
    groups: ['Count per value', 'M4 5 H16 M4 10 H8 M4 15 H6'],
  };
</script>

<div class="displays" role="group" aria-label="Show as">
  {#each types as type (type)}
    {const [name, icon] = $derived(DISPLAYS[type])}
    <button type="button" aria-pressed={type === chosen} onclick={() => choose(type)}>
      <svg width="24" height="24" viewBox="0 0 20 20" aria-hidden="true"><path d={icon} /></svg>
      {name}
    </button>
  {/each}
</div>
