import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const rateWorker = vi.fn();
vi.mock('./actions', () => ({ rateWorker: (...a: unknown[]) => rateWorker(...a) }));

const { RatingForm } = await import('./RatingForm');

describe('RatingForm', () => {
  it('offers five stars as labelled radio buttons, each read out with its meaning', () => {
    render(<RatingForm agreementId="a1" idempotencyKey="k1" />);
    const group = screen.getByRole('group', { name: 'How did the worker do?' });
    expect(group).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    expect(screen.getByRole('radio', { name: '5 stars: Excellent' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '1 star: Poor' })).toBeInTheDocument();
  });

  it('submits the chosen stars with the key minted at render, then thanks the poster', async () => {
    rateWorker.mockResolvedValue({ ok: 'Thank you. Your rating is recorded.' });
    render(<RatingForm agreementId="a1" idempotencyKey="k1" />);

    await userEvent.click(screen.getByRole('radio', { name: '4 stars: Good' }));
    await userEvent.type(screen.getByLabelText('Comment (optional)'), 'On time');
    await userEvent.click(screen.getByRole('button', { name: 'Send rating' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Your rating is recorded');
    const sent = rateWorker.mock.calls[0]?.[1] as FormData;
    expect(sent.get('stars')).toBe('4');
    expect(sent.get('comment')).toBe('On time');
    expect(sent.get('idempotency_key')).toBe('k1');
    expect(sent.get('agreement_id')).toBe('a1');
  });

  it('shows a server refusal inline and keeps the form', async () => {
    rateWorker.mockResolvedValue({ error: 'You have already left a rating.' });
    render(<RatingForm agreementId="a1" idempotencyKey="k1" />);

    await userEvent.click(screen.getByRole('radio', { name: '3 stars: Okay' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send rating' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('already left a rating');
    expect(screen.getAllByRole('radio')).toHaveLength(5);
  });
});
