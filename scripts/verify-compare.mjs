import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

let passed = 0;
let failed = 0;

function matchObject(actual, expected) {
    if (expected === null || typeof expected !== 'object') {
        assert.deepEqual(actual, expected);
        return;
    }
    assert.ok(actual !== null && typeof actual === 'object');
    if (Array.isArray(expected)) assert.ok(Array.isArray(actual));
    for (const key of Object.keys(expected)) {
        assert.ok(Object.hasOwn(actual, key), `Missing key: ${key}`);
        matchObject(actual[key], expected[key]);
    }
}

function test(name, check) {
    try {
        check();
        passed += 1;
        console.log(`PASS ${name}`);
    } catch (error) {
        failed += 1;
        console.error(`FAIL ${name}`, error);
    }
}
test.each = (cases) => (name, check) => {
    for (const value of cases) test(name.replace('%s', String(value)), () => check(value));
};

const shimKey = Symbol.for('devkit.compare.assertions');
globalThis[shimKey] = {
    describe: (_name, check) => check(),
    test,
    expect: (actual) => ({
        toBe: (expected) => assert.equal(actual, expected),
        toEqual: (expected) => assert.deepEqual(actual, expected),
        toMatchObject: (expected) => matchObject(actual, expected),
        toThrow: (expected) => assert.throws(actual, expected),
    }),
};

registerHooks({
    resolve(specifier, context, next) {
        if (specifier === 'vitest') return { url: 'devkit:assertions', shortCircuit: true };
        try {
            return next(specifier, context);
        } catch (error) {
            if (specifier.startsWith('.')) return next(`${specifier}.ts`, context);
            throw error;
        }
    },
    load(url, context, next) {
        if (url === 'devkit:assertions') {
            return {
                format: 'module', shortCircuit: true,
                source: "export const { describe, test, expect } = globalThis[Symbol.for('devkit.compare.assertions')];",
            };
        }
        return next(url, context);
    },
});

await import(new URL('../tests/unit/json/operations.test.ts', import.meta.url).href);
await import(new URL('../tests/unit/json/compare.test.ts', import.meta.url).href);

const { runJsonOperation } = await import(new URL('../src/core/json/operations.ts', import.meta.url).href);
test.each(['left', 'right'])('operation filters type-change descendants on %s without losing editor or report sources', (side) => {
    const object = '{"node":{"secret":1,"noise":null}}';
    const array = '{"node":[]}';
    const payload = {
        left: side === 'left' ? object : array,
        right: side === 'right' ? object : array,
        ignoredPaths: ['/node/secret'], ignoreNull: true,
    };
    const original = structuredClone(payload);
    const result = runJsonOperation('compare', payload);
    const report = JSON.parse(JSON.stringify(result));
    assert.equal(report.canonicalLeft, JSON.stringify(side === 'left' ? { node: {} } : { node: [] }, null, 2));
    assert.equal(report.canonicalRight, JSON.stringify(side === 'right' ? { node: {} } : { node: [] }, null, 2));
    assert.equal(result.equal, false);
    assert.equal(result.formattedLeft, JSON.stringify(JSON.parse(payload.left), null, 2));
    assert.equal(result.formattedRight, JSON.stringify(JSON.parse(payload.right), null, 2));
    assert.deepEqual(payload, original);
    for (const row of report.rows) {
        if (row.left) assert.equal(report.canonicalLeft.split('\n')[row.left.number - 1], row.left.text);
        if (row.right) assert.equal(report.canonicalRight.split('\n')[row.right.number - 1], row.right.text);
    }
});

test('comparison UI source uses multiline pointers and explicit canonical labels', () => {
    const source = readFileSync(new URL('../src/features/json-compare/ComparePage.tsx', import.meta.url), 'utf8');
    assert.match(source, /<textarea aria-label="Ignored JSON Pointers" rows=\{2\}/);
    assert.match(source, /<h1 id="compare-title">JSON Compare<\/h1>/);
    assert.match(source, />Canonical Document A<\/th>/);
    assert.match(source, />Canonical Document B<\/th>/);
    assert.match(source, /Canonical Document A line \$\{item.left.number\}/);
    assert.match(source, /Canonical Document B line \$\{item.right.number\}/);
    assert.ok(!source.includes('Ignored values are omitted'));
    const css = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');
    assert.match(css, /\.path-field textarea \{\s+width: min\(280px, 38vw\);\s+max-width: 100%;\s+resize: vertical;/);
    assert.match(css, /\.path-field textarea \{\s+width: 100%;/);
});

console.log(`${passed} passed, ${failed} failed. UI checks are source-only, not DOM tests.`);
delete globalThis[shimKey];
if (failed) process.exitCode = 1;