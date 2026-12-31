import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProfileState } from './actions';

const updateProfile = vi.fn(async (): Promise<ProfileState> => ({}));
vi.mock('./actions', () => ({ updateProfile }));

const { ProfileForm } = await import('./ProfileForm');

async function save(answer: ProfileState) {
  updateProfile.mockResolvedValue(answer);
  render(<ProfileForm name="Mensah Catering" area="Adum" />);
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
}

describe('ProfileForm', () => {
  beforeEach(() => updateProfile.mockReset());

  it('says so when the changes are saved', async () => {
    await save({ ok: 'Saved.' });
    expect(await screen.findByRole('status')).toHaveTextContent('Saved.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a field error once, on its field', async () => {
    await save({ field: 'name', error: 'Enter the name.' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter the name.');
    expect(screen.getByLabelText('Name or business name')).toBeInvalid();
  });

  it('shows any other error as an alert', async () => {
    await save({ error: 'Could not save.' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save.');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
