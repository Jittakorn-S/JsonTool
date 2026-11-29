import { useEffect, useRef, useState } from 'react';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&inline';
import { getDocument, GlobalWorkerOptions, PasswordResponses } from 'pdfjs-dist';
import { createJsonWorkerClient } from '../../core/workers/default';

const MAX_PDF_BYTES = 25 * 1024 * 1024;
type LoadingTask = ReturnType<typeof getDocument>;
type PdfDocument = Awaited<LoadingTask['promise']>;

export default function PdfPage() {
    const [input, setInput] = useState('');
    const [status, setStatus] = useState('Paste Base64 content to preview a PDF');
    const [error, setError] = useState('');
    const [passwordMessage, setPasswordMessage] = useState('');
    const [loading, setLoading] = useState(false);
    const [document, setDocument] = useState<PdfDocument | null>(null);
    const [pageNumber, setPageNumber] = useState(1);
    const [zoom, setZoom] = useState(1);
    const [password, setPassword] = useState('');
    const [passwordRequest, setPasswordRequest] = useState<((value: string) => void) | null>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const container = useRef<HTMLDivElement>(null);
    const loadingTask = useRef<LoadingTask | null>(null);
    const documentRef = useRef<PdfDocument | null>(null);
    const worker = useRef<Worker | null>(null);
    const renderTask = useRef<{ cancel(): void } | null>(null);
    const bytesRef = useRef<Uint8Array | null>(null);
    const [client] = useState(createJsonWorkerClient);
    const decodeController = useRef<AbortController | null>(null);

    async function destroyDocument() {
        renderTask.current?.cancel();
        renderTask.current = null;
        bytesRef.current = null;
        const task = loadingTask.current;
        const pdfWorker = worker.current;
        loadingTask.current = null;
        worker.current = null;
        documentRef.current = null;
        setDocument(null);
        setPassword('');
        setPasswordMessage('');
        setPasswordRequest(null);
        if (canvas.current) {
            canvas.current.width = 0;
            canvas.current.height = 0;
        }
        try {
            await task?.destroy();
        } catch {
            // Replaced or cancelled loading tasks may already be destroyed.
        }
        if (pdfWorker) {
            pdfWorker.terminate();
            if (GlobalWorkerOptions.workerPort === pdfWorker) GlobalWorkerOptions.workerPort = null;
        }
    }

    function resetPreview() {
        decodeController.current?.abort();
        decodeController.current = null;
        setLoading(false);
        setError('');
        setStatus('Paste Base64 content to preview a PDF');
        void destroyDocument();
    }

    useEffect(() => () => {
        decodeController.current?.abort();
        decodeController.current = null;
        client.dispose();
        void destroyDocument();
    }, [client]);

    async function preview() {
        decodeController.current?.abort();
        const controller = new AbortController();
        decodeController.current = controller;
        setError('');
        setPasswordMessage('');
        setPasswordRequest(null);
        setLoading(true);
        await destroyDocument();
        if (decodeController.current !== controller) return;
        try {
            const bytes = await client.run<Uint8Array>('decodePdf', { input, maxBytes: MAX_PDF_BYTES }, controller.signal);
            if (decodeController.current !== controller) return;
            bytesRef.current = bytes;
            const pdfWorker = new PdfWorker();
            worker.current = pdfWorker;
            GlobalWorkerOptions.workerPort = pdfWorker;
            const task = getDocument({ data: bytes.slice(), disableAutoFetch: true, disableStream: true });
            loadingTask.current = task;
            task.onProgress = ({ loaded, total }: { loaded: number; total: number }) => {
                if (loadingTask.current === task) setStatus(total ? `Loading ${Math.round(loaded / total * 100)}%` : 'Loading PDF…');
            };
            task.onPassword = (updatePassword: (value: string) => void, reason: number) => {
                if (loadingTask.current !== task || controller.signal.aborted) return;
                setPassword('');
                setPasswordMessage(reason === PasswordResponses.INCORRECT_PASSWORD ? 'Incorrect password. Try again.' : 'This PDF requires a password.');
                setStatus('Waiting for PDF password');
                setPasswordRequest(() => updatePassword);
            };
            const loadedDocument = await task.promise;
            if (loadingTask.current !== task) return;
            documentRef.current = loadedDocument;
            setDocument(loadedDocument);
            setPageNumber(1);
            setStatus(`${loadedDocument.numPages} page${loadedDocument.numPages === 1 ? '' : 's'} · ${(bytes.length / 1024 / 1024).toFixed(2)} MB`);
        } catch (reason) {
            if (decodeController.current !== controller) return;
            await destroyDocument();
            if (!controller.signal.aborted) {
                setError(reason instanceof Error ? reason.message : 'Could not load this PDF');
                setStatus('PDF preview failed');
            }
        } finally {
            if (decodeController.current === controller) {
                decodeController.current = null;
                setLoading(false);
            }
        }
    }

    useEffect(() => {
        if (!document || !canvas.current) return;
        const activeDocument = document;
        let cancelled = false;
        let activeTask: ReturnType<Awaited<ReturnType<typeof activeDocument.getPage>>['render']> | null = null;
        async function renderPage() {
            try {
                const page = await activeDocument.getPage(pageNumber);
                if (cancelled || !canvas.current) return;
                const viewport = page.getViewport({ scale: zoom });
                const target = canvas.current;
                const width = Math.ceil(viewport.width);
                const height = Math.ceil(viewport.height);
                if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || width > 16384 || height > 16384 || width * height > 16_777_216) {
                    target.width = 0;
                    target.height = 0;
                    throw new Error('PDF page is too large to render. Try zooming out.');
                }
                target.width = width;
                target.height = height;
                const context = target.getContext('2d');
                if (!context) throw new Error('Canvas rendering is unavailable');
                activeTask = page.render({ canvas: target, canvasContext: context, viewport });
                renderTask.current = activeTask;
                await activeTask.promise;
                if (!cancelled) {
                    setError('');
                    setStatus(`Page ${pageNumber} of ${activeDocument.numPages}`);
                }
            } catch (reason) {
                if (!cancelled && !(reason instanceof Error && reason.name === 'RenderingCancelledException')) {
                    setError(reason instanceof Error ? reason.message : 'Could not render this PDF page');
                }
            } finally {
                if (renderTask.current === activeTask) renderTask.current = null;
            }
        }
        void renderPage();
        return () => {
            cancelled = true;
            activeTask?.cancel();
            if (renderTask.current === activeTask) renderTask.current = null;
        };
    }, [document, pageNumber, zoom]);

    async function fitWidth() {
        if (!document || !container.current) return;
        const page = await document.getPage(pageNumber);
        const width = page.getViewport({ scale: 1 }).width;
        setZoom(Math.max(0.25, Math.min(3, (container.current.clientWidth - 32) / width)));
    }

    function download() {
        try {
            const bytes = bytesRef.current;
            if (!bytes) throw new Error('Preview the PDF before downloading it');
            const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes).buffer as ArrayBuffer], { type: 'application/pdf' }));
            const link = window.document.createElement('a');
            link.href = url;
            link.download = 'document.pdf';
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Could not prepare PDF download');
        }
    }

    async function importText(file?: File) {
        if (!file) return;
        if (file.size > 40 * 1024 * 1024) {
            setError('Base64 file exceeds the 40 MB encoded input limit');
            return;
        }
        const text = await file.text();
        resetPreview();
        setInput(text);
        setStatus(`Imported ${file.name}`);
    }

    return (
        <section className="page tool-page" aria-labelledby="pdf-title">
            <div className="tool-heading"><div><p className="eyebrow">PDF</p><h1 id="pdf-title">Base64 to PDF</h1></div><span className="muted-note">Maximum decoded size: 25 MB</span></div>
            <label className="field-label" htmlFor="pdf-base64">Base64 or PDF data URI</label>
            <textarea id="pdf-base64" aria-label="Base64 PDF input" className="base64-input" spellCheck={false} value={input} onChange={(event) => {
                resetPreview();
                setInput(event.target.value);
            }} placeholder="Paste Base64 or data:application/pdf;base64,..." />
            <div className="action-row">
                <button className="button primary" type="button" disabled={loading} onClick={() => void preview()}>{loading ? 'Loading…' : 'Preview PDF'}</button>
                <label className="button secondary file-button">Import text<input aria-label="Import Base64 text file" type="file" accept=".txt,text/plain" onChange={(event) => void importText(event.currentTarget.files?.[0])} /></label>
                <button className="button secondary" type="button" disabled={!document} onClick={download}>Download PDF</button>
                <button className="button quiet" type="button" onClick={() => { resetPreview(); setInput(''); setStatus('Cleared'); }}>Clear</button>
                <span className="status-text" role="status" aria-live="polite">{status}</span>
            </div>
            {error && <p className="error-message" role="alert">{error}</p>}
            {passwordRequest && <form className="password-prompt" onSubmit={(event) => { event.preventDefault(); setPassword(''); setPasswordRequest(null); passwordRequest(password); }}>
                <label htmlFor="pdf-password">{passwordMessage}</label><input id="pdf-password" type="password" autoComplete="off" autoFocus required value={password} onChange={(event) => setPassword(event.target.value)} /><button className="button primary" type="submit">Unlock PDF</button>
            </form>}
            {document && <div className="pdf-viewer">
                <div className="pdf-controls">
                    <button className="button secondary" type="button" aria-label="Previous page" disabled={pageNumber <= 1} onClick={() => setPageNumber(pageNumber - 1)}>Previous</button>
                    <label>Page <input aria-label="PDF page number" type="number" min="1" max={document.numPages} value={pageNumber} onChange={(event) => setPageNumber(Math.max(1, Math.min(document.numPages, Number(event.target.value) || 1)))} /> of {document.numPages}</label>
                    <button className="button secondary" type="button" aria-label="Next page" disabled={pageNumber >= document.numPages} onClick={() => setPageNumber(pageNumber + 1)}>Next</button>
                    <button className="button secondary" type="button" aria-label="Zoom out" onClick={() => setZoom(Math.max(0.25, zoom - 0.1))}>−</button>
                    <span>{Math.round(zoom * 100)}%</span>
                    <button className="button secondary" type="button" aria-label="Zoom in" onClick={() => setZoom(Math.min(3, zoom + 0.1))}>+</button>
                    <button className="button secondary" type="button" onClick={() => void fitWidth()}>Fit width</button>
                </div>
                <div className="pdf-canvas-wrap" ref={container}><canvas ref={canvas} aria-label={`PDF page ${pageNumber}`} /></div>
            </div>}
        </section>
    );
}