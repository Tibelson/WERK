import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Pay } from './Pay';

describe('Pay', () => {
  it('shows the shared format and speaks it as a sentence', () => {
    const { container } = render(<Pay pesewas={8050} unit="hour" />);
    expect(container.querySelector('[aria-hidden]')).toHaveTextContent(/^GHS 80\.50 \/ hour$/);
    expect(screen.getByText('80 Ghana cedis and 50 pesewas per hour')).toBeInTheDocument();
  });
});
