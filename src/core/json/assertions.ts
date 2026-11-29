export interface AssertionDefinition {
    name?: string;
    path: string;
    operator: string;
    expected?: unknown;
}

export interface AssertionResult extends AssertionDefinition {
    status: 'passed' | 'failed' | 'error';
    actual?: unknown;
    message?: string;
}

const OPERATORS = new Set([
    'exists', 'notExists', 'equals', 'notEquals', 'type', 'contains', 'length', 'greaterThan', 'lessThan',
]);

function parsePointer(path: string): string[] {
    if (path === '') return [];
    if (!path.startsWith('/')) throw new Error('JSON Pointer must be empty or start with /');
    return path.slice(1).split('/').map((part) => {
        if (/~(?![01])/.test(part)) throw new Error('JSON Pointer contains an invalid escape');
        return part.replaceAll('~1', '/').replaceAll('~0', '~');
    });
}

function resolvePointer(root: unknown, path: string): { exists: boolean; value: unknown } {
    let value = root;
    for (const part of parsePointer(path)) {
        if (Array.isArray(value)) {
            if (!/^(?:0|[1-9]\d*)$/.test(part)) return { exists: false, value: undefined };
            const index = Number(part);
            if (index >= value.length) return { exists: false, value: undefined };
            value = value[index];
        } else if (value !== null && typeof value === 'object' && Object.hasOwn(value, part)) {
            value = (value as Record<string, unknown>)[part];
        } else {
            return { exists: false, value: undefined };
        }
    }
    return { exists: true, value };
}

function jsonEqual(left: unknown, right: unknown): boolean {
    if (left === right) return true;
    if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false;
    if (Array.isArray(left) || Array.isArray(right)) {
        return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((item, index) => jsonEqual(item, right[index]));
    }
    const leftRecord = left as Record<string, unknown>;
    const rightRecord = right as Record<string, unknown>;
    const keys = Object.keys(leftRecord);
    return keys.length === Object.keys(rightRecord).length
        && keys.every((key) => Object.hasOwn(rightRecord, key) && jsonEqual(leftRecord[key], rightRecord[key]));
}

function valueType(value: unknown): string {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    return typeof value;
}

export function runAssertions(root: unknown, tests: AssertionDefinition[]): AssertionResult[] {
    return tests.map((definition) => {
        try {
            if (!definition || typeof definition.path !== 'string' || typeof definition.operator !== 'string') {
                throw new Error('Assertion requires a JSON Pointer path and operator');
            }
            if (!OPERATORS.has(definition.operator)) throw new Error(`Unknown operator: ${definition.operator}`);

            const resolved = resolvePointer(root, definition.path);
            const { operator, expected } = definition;
            let actual = resolved.value;
            let passed: boolean;

            switch (operator) {
                case 'exists': passed = resolved.exists; break;
                case 'notExists': passed = !resolved.exists; break;
                case 'equals': passed = resolved.exists && jsonEqual(actual, expected); break;
                case 'notEquals': passed = !resolved.exists || !jsonEqual(actual, expected); break;
                case 'type':
                    actual = resolved.exists ? valueType(actual) : 'missing';
                    passed = resolved.exists && actual === expected;
                    break;
                case 'contains':
                    passed = resolved.exists && (
                        (typeof actual === 'string' && typeof expected === 'string' && actual.includes(expected))
                        || (Array.isArray(actual) && actual.some((item) => jsonEqual(item, expected)))
                        || (actual !== null && typeof actual === 'object' && typeof expected === 'string' && Object.hasOwn(actual, expected))
                    );
                    break;
                case 'length': {
                    const length = typeof actual === 'string' || Array.isArray(actual)
                        ? actual.length
                        : actual !== null && typeof actual === 'object' ? Object.keys(actual).length : undefined;
                    actual = length;
                    passed = resolved.exists && length === expected;
                    break;
                }
                case 'greaterThan':
                    passed = resolved.exists && typeof actual === 'number' && typeof expected === 'number' && actual > expected;
                    break;
                case 'lessThan':
                    passed = resolved.exists && typeof actual === 'number' && typeof expected === 'number' && actual < expected;
                    break;
                default: passed = false;
            }

            return { ...definition, actual, status: passed ? 'passed' : 'failed' };
        } catch (error) {
            return {
                ...definition,
                status: 'error',
                message: error instanceof Error ? error.message : 'Invalid assertion',
            };
        }
    });
}