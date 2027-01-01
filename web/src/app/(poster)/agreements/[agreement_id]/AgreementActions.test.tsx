import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('./actions', () => ({ confirmDone: vi.fn(), markPaid: vi.fn() }));

const { AgreementActions } = await import('./AgreementActions');

const show = (over: Partial<React.ComponentProps<typeof AgreementActions>> = {}) =>
  render(
    <AgreementActions
      agreementId="a1"
      alreadyConfirmed={false}
      alreadyMarkedPaid={false}
      blockedByReport={false}
      {...over}
    />,
  );

describe('AgreementActions', () => {
  it('offers done and paid as two separate actions, the work first', () => {
    show();
    expect(screen.getByRole('button', { name: 'Confirm job done' })).toHaveClass('btn-primary');
    expect(screen.getByRole('button', { name: 'I have paid the worker' })).toHaveClass(
      'btn-secondary',
    );
  });

  it('makes paying the main action once the work is confirmed', () => {
    show({ alreadyConfirmed: true });
    expect(screen.getByRole('button', { name: 'You confirmed the work' })).toBeDisabled();
    const paid = screen.getByRole('button', { name: 'I have paid the worker' });
    expect(paid).toBeEnabled();
    expect(paid).toHaveClass('btn-primary');
  });

  it('offers nothing while a report is open, and says why', () => {
    show({ blockedByReport: true });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/paused until the report/);
  });
});
