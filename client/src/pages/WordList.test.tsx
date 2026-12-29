import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LangProvider } from '../lib/lang';
import WordList from './WordList';

function renderWordList() {
  return render(
    <MemoryRouter>
      <LangProvider>
        <WordList />
      </LangProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  globalThis.fetch = vi.fn(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ words: [] }),
    })
  ) as unknown as typeof fetch;
});

describe('WordList', () => {
  it('renders the title', async () => {
    renderWordList();
    expect(screen.getByText('My Word List')).toBeInTheDocument();
  });

  it('renders the subtitle', () => {
    renderWordList();
    expect(screen.getByText('Words you double-clicked across all your saved Learning Sessions.')).toBeInTheDocument();
  });

  it('shows loading state initially', () => {
    globalThis.fetch = vi.fn(() => new Promise(() => {})) as unknown as typeof fetch;
    renderWordList();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
  });

  it('shows empty state when no words exist', async () => {
    renderWordList();
    await waitFor(() => {
      expect(screen.getByText('No words saved yet. Save a Learning Session with highlighted words to start your list.')).toBeInTheDocument();
    });
  });

  it('shows word chips when API returns words', async () => {
    globalThis.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          words: [
            { id: 1, word: 'hund', definitionNo: 'et dyr', definitionEn: 'a dog', sessionId: 1, sessionTheme: 'Animals', createdAt: '2025-03-01T00:00:00Z' },
            { id: 2, word: 'katt', definitionNo: 'et dyr', definitionEn: 'a cat', sessionId: 1, sessionTheme: 'Animals', createdAt: '2025-03-01T00:00:00Z' },
          ],
        }),
      })
    ) as unknown as typeof fetch;

    renderWordList();
    await waitFor(() => {
      expect(screen.getByText('hund')).toBeInTheDocument();
      expect(screen.getByText('katt')).toBeInTheDocument();
    });
  });

  describe('word forms', () => {
    const hund = { id: 1, word: 'hund', definitionNo: 'et dyr', definitionEn: 'dog', sessionId: 1, sessionTheme: 'Animals', createdAt: '2025-03-01T00:00:00Z' };

    function mockForms(formsResponse: () => unknown) {
      const mock = vi.fn((url: string) =>
        Promise.resolve(
          url === '/api/forms'
            ? formsResponse()
            : { ok: true, json: () => Promise.resolve({ words: [hund] }) }
        )
      );
      globalThis.fetch = mock as unknown as typeof fetch;
      return () => mock.mock.calls.filter(([url]) => url === '/api/forms').length;
    }

    const hundForms = {
      ok: true,
      json: () => Promise.resolve({
        partOfSpeech: 'noun',
        forms: { gender: 'en', indefiniteSingular: 'en hund', definiteSingular: 'hunden', indefinitePlural: 'hunder', definitePlural: 'hundene' },
      }),
    };

    it('shows forms when a word is opened and does not refetch on reopen', async () => {
      const formsCalls = mockForms(() => hundForms);
      renderWordList();
      const chip = await screen.findByRole('button', { name: 'hund' });
      fireEvent.click(chip);
      expect(await screen.findByText('hundene')).toBeInTheDocument();
      expect(screen.getByText('Gender')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: '×' }));
      fireEvent.click(chip);
      expect(screen.getByText('hundene')).toBeInTheDocument();
      expect(formsCalls()).toBe(1);
    });

    it('keeps the definition and allows a retry when the lookup fails', async () => {
      let fail = true;
      mockForms(() => (fail ? { ok: false, status: 503 } : hundForms));
      renderWordList();
      fireEvent.click(await screen.findByRole('button', { name: 'hund' }));
      const retry = await screen.findByRole('button', { name: 'Retry' });
      expect(screen.getByText('et dyr')).toBeInTheDocument();

      fail = false;
      fireEvent.click(retry);
      expect(await screen.findByText('hunden')).toBeInTheDocument();
    });
  });

  it('shows error state when fetch fails', async () => {
    globalThis.fetch = vi.fn(() =>
      Promise.resolve({ ok: false, status: 500 })
    ) as unknown as typeof fetch;

    renderWordList();
    await waitFor(() => {
      expect(screen.getByText('Failed to load. Is the server running?')).toBeInTheDocument();
    });
  });
});
