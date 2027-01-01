import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Applicant } from '@/lib/api/client';

const acceptApplicant = vi.fn();
const rejectApplicant = vi.fn();
vi.mock('./actions', () => ({
  acceptApplicant: (...a: unknown[]) => acceptApplicant(...a),
  rejectApplicant: (...a: unknown[]) => rejectApplicant(...a),
}));

const { ApplicantRow } = await import('./ApplicantRow');

function applicant(over: Partial<Applicant> = {}): Applicant {
  return {
    application_id: 'app-1',
    worker_id: 'w-1',
    name: 'Esi Owusu',
    status: 'pending',
    verification_tier: 'id_verified',
    rating_avg: 4.8,
    jobs_completed: 1,
    message: 'Available all evening.',
    ...over,
  };
}

const row = (over: Partial<Applicant> = {}, isFull = false) =>
  render(
    <ul>
      <ApplicantRow applicant={applicant(over)} jobId="job-1" isFull={isFull} />
    </ul>,
  );
const button = (name: string) => screen.queryByRole('button', { name });

describe('ApplicantRow', () => {
  beforeEach(() => vi.resetAllMocks());

  it('shows what a poster needs to choose a worker', () => {
    row();
    for (const text of ['Esi Owusu', 'Identity verified', 'Rated 4.8 out of 5', '1 job done']) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getByText(/Available all evening/)).toBeInTheDocument();
  });

  it('accepts with the same fields as before, then follows the answer', async () => {
    acceptApplicant.mockResolvedValue({ ok: 'Esi Owusu is confirmed.' });
    row();
    await userEvent.click(button('Accept')!);

    expect(await screen.findByRole('status')).toHaveTextContent('is confirmed');
    const sent = acceptApplicant.mock.calls[0]?.[1] as FormData;
    expect(Object.fromEntries(sent)).toEqual({
      application_id: 'app-1',
      job_id: 'job-1',
      name: 'Esi Owusu',
    });
    expect(screen.getByText('Accepted')).toBeInTheDocument();
    expect(button('Accept')).toBeNull();
    expect(button('Decline')).toBeNull();
  });

  it('keeps both buttons when the server refuses', async () => {
    acceptApplicant.mockResolvedValue({ error: 'All slots are filled.' });
    row();
    await userEvent.click(button('Accept')!);
    expect(await screen.findByRole('alert')).toHaveTextContent('All slots are filled.');
    expect(button('Accept')).toBeEnabled();
    expect(button('Decline')).toBeEnabled();
  });

  it('says the places are filled instead of offering Accept, and can still decline', () => {
    row({}, true);
    expect(screen.getByText(/All places are filled/)).toBeInTheDocument();
    expect(button('Accept')).toBeNull();
    expect(button('Decline')).toBeInTheDocument();
  });

  it.each([
    ['accepted', 'Accepted'],
    ['rejected', 'Declined'],
    ['withdrawn', 'Withdrawn'],
  ] as const)('an application that is %s reads "%s" and has no buttons', (status, text) => {
    row({ status }, true);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/All places are filled/)).toBeNull();
  });
});
