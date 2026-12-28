/** A value of a projection as text. */
export function shown(value: unknown): string {
  if (value === null || value === undefined) return '–';
  if (typeof value === 'number') return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** What a bar can show: a number, or how long a list is. */
export const amount = (value: unknown): number | null => (typeof value === 'number' ? value : Array.isArray(value) ? value.length : null);
