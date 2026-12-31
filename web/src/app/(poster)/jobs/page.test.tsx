import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const GET = vi.fn();
vi.mock('@/lib/api/server', () => ({ authedApi: async () => ({ GET }) }));
vi.mock('./actions', () => ({ loadJobs: vi.fn() }));

const { default: JobsPage } = await import('./page');

const job = {
  id: 'j1',
  title: 'Weekend waiter',
  category: 'hospitality',
  pay_amount_pesewas: 8000,
  pay_unit: 'shift',
  area: 'Adum',
  starts_at: '2099-12-12T08:00:00Z',
  slots_remaining: 3,
};
const show = async (data: unknown) => {
  GET.mockResolvedValue({ data, response: { status: 200 } });
  render(await JobsPage());
};

describe('My jobs', () => {
  it('counts the places still open when the whole list is here', async () => {
    await show({ items: [job, { ...job, id: 'j2', slots_remaining: 1 }], next_cursor: null });
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('across 2 jobs')).toBeInTheDocument();
  });

  it('gives no count when there are more pages, because it would be wrong', async () => {
    await show({ items: [job], next_cursor: 'c1' });
    expect(screen.getByText('Need a worker?')).toBeInTheDocument();
    expect(screen.queryByText('Places still open')).toBeNull();
    expect(screen.getByRole('button', { name: 'Load more' })).toBeInTheDocument();
  });

  it('asks for the first job once, not twice, when there are none', async () => {
    await show({ items: [], next_cursor: null });
    expect(screen.getAllByRole('link', { name: 'Post a job' })).toHaveLength(1);
  });
});
