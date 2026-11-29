import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { getDocument, PasswordResponses } from 'pdfjs-dist';
import PdfPage from '../../src/features/base64-pdf/PdfPage';

vi.mock('pdfjs-dist', () => ({
    getDocument: vi.fn(),
    GlobalWorkerOptions: { workerPort: null },
    PasswordResponses: { NEED_PASSWORD: 1, INCORRECT_PASSWORD: 2 },
}));

vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?worker&inline', () => ({
    default: class { terminate() { } },
}));

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.mocked(getDocument).mockReset();
});

async function requestPassword() {
    let resolveDocument!: (value: unknown) => void;
    let rejectDocument!: (reason: Error) => void;
    const task = {
        promise: new Promise((resolve, reject) => { resolveDocument = resolve; rejectDocument = reject; }),
        onPassword: null as null | ((update: (value: string) => void, reason: number) => void),
        destroy: vi.fn(async () => { rejectDocument(new Error('Loading cancelled')); }),
    };
    vi.mocked(getDocument).mockReturnValue(task as unknown as ReturnType<typeof getDocument>);
    fireEvent.change(screen.getByLabelText('Base64 PDF input'), { target: { value: btoa('%PDF-1.7\n') } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview PDF' }));
    await waitFor(() => expect(task.onPassword).toBeTypeOf('function'));
    const updatePassword = vi.fn();
    act(() => task.onPassword!(updatePassword, PasswordResponses.NEED_PASSWORD));
    return { task, updatePassword, resolveDocument };
}

test('reports invalid PDF Base64 without attempting a document load', async () => {
    render(<PdfPage />);
    fireEvent.change(screen.getByLabelText('Base64 PDF input'), { target: { value: 'not-base64' } });
    screen.getByRole('button', { name: 'Preview PDF' }).click();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/base64/i));
    expect(getDocument).not.toHaveBeenCalled();
});

test('unlocks a password-protected PDF after retrying an incorrect password', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D);
    render(<PdfPage />);
    const { task, updatePassword, resolveDocument } = await requestPassword();
    fireEvent.change(screen.getByLabelText('This PDF requires a password.'), { target: { value: 'incorrect-example' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock PDF' }));
    expect(updatePassword).toHaveBeenCalledWith('incorrect-example');
    act(() => task.onPassword!(updatePassword, PasswordResponses.INCORRECT_PASSWORD));
    const passwordInput = screen.getByLabelText('Incorrect password. Try again.') as HTMLInputElement;
    expect(passwordInput.value).toBe('');
    fireEvent.change(passwordInput, { target: { value: 'correct-example' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock PDF' }));
    expect(updatePassword).toHaveBeenLastCalledWith('correct-example');
    const renderPage = vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() }));
    await act(async () => resolveDocument({
        numPages: 1,
        getPage: async () => ({ getViewport: () => ({ width: 100, height: 100 }), render: renderPage }),
    }));
    await waitFor(() => expect(renderPage).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Unlock PDF' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Download PDF' }) as HTMLButtonElement).disabled).toBe(false);
});

test('rejects oversized page canvases and renders after zooming out', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D);
    render(<PdfPage />);
    const { resolveDocument } = await requestPassword();
    const renderPage = vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() }));
    await act(async () => resolveDocument({
        numPages: 1,
        getPage: async () => ({ getViewport: ({ scale }: { scale: number }) => ({ width: 5000 * scale, height: 5000 * scale }), render: renderPage }),
    }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/page.*too large/i);
    expect(renderPage).not.toHaveBeenCalled();
    const canvas = screen.getByLabelText('PDF page 1') as HTMLCanvasElement;
    expect(canvas.width * canvas.height).toBeLessThanOrEqual(16_777_216);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    await waitFor(() => expect(renderPage).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).toBeNull();
});

test.each(['change', 'clear', 'import'])('removes pending password and loading state on %s', async (action) => {
    render(<PdfPage />);
    const { task, updatePassword } = await requestPassword();
    fireEvent.change(screen.getByLabelText('This PDF requires a password.'), { target: { value: 'discard-example' } });
    if (action === 'change') {
        fireEvent.change(screen.getByLabelText('Base64 PDF input'), { target: { value: 'replacement' } });
    } else if (action === 'clear') {
        fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    } else {
        const file = new File(['replacement'], 'replacement.txt', { type: 'text/plain' });
        Object.defineProperty(file, 'text', { value: async () => 'replacement' });
        fireEvent.change(screen.getByLabelText('Import Base64 text file'), { target: { files: [file] } });
    }
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Unlock PDF' })).toBeNull());
    expect((screen.getByRole('button', { name: 'Preview PDF' }) as HTMLButtonElement).disabled).toBe(false);
    expect(task.destroy).toHaveBeenCalled();
    expect(updatePassword).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    const next = await requestPassword();
    expect((screen.getByLabelText('This PDF requires a password.') as HTMLInputElement).value).toBe('');
    act(() => task.onPassword!(updatePassword, PasswordResponses.INCORRECT_PASSWORD));
    expect(screen.queryByLabelText('Incorrect password. Try again.')).toBeNull();
    expect(next.updatePassword).not.toHaveBeenCalled();
});