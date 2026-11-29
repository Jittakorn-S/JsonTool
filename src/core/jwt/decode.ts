export interface DecodedJwt {
    header: Record<string, unknown>;
    payload: Record<string, unknown>;
    signature: string;
}

function decodeSegment(segment: string): Uint8Array {
    if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment) || segment.length % 4 === 1) {
        throw new Error('JWT contains an invalid Base64URL segment');
    }
    const base64 = segment.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - segment.length % 4) % 4);
    let binary: string;
    try {
        binary = atob(base64);
    } catch {
        throw new Error('JWT contains invalid Base64URL data');
    }
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function decodeObject(segment: string, label: string): Record<string, unknown> {
    let value: unknown;
    try {
        value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(decodeSegment(segment))) as unknown;
    } catch (error) {
        if (error instanceof SyntaxError) throw new Error(`JWT ${label} is not valid JSON`);
        if (error instanceof TypeError) throw new Error(`JWT ${label} is not valid UTF-8`);
        if (error instanceof Error && error.message.includes('Base64URL')) throw error;
        throw new Error(`JWT ${label} could not be decoded`);
    }
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error(`JWT ${label} must be a JSON object`);
    }
    return value as Record<string, unknown>;
}

export function decodeJwt(token: string): DecodedJwt {
    const segments = token.split('.');
    if (segments.length === 5) throw new Error('Five-part JWE tokens are not supported in v1.0');
    if (segments.length !== 3 || segments.some((segment) => !segment)) {
        throw new Error('JWT must contain exactly three non-empty compact segments');
    }
    const [encodedHeader, encodedPayload, signature] = segments;
    decodeSegment(signature);
    return {
        header: decodeObject(encodedHeader, 'header'),
        payload: decodeObject(encodedPayload, 'payload'),
        signature,
    };
}