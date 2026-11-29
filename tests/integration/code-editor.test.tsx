import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, expect, test, vi } from 'vitest';
import CodeEditor from '../../src/components/editor/CodeEditor';

afterEach(cleanup);

test('does not open the search panel from the compact JSON editor', () => {
    render(<CodeEditor value="{}" label="JSON input" theme="dark" />);

    const editor = screen.getByRole('group', { name: 'JSON input editor' });
    const content = editor.querySelector('.cm-content');
    expect(content).not.toBeNull();
    fireEvent.keyDown(content!, { key: 'f', ctrlKey: true });

    expect(editor.querySelector('.cm-search')).toBeNull();
    expect(editor.querySelector('.cm-lineNumbers')).not.toBeNull();
});

test('reports the full document after paste but not after typing or value synchronization', () => {
    const onPaste = vi.fn();
    const onChange = vi.fn();
    const { rerender } = render(<CodeEditor value="[]" label="JSON input" theme="dark" onChange={onChange} onPaste={onPaste} />);
    const content = screen.getByLabelText('JSON input');
    const editor = EditorView.findFromDOM(content)!;
    editor.dispatch({
        changes: { from: 1, insert: '{"a":1}' },
        annotations: Transaction.userEvent.of('input.paste'),
    });
    expect(onChange).toHaveBeenLastCalledWith('[{"a":1}]');
    expect(onPaste).toHaveBeenCalledExactlyOnceWith('[{"a":1}]');
    editor.dispatch({ changes: { from: 7, insert: ' ' }, annotations: Transaction.userEvent.of('input.type') });
    rerender(<CodeEditor value="{}" label="JSON input" theme="dark" onChange={onChange} onPaste={onPaste} />);
    expect(onPaste).toHaveBeenCalledTimes(1);
});
