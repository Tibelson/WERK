import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoadMore, usePagedList, type Page } from './LoadMore';

type Row = { id: string };

function Harness({
  initial,
  cursor,
  load,
}: {
  initial: Row[];
  cursor: string | null;
  load: (c: string) => Promise<Page<Row>>;
}) {
  const list = usePagedList(initial, cursor, load, (r) => r.id);
  return (
    <>
      <ul>
        {list.items.map((r) => (
          <li key={r.id}>{r.id}</li>
        ))}
      </ul>
      <LoadMore
        hasMore={list.hasMore}
        pending={list.pending}
        error={list.error}
        lastAdded={list.lastAdded}
        onLoadMore={list.loadMore}
        noun="rows"
      />
    </>
  );
}

const rows = (...ids: string[]) => ids.map((id) => ({ id }));

describe('LoadMore', () => {
  it('shows no button when the server says this is the last page', () => {
    render(<Harness initial={rows('a')} cursor={null} load={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument();
  });

  it('appends the next page, passes the cursor, and announces how many arrived', async () => {
    const load = vi.fn().mockResolvedValue({ items: rows('c', 'd'), next_cursor: null });
    render(<Harness initial={rows('a', 'b')} cursor="p2" load={load} />);

    await userEvent.click(screen.getByRole('button', { name: /load more/i }));

    expect(load).toHaveBeenCalledWith('p2');
    expect(await screen.findByText('d')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByText(/2 more rows loaded\. That is all of them\./)).toBeInTheDocument();
    // Last page reached: the button goes away rather than doing nothing.
    expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument();
  });

  it('drops rows it already shows and stops when a page adds nothing new', async () => {
    const load = vi.fn().mockResolvedValue({ items: rows('a', 'b'), next_cursor: 'p2' });
    render(<Harness initial={rows('a', 'b')} cursor="p2" load={load} />);

    await userEvent.click(screen.getByRole('button', { name: /load more/i }));

    expect(await screen.findByText('No more rows.')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument();
  });

  it('keeps what is shown and offers a retry when a page fails', async () => {
    const load = vi.fn().mockResolvedValue({ error: 'Could not load more (500).' });
    render(<Harness initial={rows('a')} cursor="p2" load={load} />);

    await userEvent.click(screen.getByRole('button', { name: /load more/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load more (500).');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /load more/i })).toBeEnabled();
  });
});
