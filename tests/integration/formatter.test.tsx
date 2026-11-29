import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import FormatterPage from '../../src/features/json-formatter/FormatterPage';

afterEach(cleanup);

vi.mock('../../src/components/editor/CodeEditor', () => ({
    default: ({ value, label, onChange, onPaste, readOnly }: {
        value: string;
        label: string;
        onChange?: (value: string) => void;
        onPaste?: (value: string) => void;
        readOnly?: boolean;
    }) => (
        <textarea
            aria-label={label}
            value={value}
            readOnly={readOnly}
            onChange={(event) => onChange?.(event.currentTarget.value)}
            onPaste={(event) => {
                const text = event.clipboardData.getData('text/plain');
                onChange?.(text);
                onPaste?.(text);
            }}
        />
    ),
}));

test('formats JSON in a single editable textbox and reports validation status', async () => {
    render(<FormatterPage theme="dark" />);
    const input = screen.getByLabelText('JSON input');
    fireEvent.change(input, { target: { value: '{"b":2}' } });
    screen.getByRole('button', { name: 'Beautify' }).click();
    await waitFor(() => expect((input as HTMLTextAreaElement).value).toBe('{\n  "b": 2\n}'));
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    screen.getByRole('button', { name: 'Validate' }).click();
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/valid/i));
    fireEvent.click(screen.getByRole('button', { name: 'View tree' }));
    await waitFor(() => expect(screen.getByText('b')).toBeTruthy());
    expect(screen.getByText('2')).toBeTruthy();
});

test('automatically beautifies pasted JSON with the selected options', async () => {
    render(<FormatterPage theme="dark" />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '4' } });
    fireEvent.click(screen.getByLabelText('Sort keys'));
    const input = screen.getByLabelText('JSON input') as HTMLTextAreaElement;
    fireEvent.paste(input, { clipboardData: { getData: () => '{"b":2,"a":1}' } });
    await waitFor(() => expect(input.value).toBe('{\n    "a": 1,\n    "b": 2\n}'));
    fireEvent.click(screen.getByRole('button', { name: 'Minify' }));
    await waitFor(() => expect(input.value).toBe('{"a":1,"b":2}'));
});

test('preserves invalid pasted JSON and allows subsequent editing', async () => {
    render(<FormatterPage theme="dark" />);
    const input = screen.getByLabelText('JSON input') as HTMLTextAreaElement;
    fireEvent.paste(input, { clipboardData: { getData: () => '{invalid' } });
    await waitFor(() => expect(screen.getByRole('status').textContent).not.toBe('Ready'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Beautify' }).hasAttribute('disabled')).toBe(false));
    expect(input.value).toBe('{invalid');
    expect(screen.getByRole('status').textContent).not.toBe('Complete');
    fireEvent.change(input, { target: { value: '{"fixed":true}' } });
    fireEvent.click(screen.getByRole('button', { name: 'Beautify' }));
    await waitFor(() => expect(input.value).toBe('{\n  "fixed": true\n}'));
});