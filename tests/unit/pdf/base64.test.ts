import { describe, expect, test } from 'vitest';
import { decodePdfBase64 } from '../../../src/core/pdf/base64';

describe('Base64 PDF input validation', () => {
    test('accepts whitespace and PDF data URIs', () => {
        const bytes = decodePdfBase64('data:application/pdf;base64,JVBERi0xLjQ=', 100);
        expect(new TextDecoder().decode(bytes)).toBe('%PDF-1.4');
    });

    test('rejects invalid Base64, non-PDF content, and oversized input', () => {
        expect(() => decodePdfBase64('%%%=', 100)).toThrow(/base64/i);
        expect(() => decodePdfBase64('bm90IGEgcGRm', 100)).toThrow(/PDF/i);
        expect(() => decodePdfBase64('JVBERi0xLjQ=', 4)).toThrow(/size limit/i);
    });
});