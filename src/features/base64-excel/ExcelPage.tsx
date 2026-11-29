import { useEffect, useRef, useState } from 'react';
import ExcelJS, { type Cell } from 'exceljs';
import officeCrypto from 'officecrypto-tool';
import { Buffer } from 'buffer';
import type { CSSProperties } from 'react';

function columnName(index: number) {
    let name = '';
    while (index > 0) {
        index -= 1;
        name = String.fromCharCode(65 + index % 26) + name;
        index = Math.floor(index / 26);
    }
    return name;
}

function cellColor(color?: { argb?: string }) {
    const argb = color?.argb;
    return argb && /^[\da-f]{8}$/i.test(argb) ? `#${argb.slice(2)}` : undefined;
}

function cellBorder(border?: { style?: string; color?: { argb?: string } }) {
    if (!border?.style) return undefined;
    const style = /double/i.test(border.style) ? 'double' : /dot|hair/i.test(border.style) ? 'dotted' : /dash/i.test(border.style) ? 'dashed' : 'solid';
    const width = /thick/i.test(border.style) ? 3 : /medium/i.test(border.style) ? 2 : 1;
    return `${width}px ${style} ${cellColor(border.color) ?? '#000'}`;
}

function cellStyle(cell: Cell): CSSProperties {
    const { alignment, border, fill, font } = cell;
    const style: CSSProperties = {};
    const color = cellColor(font?.color);
    if (font?.name) style.fontFamily = font.name;
    if (font?.size) style.fontSize = `${font.size}pt`;
    if (font?.bold) style.fontWeight = 'bold';
    if (font?.italic) style.fontStyle = 'italic';
    if (font?.underline || font?.strike) style.textDecoration = [font.underline && font.underline !== 'none' ? 'underline' : '', font.strike ? 'line-through' : ''].filter(Boolean).join(' ');
    if (color) style.color = color;
    if (fill?.type === 'pattern' && fill.pattern === 'solid') {
        const backgroundColor = cellColor(fill.fgColor);
        if (backgroundColor) style.backgroundColor = backgroundColor;
    }
    if (alignment?.horizontal === 'left' || alignment?.horizontal === 'center' || alignment?.horizontal === 'right' || alignment?.horizontal === 'justify') style.textAlign = alignment.horizontal;
    if (alignment?.vertical) style.verticalAlign = alignment.vertical === 'middle' ? 'middle' : alignment.vertical;
    if (alignment?.wrapText) style.whiteSpace = 'normal';
    if (border) {
        style.borderTop = cellBorder(border.top);
        style.borderRight = cellBorder(border.right);
        style.borderBottom = cellBorder(border.bottom);
        style.borderLeft = cellBorder(border.left);
    }
    return style;
}

function mergeBounds(reference: string) {
    const match = reference.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/i);
    if (!match) return null;
    const columnNumber = (name: string) => [...name.toUpperCase()].reduce((number, letter) => number * 26 + letter.charCodeAt(0) - 64, 0);
    return { startColumn: columnNumber(match[1]), startRow: Number(match[2]), endColumn: columnNumber(match[3]), endRow: Number(match[4]) };
}

