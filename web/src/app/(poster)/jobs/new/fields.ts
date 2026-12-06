/**
 * Field options for the post-a-job form.
 *
 * Deliberately NOT in `actions.ts`: a module marked `'use server'` may only
 * export async functions. A non-function export from it arrives on the client
 * as something that is not what you exported — here, an array that was not an
 * array, which only surfaced at prerender time.
 */

import type { components } from '@/lib/api/schema';

export type Category = components['schemas']['Category'];
export type PayUnit = components['schemas']['PayUnit'];

export const CATEGORIES: Category[] = [
  'hospitality',
  'events',
  'retail',
  'cleaning',
  'moving',
  'errands',
  'stocktaking',
  'other',
];

export const PAY_UNITS: PayUnit[] = ['hour', 'shift', 'task'];

/** Worded the way a chop bar owner or shop keeper would describe the work. */
export const CATEGORY_LABELS: Record<Category, string> = {
  hospitality: 'Restaurant / bar / chop bar',
  events: 'Events',
  retail: 'Shop / retail',
  cleaning: 'Cleaning',
  moving: 'Moving / loading',
  errands: 'Errands',
  stocktaking: 'Stocktaking',
  other: 'Something else',
};

export const UNIT_LABELS: Record<PayUnit, string> = {
  hour: 'per hour',
  shift: 'per shift',
  task: 'for the whole task',
};
