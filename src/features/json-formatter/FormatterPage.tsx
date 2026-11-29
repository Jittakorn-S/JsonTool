import { useEffect, useRef, useState } from 'react';
import CodeEditor from '../../components/editor/CodeEditor';
import { createJsonWorkerClient } from '../../core/workers/default';
import type { JsonValidationResult } from '../../core/json/format';
import JsonTree from './JsonTree';

interface FormatterPageProps {
    theme: 'light' | 'dark';
    fontSize?: number;
    lineWrapping?: boolean;
}

export default function FormatterPage({ theme, fontSize = 14, lineWrapping = true }: FormatterPageProps) {
    const [input, setInput] = useState('');
    const currentInput = useRef(input);
    const [indent, setIndent] = useState<2 | 4>(2);
    const [sortKeys, setSortKeys] = useState(false);
    const [status, setStatus] = useState('Ready');
    const [busy, setBusy] = useState(false);
    const [treeValue, setTreeValue] = useState<unknown>(null);
    const [treeVisible, setTreeVisible] = useState(false);
    const [client] = useState(createJsonWorkerClient);

    useEffect(() => () => client.dispose(), [client]);

    function changeInput(value: string) {
        currentInput.current = value;
        setInput(value);
        setTreeVisible(false);
    }

    async function run(operation: 'format' | 'minify' | 'validate', source = input) {
        setBusy(true);
        setStatus(operation === 'validate' ? 'Validating…' : 'Processing…');
        try {
            const result = await client.run<string | JsonValidationResult>(operation, {
                input: source,
                options: { indent, sortKeys },
            });
            if (currentInput.current !== source) return;
            if (operation === 'validate') {
                const validation = result as JsonValidationResult;
                setStatus(validation.valid
                    ? 'Valid JSON'
                    : `${validation.error ?? 'Invalid JSON'}${validation.line ? ` (line ${validation.line}, column ${validation.column})` : ''}`);
            } else {
                changeInput(result as string);
                setStatus('Complete');
            }
        } catch (error) {
            if (currentInput.current !== source) return;
            setStatus(error instanceof Error ? error.message : 'Could not process JSON');
        } finally {
            setBusy(false);
        }
    }

    async function importFile(file?: File) {
        if (!file) return;
        if (file.size > 10 * 1024 * 1024) {
            setStatus('File exceeds the 10 MB import limit');
            return;
        }
        changeInput(await file.text());
        setStatus(`Imported ${file.name} (${file.size.toLocaleString()} bytes)`);
    }

    async function viewTree() {
        const source = input;
        if (!source.trim()) {
            setStatus('Input is empty');
            return;
        }
        setBusy(true);
        setStatus('Building JSON tree…');
        try {
            const value = await client.run<unknown>('parse', { input: source });
            setTreeValue(value);
            setTreeVisible(true);
            setStatus('Tree ready');
        } catch (error) {
            setTreeVisible(false);
            setStatus(error instanceof Error ? error.message : 'Could not parse JSON tree');
        } finally {
            setBusy(false);
        }
    }

    async function copyTreeValue(value: string) {
        try {
            if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
            await navigator.clipboard.writeText(value);
            setStatus('Tree value copied');
        } catch {
            setStatus('Clipboard unavailable here. Select the value and copy it manually.');
        }
    }

    function exportFile() {
        if (!input) return;
        const url = URL.createObjectURL(new Blob([input], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'formatted.json';
        link.click();
        URL.revokeObjectURL(url);
    }

    async function copyJson() {
        if (!input) return;
        try {
            if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
            await navigator.clipboard.writeText(input);
            setStatus('JSON copied');
        } catch {
            setStatus('Clipboard unavailable here. Select the JSON and copy it manually.');
        }
    }

    return (
        <section className="page tool-page" aria-labelledby="formatter-title">
            <div className="tool-heading">
                <div><p className="eyebrow">JSON</p><h1 id="formatter-title">Formatter</h1></div>
                <div className="toolbar">
                    <label className="compact-field">Indent
                        <select value={indent} onChange={(event) => setIndent(Number(event.target.value) as 2 | 4)}>
                            <option value={2}>2 spaces</option><option value={4}>4 spaces</option>
                        </select>
                    </label>
                    <label className="check-field"><input type="checkbox" checked={sortKeys} onChange={(event) => setSortKeys(event.target.checked)} /> Sort keys</label>
                    <label className="button secondary file-button">Import<input aria-label="Import JSON file" type="file" accept=".json,.txt,application/json,text/plain" onChange={(event) => void importFile(event.currentTarget.files?.[0])} /></label>
                </div>
            </div>
            <section className="editor-panel" aria-label="JSON document">
                <div className="panel-heading"><strong>JSON</strong><span>JSON · up to 10 MB</span></div>
                <CodeEditor label="JSON input" value={input} onChange={changeInput} onPaste={(value) => void run('format', value)} theme={theme} fontSize={fontSize} lineWrapping={lineWrapping} />
            </section>
            <div className="action-row">
                <button className="button primary" type="button" disabled={busy} onClick={() => void run('format')}>Beautify</button>
                <button className="button secondary" type="button" disabled={busy} onClick={() => void run('minify')}>Minify</button>
                <button className="button secondary" type="button" disabled={busy} onClick={() => void run('validate')}>Validate</button>
                <button className="button secondary" type="button" disabled={busy || !input} onClick={() => void viewTree()}>{treeVisible ? 'Refresh tree' : 'View tree'}</button>
                <span className="status-text" role="status" aria-live="polite">{status}</span>
                <div className="action-spacer" />
                <button className="button secondary" type="button" disabled={!input} onClick={() => void copyJson()}>Copy JSON</button>
                <button className="button secondary" type="button" disabled={!input} onClick={exportFile}>Export JSON</button>
                <button className="button quiet" type="button" onClick={() => { changeInput(''); setStatus('Cleared'); }}>Clear</button>
            </div>
            {treeVisible && <section className="results-panel tree-panel" aria-label="JSON tree"><div className="panel-heading"><strong>JSON tree</strong><button className="button quiet" type="button" onClick={() => setTreeVisible(false)}>Close tree</button></div><JsonTree value={treeValue} onCopy={(value) => void copyTreeValue(value)} /></section>}
        </section>
    );
}