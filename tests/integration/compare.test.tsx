import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import ComparePage from '../../src/features/json-compare/ComparePage';
import { runJsonOperation } from '../../src/core/json/operations';

const worker = vi.hoisted(() => ({ run: vi.fn(), dispose: vi.fn() }));
vi.mock('../../src/core/workers/default', () => ({ createJsonWorkerClient: () => worker }));

afterEach(() => { cleanup(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

function enterDocuments(left = '{"value":1}', right = '{"value":2}') {
    fireEvent.change(screen.getByLabelText('JSON A'), { target: { value: left } });
    fireEvent.change(screen.getByLabelText('JSON B'), { target: { value: right } });
}

function useWorker() {
    worker.run.mockImplementation(async (operation: string, payload: unknown) => runJsonOperation(operation, payload));
}

vi.mock('../../src/components/editor/CodeEditor', () => ({
    default: ({ value, label, onChange }: { value: string; label: string; onChange?: (value: string) => void }) => (
        <textarea aria-label={label} value={value} onChange={(event) => onChange?.(event.currentTarget.value)} />
    ),
}));

test('formats JSON and shows numbered side-by-side lines without Test Runner', async () => {
    useWorker();
    render(<ComparePage theme="dark" />);
    enterDocuments();
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    await waitFor(() => expect(screen.getByRole('table', { name: 'Line comparison' })).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Test Runner' })).toBeNull();
    expect((screen.getByLabelText('JSON A') as HTMLTextAreaElement).value).toBe('{\n  "value": 1\n}');
    expect((screen.getByLabelText('JSON B') as HTMLTextAreaElement).value).toBe('{\n  "value": 2\n}');
    const modified = screen.getByRole('row', { name: 'modified' });
    expect(within(modified).getByText('"value": 1')).toBeTruthy();
    expect(within(modified).getByText('"value": 2')).toBeTruthy();
    expect(within(modified).getByLabelText('Canonical Document A line 2')).toBeTruthy();
    expect(screen.getAllByRole('row', { name: 'unchanged' })).toHaveLength(2);
    expect(screen.getByRole('status').textContent).toMatch(/1 modified/i);
});

test('copies a coherent line report and invalidates results on edits and options', async () => {
    useWorker();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<ComparePage theme="light" />);
    enterDocuments();
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    await screen.findByRole('table', { name: 'Line comparison' });
    fireEvent.click(screen.getByRole('button', { name: 'Copy report' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    expect(JSON.parse(writeText.mock.calls[0][0])).toMatchObject({ modified: 1, rows: [{ kind: 'unchanged' }, { kind: 'modified' }, { kind: 'unchanged' }] });
    fireEvent.click(screen.getByLabelText('Ignore null values'));
    expect(screen.queryByRole('table')).toBeNull();
    expect((screen.getByRole('button', { name: 'Copy report' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    await screen.findByRole('table', { name: 'Line comparison' });
    fireEvent.change(screen.getByLabelText('Ignored JSON Pointers'), { target: { value: '/value' } });
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    await screen.findByRole('table', { name: 'Line comparison' });
    fireEvent.change(screen.getByLabelText('JSON A'), { target: { value: '{}' } });
    expect(screen.queryByRole('table')).toBeNull();
});

test('accepts two independent multiline pointers and copies canonical sources without stripping editor fields', async () => {
    useWorker();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<ComparePage theme="light" />);
    expect(screen.getByRole('heading', { level: 1, name: 'JSON Compare' })).toBeTruthy();
    const pointers = screen.getByLabelText('Ignored JSON Pointers');
    expect(pointers.tagName).toBe('TEXTAREA');
    const left = '{"ignored":{"before":true},"b":2,"a":1,"other":4}';
    const right = '{"b":3,"a":1,"ignored":{"before":false},"other":9}';
    enterDocuments(left, right);
    fireEvent.change(pointers, { target: { value: '/ignored\n/other' } });
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    await screen.findByRole('table', { name: 'Line comparison' });
    expect(worker.run.mock.calls[0][1].ignoredPaths).toEqual(['/ignored', '/other']);
    expect(screen.getByRole('columnheader', { name: 'Canonical Document A' })).toBeTruthy();
    expect(screen.getAllByRole('row', { name: 'modified' })).toHaveLength(1);
    expect((screen.getByLabelText('JSON A') as HTMLTextAreaElement).value).toBe(JSON.stringify(JSON.parse(left), null, 2));
    expect((screen.getByLabelText('JSON B') as HTMLTextAreaElement).value).toBe(JSON.stringify(JSON.parse(right), null, 2));
    fireEvent.click(screen.getByRole('button', { name: 'Copy report' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const report = JSON.parse(writeText.mock.calls[0][0]);
    expect(report.canonicalLeft).toBe('{\n  "a": 1,\n  "b": 2\n}');
    expect(report.canonicalRight).toBe('{\n  "a": 1,\n  "b": 3\n}');
    for (const row of report.rows) {
        if (row.left) expect(report.canonicalLeft.split('\n')[row.left.number - 1]).toBe(row.left.text);
        if (row.right) expect(report.canonicalRight.split('\n')[row.right.number - 1]).toBe(row.right.text);
    }
});

test('preserves both entered documents on invalid JSON and removes previous results', async () => {
    useWorker();
    render(<ComparePage theme="dark" />);
    enterDocuments();
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    await screen.findByRole('table', { name: 'Line comparison' });
    enterDocuments('{"valid":true}', '{');
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Document B.*JSON/i));
    expect((screen.getByLabelText('JSON A') as HTMLTextAreaElement).value).toBe('{"valid":true}');
    expect((screen.getByLabelText('JSON B') as HTMLTextAreaElement).value).toBe('{');
    expect(screen.queryByRole('table')).toBeNull();
});

test.each(['left', 'right', 'both'])('preserves both editors when %s contains an unsafe integer', async (side) => {
    useWorker();
    render(<ComparePage theme="dark" />);
    const left = side === 'right' ? '{"id":1}' : '{"id":9007199254740993}';
    const right = side === 'left' ? '{"id":1}' : '{"id":9007199254740992}';
    enterDocuments(left, right);
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain(`Document ${side === 'right' ? 'B' : 'A'}: invalid JSON`));
    expect(screen.getByRole('status').textContent).toMatch(/safe integer range/i);
    expect((screen.getByLabelText('JSON A') as HTMLTextAreaElement).value).toBe(left);
    expect((screen.getByLabelText('JSON B') as HTMLTextAreaElement).value).toBe(right);
    expect(screen.queryByRole('table')).toBeNull();
});

test.each(['edit', 'clear', 'options'])('discards late replies after %s, including a newer comparison', async (action) => {
    let resolve!: (result: unknown) => void;
    worker.run.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    render(<ComparePage theme="dark" />);
    enterDocuments();
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    const signal = worker.run.mock.calls[0][2] as AbortSignal;
    if (action === 'edit') fireEvent.change(screen.getByLabelText('JSON A'), { target: { value: '{}' } });
    if (action === 'clear') fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    if (action === 'options') fireEvent.click(screen.getByLabelText('Ignore null values'));
    expect(signal.aborted).toBe(true);
    useWorker();
    if (action === 'clear') enterDocuments('{}', '{}');
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    await screen.findByRole('table', { name: 'Line comparison' });
    const currentLeft = (screen.getByLabelText('JSON A') as HTMLTextAreaElement).value;
    await act(async () => resolve(runJsonOperation('compare', { left: '{"stale":1}', right: '{"stale":2}' })));
    expect((screen.getByLabelText('JSON A') as HTMLTextAreaElement).value).toBe(currentLeft);
    expect(screen.queryByText(/stale/)).toBeNull();
});