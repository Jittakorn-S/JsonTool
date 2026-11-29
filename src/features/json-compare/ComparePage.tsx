import { useEffect, useRef, useState } from 'react';
import CodeEditor from '../../components/editor/CodeEditor';
import { createJsonWorkerClient } from '../../core/workers/default';
import type { JsonLineComparison } from '../../core/json/compare';

interface ComparePageProps {
    theme: 'light' | 'dark';
    fontSize?: number;
    lineWrapping?: boolean;
}

export default function ComparePage({ theme, fontSize = 14, lineWrapping = true }: ComparePageProps) {
    const [left, setLeft] = useState('');
    const [right, setRight] = useState('');
    const [ignoredPaths, setIgnoredPaths] = useState('');
    const [ignoreNull, setIgnoreNull] = useState(false);
    const [summary, setSummary] = useState<JsonLineComparison | null>(null);
    const [status, setStatus] = useState('Ready');
    const [busy, setBusy] = useState(false);
    const [client] = useState(createJsonWorkerClient);
    const activeRequest = useRef<AbortController | null>(null);
    const revision = useRef(0);

    useEffect(() => () => {
        revision.current += 1;
        activeRequest.current?.abort();
        client.dispose();
    }, [client]);

    function invalidate(statusText = 'Ready') {
        revision.current += 1;
        activeRequest.current?.abort();
        activeRequest.current = null;
        setBusy(false);
        setSummary(null);
        setStatus(statusText);
    }

    async function compare() {
        invalidate('Comparing…');
        const requestRevision = revision.current;
        const controller = new AbortController();
        activeRequest.current = controller;
        setBusy(true);
        try {
            const result = await client.run<JsonLineComparison>('compare', {
                left,
                right,
                ignoredPaths: ignoredPaths.split('\n').map((path) => path.trim()).filter(Boolean),
                ignoreNull,
            }, controller.signal);
            if (controller.signal.aborted || revision.current !== requestRevision) return;
            setLeft(result.formattedLeft);
            setRight(result.formattedRight);
            setSummary(result);
            setStatus(result.equal ? 'JSON documents are equal' : `${result.added} added · ${result.removed} removed · ${result.modified} modified`);
        } catch (error) {
            if (!controller.signal.aborted && revision.current === requestRevision) setStatus(error instanceof Error ? error.message : 'Could not compare JSON');
        } finally {
            if (activeRequest.current === controller) {
                activeRequest.current = null;
                setBusy(false);
            }
        }
    }

    async function copyReport() {
        if (!summary) return;
        const reportRevision = revision.current;
        const report = JSON.stringify(summary, null, 2);
        try {
            if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
            await navigator.clipboard.writeText(report);
            if (revision.current === reportRevision) setStatus('Diff report copied');
        } catch {
            if (revision.current === reportRevision) setStatus('Clipboard unavailable. Select the comparison and copy it manually.');
        }
    }

    return (
        <section className="page tool-page" aria-labelledby="compare-title">
            <div className="tool-heading">
                <div><p className="eyebrow">JSON</p><h1 id="compare-title">JSON Compare</h1></div>
                <div className="toolbar compare-options">
                    <label className="check-field"><input type="checkbox" checked={ignoreNull} onChange={(event) => { invalidate(); setIgnoreNull(event.target.checked); }} /> Ignore null values</label>
                    <label className="compact-field path-field">Ignore JSON Pointers
                        <textarea aria-label="Ignored JSON Pointers" rows={2} value={ignoredPaths} onChange={(event) => { invalidate(); setIgnoredPaths(event.target.value); }} placeholder="/metadata/updatedAt" />
                    </label>
                </div>
            </div>
            <div className="editor-grid">
                <section className="editor-panel"><div className="panel-heading"><strong>Document A</strong></div><CodeEditor label="JSON A" value={left} onChange={(value) => { invalidate(); setLeft(value); }} theme={theme} fontSize={fontSize} lineWrapping={lineWrapping} /></section>
                <section className="editor-panel"><div className="panel-heading"><strong>Document B</strong></div><CodeEditor label="JSON B" value={right} onChange={(value) => { invalidate(); setRight(value); }} theme={theme} fontSize={fontSize} lineWrapping={lineWrapping} /></section>
            </div>
            <div className="action-row">
                <button className="button primary" type="button" disabled={busy} onClick={() => void compare()}>{busy ? 'Comparing…' : 'Compare'}</button>
                <button className="button secondary" type="button" disabled={!summary} onClick={() => void copyReport()}>Copy report</button>
                <button className="button quiet" type="button" onClick={() => { invalidate('Cleared'); setLeft(''); setRight(''); }}>Clear</button>
                <span className="status-text" role="status" aria-live="polite">{status}</span>
            </div>
            {summary && (
                <section className="results-panel" aria-label="Comparison results">
                    <div className="summary-counts"><span>Added <strong>{summary.added}</strong></span><span>Removed <strong>{summary.removed}</strong></span><span>Modified <strong>{summary.modified}</strong></span></div>
                    <div className={`line-diff-scroll${lineWrapping ? ' wrap-lines' : ''}`} tabIndex={0} role="region" aria-label="Comparison lines" style={{ fontSize }}>
                        <table className="line-diff" aria-label="Line comparison">
                            <colgroup><col className="line-number-column" /><col className="line-code-column" /><col className="line-number-column" /><col className="line-code-column" /></colgroup>
                            <thead><tr><th colSpan={2} scope="colgroup">Canonical Document A</th><th colSpan={2} scope="colgroup">Canonical Document B</th></tr></thead>
                            <tbody>{summary.rows.map((item, index) => (
                                <tr key={index} aria-label={item.kind} data-kind={item.kind}>
                                    <td className="line-number" aria-label={item.left ? `Canonical Document A line ${item.left.number}` : 'No line in Canonical Document A'}>{item.left?.number}</td>
                                    <td className={`line-code ${item.left && item.kind !== 'added' ? item.kind : ''}`}><span className="line-marker" aria-hidden="true">{item.left && item.kind === 'removed' ? '-' : item.kind === 'modified' ? '~' : ' '}</span><code>{item.left?.text}</code></td>
                                    <td className="line-number" aria-label={item.right ? `Canonical Document B line ${item.right.number}` : 'No line in Canonical Document B'}>{item.right?.number}</td>
                                    <td className={`line-code ${item.right && item.kind !== 'removed' ? item.kind : ''}`}><span className="line-marker" aria-hidden="true">{item.right && item.kind === 'added' ? '+' : item.kind === 'modified' ? '~' : ' '}</span><code>{item.right?.text}</code></td>
                                </tr>
                            ))}</tbody>
                        </table>
                    </div>
                    {summary.totalRows > summary.rows.length && <p className="muted-note">Showing the first 2,000 of {summary.totalRows.toLocaleString()} aligned rows. Counts include all rows; the copied report contains only displayed rows.</p>}
                    {summary.alignmentLimited && <p className="muted-note">Alignment limit reached. Unmatched sections use positional alignment; counts may be coarser.</p>}
                </section>
            )}
        </section>
    );
}