export default function ExcelPage() {
    const [input, setInput] = useState('');
    const [password, setPassword] = useState('');
    const [workbook, setWorkbook] = useState<ExcelJS.Workbook | null>(null);
    const [sheetIndex, setSheetIndex] = useState(0);
    const [error, setError] = useState('');
    const [status, setStatus] = useState('Paste Base64 content to preview an Excel workbook');
    const [loading, setLoading] = useState(false);
    const bytes = useRef<Uint8Array | null>(null);
    const sequence = useRef(0);

    useEffect(() => () => { sequence.current += 1; }, []);

    function reset() {
        sequence.current += 1;
        bytes.current = null;
        setWorkbook(null);
        setLoading(false);
        setError('');
        setStatus('Paste Base64 content to preview an Excel workbook');
    }

    async function preview() {
        const request = ++sequence.current;
        bytes.current = null;
        setWorkbook(null);
        setError('');
        setLoading(true);
        setStatus('Loading workbook...');
        try {
            let encoded = input.trim();
            if (/^data:/i.test(encoded)) {
                const match = encoded.match(/^data:application\/(?:vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|octet-stream);base64,([\s\S]*)$/i);
                if (!match) throw new Error('Expected an Excel Base64 data URI');
                encoded = match[1];
            }
            encoded = encoded.replace(/\s/g, '');
            if (!encoded || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}(?:==)?|[A-Za-z0-9+/]{3}=?|[A-Za-z0-9+/]{4})?$/.test(encoded)) throw new Error('Input contains invalid Base64 data');
            if (Math.floor(encoded.replace(/=+$/, '').length * 3 / 4) > 25 * 1024 * 1024) throw new Error('Excel file exceeds the 25 MB size limit');
            const binary = atob(encoded);
            const original = Uint8Array.from(binary, (character) => character.charCodeAt(0));
            let data = Buffer.from(original);
            if (data[0] === 0xd0 && data[1] === 0xcf) {
                if (!officeCrypto.isEncrypted(data)) throw new Error('Only XLSX workbooks are supported');
                if (!password) throw new Error('This workbook requires a password');
                data = await officeCrypto.decrypt(data, { password });
            }
            if (data[0] !== 0x50 || data[1] !== 0x4b) throw new Error('Decoded content is not an XLSX workbook');
            const result = new ExcelJS.Workbook();
            await result.xlsx.load(Uint8Array.from(data).buffer);
            if (!result.worksheets.length) throw new Error('Workbook has no worksheets');
            if (sequence.current !== request) return;
            bytes.current = original;
            setWorkbook(result);
            setSheetIndex(0);
            setStatus(`${result.worksheets.length} sheet${result.worksheets.length === 1 ? '' : 's'} loaded`);
        } catch (reason) {
            if (sequence.current !== request) return;
            setError(reason instanceof Error ? reason.message : 'Could not load this workbook');
            setStatus('Excel preview failed');
        } finally {
            if (sequence.current === request) setLoading(false);
        }
    }

    async function importText(file?: File) {
        if (!file) return;
        if (file.size > 40 * 1024 * 1024) { setError('Base64 file exceeds the 40 MB encoded input limit'); return; }
        const text = await file.text();
        reset();
        setInput(text);
        setStatus(`Imported ${file.name}`);
    }

    function download() {
        if (!bytes.current) return;
        const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes.current).buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'workbook.xlsx';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    const sheet = workbook?.worksheets[sheetIndex];
    const rowCount = Math.min(sheet?.rowCount ?? 0, 200);
    const columnCount = Math.min(sheet?.columnCount ?? 0, 50);
    const merges = sheet?.model.merges.map(mergeBounds).filter((merge) => merge !== null) ?? [];
    const mergedCells = new Map<number, typeof merges[number] | null>();
    for (const merge of merges) {
        for (let row = Math.max(1, merge.startRow); row <= Math.min(rowCount, merge.endRow); row += 1) {
            for (let column = Math.max(1, merge.startColumn); column <= Math.min(columnCount, merge.endColumn); column += 1) {
                mergedCells.set((row - 1) * columnCount + column, row === merge.startRow && column === merge.startColumn ? merge : null);
            }
        }
    }
    return <section className="page tool-page" aria-labelledby="excel-title">
        <div className="tool-heading"><div><p className="eyebrow">EXCEL</p><h1 id="excel-title">Base64 to Excel</h1></div><span className="muted-note">XLSX only · Maximum decoded size: 25 MB</span></div>
        <label className="field-label" htmlFor="excel-base64">Base64 or Excel data URI</label>
        <textarea id="excel-base64" aria-label="Base64 Excel input" className="base64-input" spellCheck={false} value={input} onChange={(event) => { reset(); setInput(event.target.value); }} placeholder="Paste Base64 or an Excel data URI..." />
        <label className="excel-password">Password (optional)<input type="password" autoComplete="off" value={password} onChange={(event) => { reset(); setPassword(event.target.value); }} /></label>
        <div className="action-row">
            <button className="button primary" type="button" disabled={loading} onClick={() => void preview()}>{loading ? 'Loading...' : 'Preview Excel'}</button>
            <label className="button secondary file-button">Import text<input aria-label="Import Base64 text file" type="file" accept=".txt,text/plain" onChange={(event) => void importText(event.currentTarget.files?.[0])} /></label>
            <button className="button secondary" type="button" disabled={!workbook} onClick={download}>Download Excel</button>
            <button className="button quiet" type="button" onClick={() => { reset(); setInput(''); setPassword(''); setStatus('Cleared'); }}>Clear</button>
            <span className="status-text" role="status" aria-live="polite">{status}</span>
        </div>
        {error && <p className="error-message" role="alert">{error}</p>}
        {sheet && <div className="excel-viewer">
            <div className="excel-controls"><label>Sheet <select aria-label="Excel sheet" value={sheetIndex} onChange={(event) => setSheetIndex(Number(event.target.value))}>{workbook.worksheets.map((item, index) => <option key={item.id} value={index}>{item.name}</option>)}</select></label>
                {(sheet.rowCount > rowCount || sheet.columnCount > columnCount) && <span className="muted-note">Showing first {rowCount} rows and {columnCount} columns</span>}</div>
            <div className="excel-table-wrap"><table aria-label={`${sheet.name} preview`}><colgroup><col className="excel-row-number-column" />{Array.from({ length: columnCount }, (_, column) => <col key={column} style={{ width: `${(sheet.getColumn(column + 1).width ?? 8.43) * 7 + 5}px` }} />)}</colgroup><thead><tr><th aria-hidden="true"></th>{Array.from({ length: columnCount }, (_, column) => <th key={column} scope="col">{columnName(column + 1)}</th>)}</tr></thead><tbody>{Array.from({ length: rowCount }, (_, rowIndex) => {
                const row = rowIndex + 1;
                return <tr key={row} style={sheet.getRow(row).height ? { height: `${sheet.getRow(row).height! * 4 / 3}px` } : undefined}><th scope="row">{row}</th>{Array.from({ length: columnCount }, (_, columnIndex) => {
                    const column = columnIndex + 1;
                    const merged = mergedCells.get((row - 1) * columnCount + column);
                    if (merged === null) return null;
                    const cell = sheet.getRow(row).getCell(column);
                    return <td key={column} colSpan={merged ? Math.min(merged.endColumn, columnCount) - column + 1 : undefined} rowSpan={merged ? Math.min(merged.endRow, rowCount) - row + 1 : undefined} style={cellStyle(cell)}>{cell.text}</td>;
                })}</tr>;
            })}</tbody></table></div>
        </div>}
    </section>;
}