import { describe, expect, test } from 'vitest';
import { decodeJwt } from '../../../src/core/jwt/decode';

function segment(value: unknown): string {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

describe('decode-only JWT parsing', () => {
    test('decodes Unicode header and claims without verifying the signature', () => {
        const token = `${segment({ alg: 'none' })}.${segment({ name: 'Zoë', exp: 123 })}.c2ln`;
        expect(decodeJwt(token)).toEqual({
            header: { alg: 'none' },
            payload: { name: 'Zoë', exp: 123 },
            signature: 'c2ln',
        });
    });

    test('rejects malformed segments and non-object JSON', () => {
        expect(() => decodeJwt('a.b')).toThrow(/three/i);
        expect(() => decodeJwt('a.b.c.d.e')).toThrow(/JWE.*not supported/i);
        expect(() => decodeJwt('!.e30.sig')).toThrow(/base64url/i);
        expect(() => decodeJwt(`${segment([])}.${segment({})}.sig`)).toThrow(/object/i);
    });
});