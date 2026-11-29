import { useEffect, useRef } from 'react';
import { json } from '@codemirror/lang-json';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { bracketMatching, HighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { Compartment, EditorState } from '@codemirror/state';
import {
    drawSelection,
    dropCursor,
    EditorView,
    highlightActiveLine,
    highlightActiveLineGutter,
    highlightSpecialChars,
    keymap,
    lineNumbers,
} from '@codemirror/view';

const editorSetup = [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    drawSelection(),
    dropCursor(),
    indentOnInput(),
    syntaxHighlighting(HighlightStyle.define([
        { tag: tags.propertyName, color: 'var(--syntax-property)' },
        { tag: tags.string, color: 'var(--syntax-string)' },
        { tag: tags.number, color: 'var(--syntax-number)' },
        { tag: [tags.bool, tags.null], color: 'var(--syntax-keyword)' },
        { tag: tags.punctuation, color: 'var(--text)' },
    ])),
    bracketMatching(),
    closeBrackets(),
    highlightActiveLine(),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap]),
];

export interface CodeEditorProps {
    value: string;
    label: string;
    theme: 'light' | 'dark';
    onChange?: (value: string) => void;
    onPaste?: (value: string) => void;
    readOnly?: boolean;
    lineWrapping?: boolean;
    fontSize?: number;
}

function themeExtension(theme: 'light' | 'dark') {
    return EditorView.theme({
        '&': { backgroundColor: 'var(--editor)', color: 'var(--text)', fontSize: 'var(--editor-font-size)' },
        '.cm-content': { fontFamily: 'ui-monospace, Consolas, monospace', caretColor: 'var(--accent)' },
        '.cm-gutters': { backgroundColor: 'var(--panel-2)', color: 'var(--muted)', border: 'none' },
        '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--accent) 8%, transparent)' },
        '.cm-activeLineGutter': { backgroundColor: 'var(--panel-2)' },
        '.cm-selectionBackground': { backgroundColor: 'color-mix(in srgb, var(--accent) 28%, transparent) !important' },
    }, { dark: theme === 'dark' });
}

export default function CodeEditor({
    value,
    label,
    theme,
    onChange,
    onPaste,
    readOnly = false,
    lineWrapping = true,
    fontSize = 14,
}: CodeEditorProps) {
    const host = useRef<HTMLDivElement>(null);
    const view = useRef<EditorView | null>(null);
    const onChangeRef = useRef(onChange);
    const onPasteRef = useRef(onPaste);
    const syncing = useRef(false);
    const themeSlot = useRef(new Compartment());
    const readOnlySlot = useRef(new Compartment());
    const wrappingSlot = useRef(new Compartment());
    const fontSlot = useRef(new Compartment());

    onChangeRef.current = onChange;
    onPasteRef.current = onPaste;

    useEffect(() => {
        if (!host.current) return;
        const editor = new EditorView({
            doc: value,
            parent: host.current,
            extensions: [
                editorSetup,
                json(),
                EditorView.contentAttributes.of({ 'aria-label': label }),
                EditorView.updateListener.of((update) => {
                    if (update.docChanged && !syncing.current) {
                        const text = update.state.doc.toString();
                        onChangeRef.current?.(text);
                        if (update.transactions.some((transaction) => transaction.isUserEvent('input.paste'))) {
                            onPasteRef.current?.(text);
                        }
                    }
                }),
                themeSlot.current.of(themeExtension(theme)),
                readOnlySlot.current.of([
                    EditorView.editable.of(!readOnly),
                    EditorState.readOnly.of(readOnly),
                ]),
                wrappingSlot.current.of(lineWrapping ? EditorView.lineWrapping : []),
                fontSlot.current.of(EditorView.theme({ '&': { '--editor-font-size': `${fontSize}px` } })),
            ],
        });
        view.current = editor;
        return () => {
            editor.destroy();
            view.current = null;
        };
    }, []);

    useEffect(() => {
        const editor = view.current;
        if (!editor || editor.state.doc.toString() === value) return;
        syncing.current = true;
        editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } });
        syncing.current = false;
    }, [value]);

    useEffect(() => {
        view.current?.dispatch({ effects: themeSlot.current.reconfigure(themeExtension(theme)) });
    }, [theme]);

    useEffect(() => {
        view.current?.dispatch({
            effects: readOnlySlot.current.reconfigure([
                EditorView.editable.of(!readOnly),
                EditorState.readOnly.of(readOnly),
            ])
        });
    }, [readOnly]);

    useEffect(() => {
        view.current?.dispatch({ effects: wrappingSlot.current.reconfigure(lineWrapping ? EditorView.lineWrapping : []) });
    }, [lineWrapping]);

    useEffect(() => {
        view.current?.dispatch({ effects: fontSlot.current.reconfigure(EditorView.theme({ '&': { '--editor-font-size': `${fontSize}px` } })) });
    }, [fontSize]);

    return <div className="code-editor" ref={host} role="group" aria-label={`${label} editor`} />;
}