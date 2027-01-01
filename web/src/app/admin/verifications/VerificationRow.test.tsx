import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Verification } from '@/lib/api/client';

const getIdImageUrl = vi.fn();
vi.mock('./actions', () => ({
  decideVerification: vi.fn(),
  getIdImageUrl: (...a: unknown[]) => getIdImageUrl(...a),
}));

const { VerificationRow } = await import('./VerificationRow');

const item: Verification = {
  id: 'v1',
  user_id: '0f8b1a24-6c3e-4f2a-9d17-5b2c8e4a1d33',
  id_type: 'ghana_card',
  status: 'pending',
  has_image: true,
  created_at: '2026-12-12T08:00:00Z',
};

describe('VerificationRow', () => {
  it('asks for the ID photo only when the reviewer does', async () => {
    getIdImageUrl.mockResolvedValue({ url: 'http://example.com/signed' });
    render(<VerificationRow item={item} />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(getIdImageUrl).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'View ID photo' }));
    expect(
      await screen.findByRole('img', { name: 'Submitted Ghana Card for review' }),
    ).toHaveAttribute('src', 'http://example.com/signed');
    expect(getIdImageUrl).toHaveBeenCalledExactlyOnceWith('v1');
  });

  it('asks for a reason before a rejection', async () => {
    render(<VerificationRow item={item} />);
    await userEvent.click(screen.getByRole('button', { name: 'Reject…' }));
    expect(screen.getByLabelText('Why is this being rejected?')).toBeRequired();
    expect(screen.getByRole('button', { name: 'Confirm rejection' })).toBeInTheDocument();
  });

  it('offers no decision on an ID that already has one', () => {
    render(<VerificationRow item={{ ...item, status: 'rejected', reason: 'Too blurry' }} />);
    expect(screen.getByText('Too blurry')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reject…' })).toBeNull();
  });
});
