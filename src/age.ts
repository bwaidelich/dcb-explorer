import { createSubscriber } from 'svelte/reactivity';

const UNITS: [seconds: number, name: string][] = [
  [365 * 86400, 'y'],
  [30 * 86400, 'mo'],
  [86400, 'd'],
  [3600, 'h'],
  [60, 'min'],
];

/** How long ago something happened, in its largest unit, such as "3 h ago". */
export function age(at: number, now: number): string {
  // The clocks of the store and of this device may differ, so the future is possible.
  const seconds = Math.abs(now - at) / 1000;
  const unit = UNITS.find(([size]) => seconds >= size);
  if (!unit) return 'just now';
  const text = `${Math.floor(seconds / unit[0])} ${unit[1]}`;
  return at > now ? `in ${text}` : `${text} ago`;
}

const everyTick = createSubscriber((update) => {
  const timer = setInterval(update, 15_000);
  return () => clearInterval(timer);
});

/** The current time. What reads it in a component is updated as time passes. */
export function now(): number {
  everyTick();
  return Date.now();
}
