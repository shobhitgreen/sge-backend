import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

/**
 * A copy of `list` with the item at `index` swapped with its neighbour `offset` places away.
 * @template T
 * @param {T[]} list
 * @param {number} index
 * @param {-1 | 1} offset
 */
export function moved(list, index, offset) {
  const next = [...list];
  [next[index], next[index + offset]] = [next[index + offset], next[index]];
  return next;
}
