import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FormState } from './actions';

const requestOtp = vi.fn(async (): Promise<FormState> => ({}));
vi.mock('./actions', () => ({ requestOtp }));

const { PhoneForm } = await import('./PhoneForm');

describe('PhoneForm', () => {
  beforeEach(() => requestOtp.mockReset().mockResolvedValue({}));

  it('keeps the button usable from the start, with the hint tied to the field', () => {
    render(<PhoneForm />);
    expect(screen.getByRole('button', { name: 'Send me a code' })).toBeEnabled();
    expect(screen.getByLabelText('Phone number')).toHaveAccessibleDescription(
      'Ghana numbers only. Starts 0 or +233.',
    );
  });

  it('ties an error to the field and leaves the button usable', async () => {
    requestOtp.mockResolvedValue({ field: 'phone', error: 'Check the number.' });
    render(<PhoneForm />);
    await userEvent.click(screen.getByRole('button', { name: 'Send me a code' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Check the number.');
    expect(screen.getByLabelText('Phone number')).toHaveAccessibleDescription('Check the number.');
    expect(screen.getByLabelText('Phone number')).toBeInvalid();
    expect(screen.getByRole('button', { name: 'Send me a code' })).toBeEnabled();
  });
});
