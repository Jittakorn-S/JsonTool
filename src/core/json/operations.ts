import { runAssertions, type AssertionDefinition } from './assertions';
import { compareJsonLines } from './compare';
import { formatJson, minifyJson, validateJson, type FormatOptions } from './format';
import { decodePdfBase64 } from '../pdf/base64';

function record(value: unknown): Record<string, unknown> {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error('Operation payload must be an object');
    }
    return value as Record<string, unknown>;
}

function text(value: unknown, name = 'input'): string {
    if (typeof value !== 'string') throw new Error(`${name} must be a string`);
    return value;
}

export function runJsonOperation(operation: string, value: unknown): unknown {
    const payload = record(value);
    switch (operation) {
        case 'format':
            return formatJson(text(payload.input), {
                indent: payload.options && record(payload.options).indent === 4 ? 4 : 2,
                sortKeys: Boolean(payload.options && record(payload.options).sortKeys),
            } satisfies FormatOptions);
        case 'minify':
            return minifyJson(text(payload.input));
        case 'validate':
            return validateJson(text(payload.input));
        case 'parse':
            return JSON.parse(text(payload.input)) as unknown;
        case 'decodePdf': {
            const maxBytes = payload.maxBytes;
            if (typeof maxBytes !== 'number' || !Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
                throw new Error('maxBytes must be a positive safe integer');
            }
            return decodePdfBase64(text(payload.input), maxBytes);
        }
        case 'compare': {
            function parseDocument(input: unknown, name: string): unknown {
                try {
                    const source = text(input, name);
                    const document = JSON.parse(source) as unknown;
                    for (const [token] of source.matchAll(/"(?:\\[\s\S]|[^"\\])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g)) {
                        if (token.startsWith('"')) continue;
                        const number = Number(token);
                        if (!Number.isFinite(number)) throw new Error('Value exceeds the supported numeric range');
                        if (Number.isInteger(number) && !Number.isSafeInteger(number)) {
                            throw new Error('Value exceeds the safe integer range. Encode large integers as JSON strings to preserve precision; neither document was changed');
                        }
                    }
                    return document;
                } catch (error) {
                    throw new Error(`${name}: invalid JSON. ${error instanceof Error ? error.message : 'Could not parse input'}`);
                }
            }
            const ignoredPaths = Array.isArray(payload.ignoredPaths)
                ? payload.ignoredPaths.filter((path): path is string => typeof path === 'string')
                : [];
            return compareJsonLines(
                parseDocument(payload.left, 'Document A'),
                parseDocument(payload.right, 'Document B'),
                { ignoredPaths, ignoreNull: payload.ignoreNull === true },
            );
        }
        case 'assert': {
            const definitions = typeof payload.testDefinitions === 'string'
                ? record(JSON.parse(payload.testDefinitions) as unknown).tests
                : payload.tests;
            if (!Array.isArray(definitions)) throw new Error('test definitions must contain a tests array');
            return runAssertions(
                JSON.parse(text(payload.input)) as unknown,
                definitions as AssertionDefinition[],
            );
        }
        default:
            throw new Error(`Unknown operation: ${operation}`);
    }
}