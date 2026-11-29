import { describe, expect, test } from 'vitest';
import { runJsonOperation } from '../../../src/core/json/operations';

describe('JSON worker operations', () => {
    test('formats inputs and aligns inserted lines without changing trailing context', () => {
        const result = runJsonOperation('compare', {
            left: '{"a":1,"c":3,"d":4}',
            right: '{"a":1,"b":2,"c":3,"d":4}',
        });
        expect(result).toMatchObject({
            equal: false, added: 1, removed: 0, modified: 0,
            formattedLeft: '{\n  "a": 1,\n  "c": 3,\n  "d": 4\n}',
            rows: [
                { kind: 'unchanged', left: { number: 1, text: '{' }, right: { number: 1, text: '{' } },
                { kind: 'unchanged', left: { number: 2, text: '  "a": 1,' }, right: { number: 2, text: '  "a": 1,' } },
                { kind: 'added', left: null, right: { number: 3, text: '  "b": 2,' } },
                { kind: 'unchanged', left: { number: 3, text: '  "c": 3,' }, right: { number: 4, text: '  "c": 3,' } },
                { kind: 'unchanged', left: { number: 4, text: '  "d": 4' }, right: { number: 5, text: '  "d": 4' } },
                { kind: 'unchanged', left: { number: 5, text: '}' }, right: { number: 6, text: '}' } },
            ],
        });
    });

    test('compares canonical lines with ignore options without removing editor data', () => {
        const left = '{"z":null,"b":2,"a":1,"meta":{"x":1}}';
        const right = '{"meta":{"x":9},"a":1,"b":2}';
        expect(runJsonOperation('compare', {
            left, right, ignoredPaths: ['/meta/x'], ignoreNull: true,
        })).toMatchObject({
            equal: true, added: 0, removed: 0, modified: 0,
            formattedLeft: JSON.stringify(JSON.parse(left), null, 2),
            formattedRight: JSON.stringify(JSON.parse(right), null, 2),
        });
        expect(runJsonOperation('compare', { left: '{"b":2,"a":1}', right: '{ "a": 1, "b": 2 }' }))
            .toMatchObject({ equal: true, added: 0, removed: 0, modified: 0 });
    });

    test('numbers rows against explicit canonical sources while retaining original editor data', () => {
        const left = '{"ignored":{"before":true},"b":2,"a":1}';
        const right = '{"b":3,"a":1,"ignored":{"before":false}}';
        const result = runJsonOperation('compare', { left, right, ignoredPaths: ['/ignored'] }) as {
            formattedLeft: string; formattedRight: string; canonicalLeft: string; canonicalRight: string;
            rows: { left: { number: number; text: string } | null; right: { number: number; text: string } | null }[];
        };
        expect(result.formattedLeft).toBe(JSON.stringify(JSON.parse(left), null, 2));
        expect(result.formattedRight).toBe(JSON.stringify(JSON.parse(right), null, 2));
        expect(result.canonicalLeft).toBe('{\n  "a": 1,\n  "b": 2\n}');
        expect(result.canonicalRight).toBe('{\n  "a": 1,\n  "b": 3\n}');
        for (const row of result.rows) {
            if (row.left) expect(result.canonicalLeft.split('\n')[row.left.number - 1]).toBe(row.left.text);
            if (row.right) expect(result.canonicalRight.split('\n')[row.right.number - 1]).toBe(row.right.text);
        }
    });

    test.each(['left', 'right'])('filters ignored descendants in newly added or removed containers on %s', (side) => {
        const input = '{"new":{"secret":1,"keep":2},"list":[{"secret":3,"keep":4},null]}';
        const result = runJsonOperation('compare', {
            left: '{}', right: '{}', [side]: input,
            ignoredPaths: ['/new/secret', '/list/0/secret'], ignoreNull: true,
        }) as { canonicalLeft: string; canonicalRight: string; formattedLeft: string; formattedRight: string };
        const canonical = side === 'left' ? result.canonicalLeft : result.canonicalRight;
        expect(JSON.parse(canonical)).toEqual({ new: { keep: 2 }, list: [{ keep: 4 }] });
        expect(side === 'left' ? result.formattedLeft : result.formattedRight).toBe(JSON.stringify(JSON.parse(input), null, 2));
    });

    test('dispatches format, validation, compare, and declarative assertions', () => {
        expect(runJsonOperation('format', { input: '{"b":1}', options: { indent: 2, sortKeys: true } }))
            .toBe(JSON.stringify({ b: 1 }, null, 2));
        expect(runJsonOperation('validate', { input: '{' })).toMatchObject({ valid: false });
        expect(runJsonOperation('parse', { input: '{"ok":true}' })).toEqual({ ok: true });
        expect(runJsonOperation('decodePdf', { input: 'JVBERi0xLjQ=', maxBytes: 100 }))
            .toEqual(new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]));
        expect(runJsonOperation('compare', { left: '{"a":1}', right: '{"a":2}' }))
            .toMatchObject({ equal: false, modified: 1 });
        expect(runJsonOperation('assert', {
            input: '{"ok":true}',
            tests: [{ path: '/ok', operator: 'equals', expected: true }],
        })).toMatchObject([{ status: 'passed' }]);
    });

    test('aligns repeated array lines and removed lines with unchanged context', () => {
        const inserted = runJsonOperation('compare', { left: '[1,2,1,3]', right: '[1,9,2,1,3]' });
        expect(inserted).toMatchObject({ added: 1, removed: 0, modified: 0, alignmentLimited: false });
        const removed = runJsonOperation('compare', { left: '{"a":1,"b":2,"c":3}', right: '{"a":1,"c":3}' });
        expect(removed).toMatchObject({ added: 0, removed: 1, modified: 0 });
    });

    test('bounds divergent alignment and result size without truncating formatted inputs or counts', () => {
        const left = Array.from({ length: 5000 }, (_, index) => index);
        const right = Array.from({ length: 5000 }, (_, index) => index + 10000);
        const result = runJsonOperation('compare', { left: JSON.stringify(left), right: JSON.stringify(right) });
        expect(result).toMatchObject({
            alignmentLimited: true, totalRows: 5002, modified: 5000,
            formattedLeft: JSON.stringify(left, null, 2), formattedRight: JSON.stringify(right, null, 2),
        });
        expect((result as { rows: unknown[] }).rows.length).toBe(2000);
    });

    test('identifies the invalid document without returning partial formatting', () => {
        expect(() => runJsonOperation('compare', { left: '{}', right: '{' })).toThrow(/Document B: invalid JSON/);
        expect(() => runJsonOperation('compare', { left: '{', right: '{}' })).toThrow(/Document A: invalid JSON/);
    });

    test('rejects overflowing JSON numbers rather than auto-formatting them to null', () => {
        expect(() => runJsonOperation('compare', { left: '{"amount":1e400}', right: '{}' })).toThrow(/Document A:.*numeric range/i);
    });

    test.each(['9007199254740993', '-9007199254740993', '9.007199254740993e15'])('rejects unsafe integer %s on either side before returning formatting', (number) => {
        for (const side of ['left', 'right']) {
            expect(() => runJsonOperation('compare', { left: '{}', right: '{}', [side]: `{"id":${number}}` }))
                .toThrow(/safe integer range.*JSON strings.*neither document was changed/i);
        }
    });

    test('accepts safe integer boundaries, fractions, and number-like strings', () => {
        const input = '{"max":9007199254740991,"min":-9007199254740991,"fraction":1.5,"text":"9007199254740993 1e400"}';
        expect(runJsonOperation('compare', { left: input, right: input })).toMatchObject({ equal: true });
    });

    test('checks overwritten numeric tokens but skips escaped strings and numeric property names', () => {
        for (const number of ['9007199254740993', '1e400']) {
            expect(() => runJsonOperation('compare', { left: `{"id":${number},"id":1}`, right: '{"id":1}' }))
                .toThrow(/safe integer range|numeric range/i);
        }
        const input = JSON.stringify({ '9007199254740993': 'quoted "9007199254740993" \\ 1e400' });
        expect(runJsonOperation('compare', { left: input, right: input })).toMatchObject({ equal: true });
    });

    test('rejects unknown operations and malformed payloads', () => {
        expect(() => runJsonOperation('execute', {})).toThrow(/unknown operation/i);
        expect(() => runJsonOperation('format', { input: null })).toThrow(/input/i);
    });
});