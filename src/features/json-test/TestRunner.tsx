import { useEffect, useRef, useState } from 'react';
import CodeEditor from '../../components/editor/CodeEditor';
import { createJsonWorkerClient } from '../../core/workers/default';
import type { AssertionResult } from '../../core/json/assertions';

interface TestRunnerProps {
    theme: 'light' | 'dark';
    fontSize?: number;
    lineWrapping?: boolean;
}

function renderValue(value: unknown): string {
    const text = JSON.stringify(value);
    return text === undefined ? '—' : text.length > 300 ? `${text.slice(0, 300)}…` : text;
}

export default function TestRunner({ theme, fontSize = 14, lineWrapping = true }: TestRunnerProps) {
    const [input, setInput] = useState('');
    const [definitions, setDefinitions] = useState('{\n  "tests": []\n}');
    const [results, setResults] = useState<AssertionResult[] | null>(null);
    const [status, setStatus] = useState('Ready');
    const [busy, setBusy] = useState(false);
    const [client] = useState(createJsonWorkerClient);
    const activeRequest = useRef<AbortController | null>(null);

    useEffect(() => () => {
        activeRequest.current?.abort();
        client.dispose();
    }, [client]);

    async function run() {
        activeRequest.current?.abort();
        const controller = new AbortController();
        activeRequest.current = controller;
        setBusy(true);
        setStatus('Running tests…');
        try {
            const output = await client.run<AssertionResult[]>('assert', {
                input,
                testDefinitions: definitions,
            }, controller.signal);
            setResults(output);
            const passed = output.filter((result) => result.status === 'passed').length;
            const failed = output.filter((result) => result.status === 'failed').length;
            const errors = output.filter((result) => result.status === 'error').length;
            setStatus(`${passed} passed · ${failed} failed · ${errors} errors`);
        } catch (error) {
            if (!controller.signal.aborted) setStatus(error instanceof Error ? error.message : 'Could not run tests');
        } finally {
            if (activeRequest.current === controller) {
                activeRequest.current = null;
                setBusy(false);
            }
        }
    }

    return (
        <section className="test-runner" aria-labelledby="test-runner-title">
            <div className="tool-heading"><div><p className="eyebrow">JSON</p><h2 id="test-runner-title">Test Runner</h2></div></div>
            <div className="editor-grid">
                <section className="editor-panel"><div className="panel-heading"><strong>Input document</strong></div><CodeEditor label="Test input JSON" value={input} onChange={setInput} theme={theme} fontSize={fontSize} lineWrapping={lineWrapping} /></section>
                <section className="editor-panel"><div className="panel-heading"><strong>Assertions</strong><span>Declarative JSON only</span></div><CodeEditor label="Test definitions" value={definitions} onChange={setDefinitions} theme={theme} fontSize={fontSize} lineWrapping={lineWrapping} /></section>
            </div>
            <div className="action-row">
                <button className="button primary" type="button" disabled={busy} onClick={() => void run()}>{busy ? 'Running…' : 'Run tests'}</button>
                {busy && <button className="button secondary" type="button" onClick={() => activeRequest.current?.abort()}>Cancel</button>}
                <span className="status-text" role="status" aria-live="polite">{status}</span>
            </div>
            {results && <div className="assertion-results" aria-label="Assertion results">
                {results.map((result, index) => <article className="assertion-row" key={`${result.path}:${result.operator}:${index}`}>
                    <strong>{result.name || `Assertion ${index + 1}`}</strong>
                    <span className={`assertion-status ${result.status}`}>{result.status[0].toUpperCase() + result.status.slice(1)}</span>
                    <code>{result.path}</code><span>{result.operator}</span>
                    {result.status === 'error' ? <p>{result.message}</p> : <p>Actual: {renderValue(result.actual)} · Expected: {renderValue(result.expected)}</p>}
                </article>)}
                {!results.length && <p className="empty-state">No assertions defined.</p>}
            </div>}
        </section>
    );
}