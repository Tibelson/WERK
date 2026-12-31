import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DRAFT_KEY, readDraft } from '@/lib/jobDraft';

vi.mock('./actions', () => ({ createJob: vi.fn(async () => ({})) }));

const { JobForm } = await import('./JobForm');

describe('JobForm offline draft', () => {
  beforeEach(() => localStorage.clear());

  it('saves what the poster types to this device and says so quietly', async () => {
    const user = userEvent.setup();
    render(<JobForm />);
    await user.type(screen.getByLabelText('Job title'), 'Weekend waiter');
    await user.type(screen.getByLabelText('Area'), 'Adum');

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Draft saved'));
    expect(readDraft(localStorage)?.values).toMatchObject({
      title: 'Weekend waiter',
      area: 'Adum',
    });
  });

  it('puts a saved draft back when the poster returns', async () => {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        id: '0f8fad5b-d9cb-469f-a165-70867728950e',
        savedAt: 1,
        values: { title: 'Usher', pay: '100', requires_verified_worker: 'on' },
      }),
    );
    render(<JobForm />);
    await waitFor(() => expect(screen.getByLabelText('Job title')).toHaveValue('Usher'));
    expect(screen.getByLabelText('Pay (GHS)')).toHaveValue('100');
    expect(screen.getByLabelText('Only accept ID-verified workers')).toBeChecked();
    expect(screen.getByRole('status')).toHaveTextContent(/draft is back/i);
    // The hidden draft id travels with the post so the server can mark it done.
    expect(document.querySelector('input[name="draft_id"]')).toHaveValue(
      '0f8fad5b-d9cb-469f-a165-70867728950e',
    );
  });
});

describe('JobForm layout', () => {
  beforeEach(() => localStorage.clear());

  it('groups the fields under What, Where and When & pay', () => {
    render(<JobForm />);
    for (const name of ['What', 'Where', 'When & pay']) {
      expect(screen.getByRole('group', { name })).toBeInTheDocument();
    }
  });

  it('asks for the kind of work and still sends it as category', () => {
    render(<JobForm />);
    expect(screen.getByLabelText('Kind of work')).toHaveAttribute('name', 'category');
  });
});
