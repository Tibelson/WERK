import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { Avatar, initials } from './Avatar';
import { ContactCard } from './ContactCard';
import { StepTracker } from './StepTracker';
import { DetailRow, TintCard } from './TintCard';
import { Timeline } from './Timeline';

describe('StepTracker', () => {
  it('reads out each step with its state, and its date or what it waits for', () => {
    render(
      <StepTracker
        steps={[
          { title: 'Accepted', state: 'done', at: '2026-12-10T08:00:00Z' },
          { title: 'Work done', state: 'current', detail: 'You confirmed' },
          { title: 'Paid', state: 'todo' },
        ]}
      />,
    );
    const steps = within(screen.getByRole('list', { name: 'Progress' })).getAllByRole('listitem');
    expect(steps.map((li) => li.textContent)).toEqual([
      'Accepted, done, 10 Dec, 08:00',
      'Work done, next, You confirmed',
      'Paid, not yet',
    ]);
    // Only the front edge is the current step.
    expect(steps.map((li) => li.getAttribute('aria-current'))).toEqual([null, 'step', null]);
  });
});

describe('TintCard', () => {
  it('is a named section holding a real description list', () => {
    render(
      <TintCard id="details" title="Job details" footer={<p>Fixed on acceptance.</p>}>
        <DetailRow label="Where">Adum</DetailRow>
        <DetailRow label="Details" stacked>
          Bring gloves.
        </DetailRow>
      </TintCard>,
    );
    const section = screen.getByRole('region', { name: 'Job details' });
    expect(within(section).getByRole('heading', { level: 2 })).toHaveTextContent('Job details');
    expect(within(section).getAllByRole('term').map((t) => t.textContent)).toEqual([
      'Where',
      'Details',
    ]);
    expect(within(section).getAllByRole('definition').map((d) => d.textContent)).toEqual([
      'Adum',
      'Bring gloves.',
    ]);
    // Not a row, so it must sit outside the <dl>.
    expect(section.querySelector('dl')).not.toHaveTextContent('Fixed on acceptance.');
  });
});

describe('ContactCard', () => {
  it('calls the number without printing it', () => {
    const { container } = render(
      <ContactCard name="Yaw Mensah" role="Worker" phone="+233 24 123 4567" />,
    );
    expect(screen.getByRole('link', { name: 'Call Yaw Mensah' })).toHaveAttribute(
      'href',
      'tel:+233241234567',
    );
    expect(container).toHaveTextContent('Yaw Mensah');
    expect(container).toHaveTextContent('Worker');
    expect(container.textContent).not.toMatch(/\d{3}/);
  });

  it.each([undefined, null, 'Worker', 'Deleted user'])('says who it is without a name (%s)', (name) => {
    render(<ContactCard name={name} role="Worker" phone="+233241234567" />);
    expect(screen.getByRole('link', { name: 'Call the worker' })).toBeInTheDocument();
  });

  it.each([undefined, null, '', '—'])('offers no call without a number (%s)', (phone) => {
    render(<ContactCard role="Worker" phone={phone} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('No phone number to call')).toBeInTheDocument();
  });
});

describe('Avatar', () => {
  it.each([
    ['Kwesi Boateng', 'KB'],
    ['Auntie Ama Chop Bar', 'AB'],
    ['Kofi (WERK agent)', 'KA'],
    ['Esi', 'E'],
    ['  ɛsi  owusu ', 'ƐO'],
    ['', ''],
    ['123', ''],
    [undefined, ''],
    [null, ''],
    // What the API sends for someone with no name.
    ['Worker', ''],
    ['Deleted user', ''],
  ])('initials of %s are "%s"', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });

  it('shows a person, not letters, for someone with no name', () => {
    const { container } = render(<Avatar name="Worker" />);
    expect(container.querySelector('svg')).toBeInTheDocument();
    expect(container.textContent).toBe('');
  });
});

describe('Timeline', () => {
  it('lists each event with its time and day', () => {
    render(
      <Timeline
        events={[
          { at: '2026-12-10T08:00:00Z', text: 'You accepted the worker.' },
          { at: '2026-12-12T17:30:00Z', text: 'You marked the job as paid.' },
        ]}
      />,
    );
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[1]).toHaveTextContent('17:30');
    expect(items[1]).toHaveTextContent('12 Dec');
    expect(items[1]).toHaveTextContent('You marked the job as paid.');
    expect(items[1]?.querySelector('time')).toHaveAttribute('datetime', '2026-12-12T17:30:00Z');
  });
});
