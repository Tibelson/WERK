import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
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

describe('JobsTable', () => {
  it('renders the empty state with a way forward, not a blank table', () => {
    render(<JobsTable jobs={[]} />);
    expect(screen.getByText('No jobs yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /post a job/i })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('renders a real table with scoped headers so screen readers can navigate it', () => {
    render(<JobsTable jobs={[job()]} />);
    const table = screen.getByRole('table');
    expect(table).toBeInTheDocument();
    for (const header of ['Job', 'Pay', 'Where', 'Starts', 'Slots']) {
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
    // The job title is the row header, which is what links the row together.
    expect(screen.getByRole('rowheader')).toHaveTextContent('Weekend waiter');
  });

  it('shows pay visually and spoken, never only the punctuated form', () => {
    render(<JobsTable jobs={[job({ pay_amount_pesewas: 8050, pay_unit: 'hour' })]} />);
    expect(screen.getByText('GHS 80.50/hr')).toBeInTheDocument();
    expect(screen.getByText('80 Ghana cedis and 50 pesewas per hour')).toBeInTheDocument();
  });

  it('states remaining slots in words as well as the badge, not colour alone', () => {
    render(<JobsTable jobs={[job({ slots_remaining: 1 })]} />);
    expect(screen.getByText('1 left')).toBeInTheDocument();
    expect(screen.getByText('1 slot still open')).toBeInTheDocument();
  });

  it('says Filled when no slots remain', () => {
    render(<JobsTable jobs={[job({ slots_remaining: 0 })]} />);
    expect(screen.getByText('Filled')).toBeInTheDocument();
    expect(screen.getByText('All slots filled')).toBeInTheDocument();
  });

  it('renders no images in rows, whatever the data says', () => {
    const { container } = render(<JobsTable jobs={[job(), job({ id: 'b' })]} />);
    // Hard rule: list rows carry no images (rules/web.md, performance-budget).
    expect(container.querySelectorAll('img')).toHaveLength(0);
  });

  it('formats the start time in Ghana time, stable between server and client', () => {
    render(<JobsTable jobs={[job({ starts_at: '2026-12-12T08:00:00Z' })]} />);
    // Africa/Accra is UTC+0, so 08:00Z renders as 08:00.
    expect(screen.getByText(/Sat 12 Dec, 08:00/)).toBeInTheDocument();
  });

  it('links each job to its detail page', () => {
    render(<JobsTable jobs={[job()]} />);
    expect(screen.getByRole('link', { name: 'Weekend waiter' })).toHaveAttribute(
      'href',
      '/jobs/0f8b1a24-6c3e-4f2a-9d17-5b2c8e4a1d33',
    );
  });
});
