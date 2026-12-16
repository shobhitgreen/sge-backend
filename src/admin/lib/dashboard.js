import { useEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import { useAdminQuery } from './admin-query.js';

/** Home refreshes while it is open and the tab is visible; TanStack Query pauses the interval for hidden tabs. */
export const livePollMs = 20_000;

export const dashboardRanges = [
  { id: 'today', label: 'Today', previous: 'yesterday at this time' },
  { id: '7d', label: '7 days', previous: 'the 7 days before' },
  { id: '30d', label: '30 days', previous: 'the 30 days before' },
];

/** @param {string} path @param {{ enabled?: boolean }} [options] */
export function useLiveQuery(path, { enabled = true } = {}) {
  return useAdminQuery(path, { enabled, staleTime: livePollMs / 2, refetchInterval: livePollMs, placeholderData: (previous) => previous });
}

const compactRupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });
const wholeRupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const wholeNumber = new Intl.NumberFormat('en-IN');

/** Such as "₹1.2L" for chart axes. @param {number} paise */
export const compactPaise = (paise) => compactRupees.format(paise / 100);
/** Such as "₹12,450" for totals. @param {number} paise */
export const wholePaise = (paise) => wholeRupees.format(Math.round(paise / 100));
/** @param {number} value */
export const formatCount = (value) => wholeNumber.format(value);

const hourLabel = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hour12: true, timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const longDayLabel = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * Buckets arrive as India-time wall clock strings such as "2026-12-15T14:00". Reading and formatting them as UTC
 * keeps the hour and day the server meant, whatever this computer's time zone is.
 * @param {string} bucket @param {'today' | '7d' | '30d'} range @param {boolean} [long]
 */
export function bucketLabel(bucket, range, long = false) {
  const date = new Date(bucket + ':00Z');
  if (range === 'today') return hourLabel.format(date);
  return (long ? longDayLabel : dayLabel).format(date);
}

const relative = new Intl.RelativeTimeFormat('en-IN', { numeric: 'auto' });
/** Such as "3 min ago" or "2 days ago". @param {string | number | Date} value @param {number} now */
export function timeAgo(value, now) {
  const seconds = Math.round((new Date(value).getTime() - now) / 1000);
  const units = /** @type {const} */ ([['day', 86_400], ['hour', 3_600], ['minute', 60]]);
  for (const [unit, size] of units) if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  return Math.abs(seconds) < 10 ? 'just now' : relative.format(seconds, 'second');
}

/** Such as "2 h 5 min"; null when there is no measurement. @param {number | null} minutes */
export function duration(minutes) {
  if (minutes == null) return null;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
  return `${Math.round(hours / 24)} days`;
}

/** The current time, refreshed on an interval so relative labels stay accurate. @param {number} [everyMs] */
export function useNow(everyMs = 15_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/** Animates from the last shown value to the new one; jumps straight there when reduced motion is preferred. @param {number} value */
export function useCountUp(value) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  const from = useRef(reduce ? value : 0);
  useEffect(() => {
    if (reduce) {
      from.current = value;
      setShown(value);
      return undefined;
    }
    const controls = animate(from.current, value, {
      duration: 0.9, ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => { from.current = latest; setShown(latest); },
    });
    return () => controls.stop();
  }, [value, reduce]);
  return shown;
}
