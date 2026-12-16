import { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { bucketLabel } from '@/lib/dashboard.js';

const draw = { duration: 0.9, ease: [0.22, 1, 0.36, 1] };

/** Width of an element as it resizes, so charts redraw crisply instead of stretching. */
function useWidth(fallback = 640) {
  const ref = useRef(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    if (!ref.current) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry.contentRect.width))));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** A rounded axis maximum: whole numbers for counts, with an even top so the middle tick is whole too. */
function axisMax(value, whole) {
  if (value <= 0) return whole ? 2 : 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const top = Math.ceil(value / magnitude * 2) / 2 * magnitude;
  return whole ? Math.max(2, Math.ceil(top / 2) * 2) : top;
}

/**
 * Area chart for one series over the range, with a pointer and arrow-key readout.
 * @param {{ points: { bucket: string, value: number }[], range: 'today' | '7d' | '30d', format: (value: number) => string,
 *   axisFormat?: (value: number) => string, whole?: boolean, label: string, height?: number }} props
 */
export function TrendChart({ points, range, format, axisFormat = format, whole = false, label, height = 220 }) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState(null);
  const id = useId();
  const pad = { top: 14, right: 14, bottom: 28, left: 64 };
  const innerWidth = width - pad.left - pad.right, innerHeight = height - pad.top - pad.bottom;
  const max = axisMax(Math.max(0, ...points.map(({ value }) => value)), whole);
  const x = (index) => pad.left + (points.length < 2 ? innerWidth / 2 : index * innerWidth / (points.length - 1));
  const y = (value) => pad.top + innerHeight - value / max * innerHeight;
  const line = points.map(({ value }, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(value).toFixed(1)}`).join('');
  const area = points.length ? `${line}L${x(points.length - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z` : '';
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(innerWidth / 72))));
  const shown = active == null ? null : points[active];

  function pointAt(clientX) {
    const box = ref.current.getBoundingClientRect();
    const ratio = (clientX - box.left - pad.left) / innerWidth;
    return Math.min(points.length - 1, Math.max(0, Math.round(ratio * (points.length - 1))));
  }

  function onKeyDown(event) {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    setActive((current) => Math.min(points.length - 1, Math.max(0, (current ?? (step > 0 ? -1 : points.length)) + step)));
  }

  return <figure className="relative m-0 min-w-0" aria-labelledby={id + '-title'}>
    <figcaption id={id + '-title'} className="sr-only">{label}. Use the left and right arrow keys to read each value.</figcaption>
    <div ref={ref} tabIndex={0} role="group" aria-describedby={id + '-readout'} onKeyDown={onKeyDown}
      onPointerMove={(event) => setActive(pointAt(event.clientX))} onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)}
      className="relative touch-pan-y rounded-md focus-visible:outline-offset-4">
      <svg width={width} height={height} className="block max-w-full overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id={id + '-fill'} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--cylinder)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--cylinder)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, max / 2, max].map((tick) => <g key={tick}>
          <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} stroke="var(--line)" strokeDasharray={tick ? '3 4' : undefined} />
          <text x={pad.left - 10} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted text-[11px]">{axisFormat(tick)}</text>
        </g>)}
        {points.map(({ bucket }, index) => (index % labelEvery === 0 || index === points.length - 1) && (points.length - 1 - index >= labelEvery / 2 || index === points.length - 1)
          ? <text key={bucket} x={x(index)} y={height - 8} textAnchor="middle" className="fill-muted text-[11px]">{bucketLabel(bucket, range)}</text> : null)}
        <motion.path key={'area' + label + points.length} d={area} fill={`url(#${id}-fill)`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...draw, delay: 0.3 }} />
        <motion.path key={'line' + label + points.length} d={line} fill="none" stroke="var(--cylinder)" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={draw} />
        {shown && <g>
          <line x1={x(active)} x2={x(active)} y1={pad.top} y2={y(0)} stroke="var(--line-strong)" strokeDasharray="2 3" />
          <circle cx={x(active)} cy={y(shown.value)} r="4.5" fill="var(--panel)" stroke="var(--cylinder)" strokeWidth="2.25" />
        </g>}
      </svg>
      {shown && <div className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-md border border-border bg-panel px-2.5 py-1.5 text-xs shadow-sm"
        style={{ left: Math.min(width - 70, Math.max(70, x(active))) }}>
        <p className="text-muted">{bucketLabel(shown.bucket, range, true)}</p>
        <p className="font-mono font-semibold tabular-nums">{format(shown.value)}</p>
      </div>}
    </div>
    <p id={id + '-readout'} className="sr-only" aria-live="polite">{shown ? `${bucketLabel(shown.bucket, range, true)}: ${format(shown.value)}` : ''}</p>
    <table className="sr-only">
      <caption>{label}</caption>
      <tbody>{points.map(({ bucket, value }) => <tr key={bucket}><th scope="row">{bucketLabel(bucket, range, true)}</th><td>{format(value)}</td></tr>)}</tbody>
    </table>
  </figure>;
}

/**
 * Small columns for a count per bucket.
 * @param {{ points: { bucket: string, count: number }[], range: 'today' | '7d' | '30d', label: string }} props
 */
export function MiniBars({ points, range, label }) {
  const [ref, width] = useWidth(320);
  const height = 72, gap = points.length > 14 ? 2 : 4;
  const max = Math.max(1, ...points.map(({ count }) => count));
  const bar = Math.max(2, (width - gap * (points.length - 1)) / points.length);
  return <figure className="m-0 min-w-0">
    <div ref={ref}>
      <svg width={width} height={height} className="block max-w-full" aria-hidden="true">
        {points.map(({ bucket, count }, index) => {
          const barHeight = count ? Math.max(3, count / max * (height - 4)) : 2;
          return <motion.rect key={bucket + range} x={index * (bar + gap)} width={bar} rx="2"
            fill={count ? 'var(--cylinder)' : 'var(--line)'}
            initial={{ height: 0, y: height }} animate={{ height: barHeight, y: height - barHeight }}
            transition={{ ...draw, delay: Math.min(index * 0.02, 0.4) }}>
            <title>{`${bucketLabel(bucket, range, true)}: ${count}`}</title>
          </motion.rect>;
        })}
      </svg>
    </div>
    <table className="sr-only">
      <caption>{label}</caption>
      <tbody>{points.map(({ bucket, count }) => <tr key={bucket}><th scope="row">{bucketLabel(bucket, range, true)}</th><td>{count}</td></tr>)}</tbody>
    </table>
  </figure>;
}

/**
 * Proportions of a whole, with a legend that carries the numbers.
 * @param {{ segments: { id: string, label: string, value: number, colour: string }[], total: number, centre: string, label: string }} props
 */
export function Donut({ segments, total, centre, label }) {
  const size = 148, stroke = 20, radius = (size - stroke) / 2, circumference = 2 * Math.PI * radius;
  let offset = 0;
  return <figure className="m-0 flex flex-wrap items-center gap-5">
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--line)" strokeWidth={stroke} />
        {total > 0 && segments.filter(({ value }) => value > 0).map(({ id, value, colour }) => {
          const length = value / total * circumference;
          const start = offset;
          offset += length;
          return <motion.circle key={id} cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={colour} strokeWidth={stroke}
            strokeDashoffset={-start} initial={{ strokeDasharray: `0 ${circumference}` }}
            animate={{ strokeDasharray: `${Math.max(0, length - 1.5)} ${circumference}` }} transition={draw} />;
        })}
      </svg>
      <p className="absolute inset-0 grid place-content-center text-center">
        <span className="font-mono text-2xl font-semibold tabular-nums">{total}</span>
        <span className="text-xs text-muted">{centre}</span>
      </p>
    </div>
    <figcaption className="sr-only">{label}</figcaption>
    <ul className="grid min-w-36 flex-1 gap-1.5 text-sm">
      {segments.map(({ id, label: name, value, colour }) => <li key={id} className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: colour }} aria-hidden="true" />{name}</span>
        <span className="font-mono tabular-nums text-muted">{value}<span className="sr-only"> of {total}</span>{total > 0 && <span aria-hidden="true"> · {Math.round(value / total * 100)}%</span>}</span>
      </li>)}
    </ul>
  </figure>;
}

/**
 * Horizontal bars ranked by value.
 * @param {{ rows: { id: string, label: import('react').ReactNode, value: number, display: string, detail?: string }[], tone?: string, label: string }} props
 */
export function BarList({ rows, tone = 'bg-cylinder', label }) {
  const max = Math.max(1, ...rows.map(({ value }) => value));
  return <ol className="grid min-w-0 grid-cols-1 gap-3" aria-label={label}>
    {rows.map(({ id, label: name, value, display, detail }, index) => <li key={id} className="grid min-w-0 grid-cols-1 gap-1">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 text-sm">
        <span className="min-w-0 truncate font-semibold">{name}</span>
        <span className="whitespace-nowrap font-mono tabular-nums">{display}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-background" aria-hidden="true">
        <motion.div className={cn('h-full rounded-full', tone)} initial={{ width: 0 }} animate={{ width: `${value / max * 100}%` }}
          transition={{ ...draw, delay: index * 0.06 }} />
      </div>
      {detail && <p className="text-xs text-muted">{detail}</p>}
    </li>)}
  </ol>;
}
