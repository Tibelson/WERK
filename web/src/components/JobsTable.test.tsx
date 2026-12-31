import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { JobsTable } from './JobsTable';
import type { JobCompact } from '@/lib/api/client';

function job(over: Partial<JobCompact> = {}): JobCompact {
  return {
    id: '0f8b1a24-6c3e-4f2a-9d17-5b2c8e4a1d33',
    title: 'Weekend waiter',
    category: 'hospitality',
    pay_amount_pesewas: 8000,
    pay_unit: 'shift',
    area: 'Adum',
    starts_at: '2026-12-12T08:00:00Z',
    slots_remaining: 3,
    poster_verified: true,
    short_code: 'J4821',
    ...over,
  };
}

/** The visible pay figure, whose amount and unit are styled apart. */
const pay = (text: string) => (_: string, el: Element | null) =>
  el?.getAttribute('aria-hidden') === 'true' && el.textContent === text;

/**
 * Two views render: cards for phones, a table from `sm` up. Both are in the
 * DOM and CSS picks one, so each is asserted separately — and the last test
 * checks they carry the same facts, which is what stops the phone view quietly
 * losing information.
 */
const cards = () => within(screen.getByRole('list'));
const table = () => within(screen.getByRole('table'));

describe('JobsTable', () => {
  it('renders the empty state with a way forward, not a blank table', () => {
    render(<JobsTable jobs={[]} />);
    expect(screen.getByText('No jobs yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /post a job/i })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('renders a real table with scoped headers so screen readers can navigate it', () => {
    render(<JobsTable jobs={[job()]} />);
    for (const header of ['Job', 'Pay', 'When', 'Where', 'Places left']) {
      expect(table().getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
    expect(table().getByRole('rowheader')).toHaveTextContent('Weekend waiter');
  });

  it('shows pay visually and spoken in both views', () => {
    render(<JobsTable jobs={[job({ pay_amount_pesewas: 8050, pay_unit: 'hour' })]} />);
    for (const view of [cards(), table()]) {
      expect(view.getByText(pay('GHS 80.50 / hour'))).toBeInTheDocument();
      expect(view.getByText('80 Ghana cedis and 50 pesewas per hour')).toBeInTheDocument();
    }
  });

  it('states the places left in words as well as the badge, not colour alone', () => {
    render(<JobsTable jobs={[job({ slots_remaining: 1 })]} />);
    for (const view of [cards(), table()]) {
      expect(view.getByText('1 left')).toBeInTheDocument();
      expect(view.getByText('1 place still open')).toBeInTheDocument();
    }
  });

  it('says Filled when no places remain', () => {
    render(<JobsTable jobs={[job({ slots_remaining: 0 })]} />);
    for (const view of [cards(), table()]) {
      expect(view.getByText('Filled')).toBeInTheDocument();
      expect(view.getByText('All places filled')).toBeInTheDocument();
    }
  });

  it('renders no images in either view, whatever the data says', () => {
    const { container } = render(<JobsTable jobs={[job(), job({ id: 'b' })]} />);
    expect(container.querySelectorAll('img')).toHaveLength(0);
  });

  it('formats the start time in Ghana time, stable between server and client', () => {
    render(<JobsTable jobs={[job({ starts_at: '2026-12-12T08:00:00Z' })]} />);
    // Africa/Accra is UTC+0, so 08:00Z renders as 08:00 in both views.
    expect(table().getByText(/Sat 12 Dec, 08:00/)).toBeInTheDocument();
    expect(cards().getByText(/Sat 12 Dec, 08:00/)).toBeInTheDocument();
  });

  it('links each job to its detail page from both views', () => {
    render(<JobsTable jobs={[job()]} />);
    const href = '/jobs/0f8b1a24-6c3e-4f2a-9d17-5b2c8e4a1d33';
    expect(cards().getByRole('link', { name: 'Weekend waiter' })).toHaveAttribute('href', href);
    expect(table().getByRole('link', { name: 'Weekend waiter' })).toHaveAttribute('href', href);
  });

  it('the phone view loses none of the facts the table shows', () => {
    render(<JobsTable jobs={[job()]} />);
    // Everything a poster checks at a glance must survive the narrow layout,
    // so the phone view never needs horizontal scrolling to be useful.
    for (const fact of ['Weekend waiter', pay('GHS 80.00 / shift'), 'J4821', '3 left']) {
      expect(cards().getByText(fact)).toBeInTheDocument();
    }
    for (const label of ['When', 'Where', 'Places left', 'Job code']) {
      expect(cards().getByText(label)).toBeInTheDocument();
    }
    expect(cards().getByText(/Adum/)).toBeInTheDocument();
    expect(cards().getByText(/Sat 12 Dec/)).toBeInTheDocument();
  });
});
