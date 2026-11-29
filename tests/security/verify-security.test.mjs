import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { scanSource, verifyDependencies } from '../../scripts/verify-security.mjs';

const temporaryFiles = [];

function createPackageJson(content) {
    const path = join(mkdtempSync(join(tmpdir(), 'devkit-pkg-')), 'package.json');
    writeFileSync(path, JSON.stringify(content));
    temporaryFiles.push(path);
    return path;
}

afterEach(() => {
    while (temporaryFiles.length) {
        rmSync(temporaryFiles.pop(), { force: true });
    }
});

test('allows theme-only persistence in localStorage', () => {
    assert.deepEqual(
        scanSource('localStorage.setItem("devkit-local-theme", value); localStorage.getItem("devkit-local-theme");'),
        [],
    );
});

test('flags localStorage/sessionStorage keys that are not theme-related', () => {
    const issues = scanSource('localStorage.setItem("recentInput", userJson); sessionStorage.getItem("draft");');
    assert.ok(issues.some((issue) => issue.includes('recentInput')));
    assert.ok(issues.some((issue) => issue.includes('draft')));
});

test('rejects user-content keys containing theme without matching the preference key', () => {
    const issues = scanSource('localStorage.setItem("theme-user-json", userJson); sessionStorage.setItem("devkit-local-theme-draft", userJson);');
    assert.ok(issues.some((issue) => issue.includes('theme-user-json')));
    assert.ok(issues.some((issue) => issue.includes('devkit-local-theme-draft')));
});

test('flags indexedDB, cookie writes, and dynamic storage keys', () => {
    const issues = scanSource('indexedDB.open("db"); document.cookie = "a=b"; localStorage[key] = value;');
    assert.ok(issues.some((issue) => issue.includes('indexedDB')));
    assert.ok(issues.some((issue) => issue.includes('cookie')));
    assert.ok(issues.some((issue) => issue.includes('dynamic storage key')));
});

test('flags common analytics and telemetry call patterns', () => {
    const issues = scanSource('gtag("event", "x"); fbq("track"); mixpanel.track("x"); Sentry.init({});');
    assert.ok(issues.some((issue) => issue.includes('Google Analytics gtag')));
    assert.ok(issues.some((issue) => issue.includes('Facebook Pixel')));
    assert.ok(issues.some((issue) => issue.includes('Mixpanel')));
    assert.ok(issues.some((issue) => issue.includes('Sentry')));
});

test('flags external navigation and external resource references', () => {
    const issues = scanSource('window.open("https://example.invalid"); location.href = "http://example.invalid"; const el = <img src="https://example.invalid/x.png" />;');
    assert.ok(issues.some((issue) => issue.includes('window.open')));
    assert.ok(issues.some((issue) => issue.includes('location assignment')));
    assert.ok(issues.some((issue) => issue.includes('external resource reference')));
});

test('flags CSS @import of a remote stylesheet', () => {
    const issues = scanSource('@import url("https://fonts.example.invalid/font.css");');
    assert.ok(issues.some((issue) => issue.includes('CSS external import')));
});

test('allows local blob/object URLs and non-theme-looking but safe local operations', () => {
    assert.deepEqual(
        scanSource('const url = URL.createObjectURL(blob); link.href = url; link.download = "file.pdf";'),
        [],
    );
});

test('flags analytics/telemetry dependencies declared in package.json', () => {
    const path = createPackageJson({ dependencies: { react: '19.0.0' }, devDependencies: { 'mixpanel-browser': '2.0.0' } });
    const issues = verifyDependencies(path);
    assert.ok(issues.some((issue) => issue.includes('mixpanel-browser')));
});

test('accepts package.json with no analytics/telemetry dependencies', () => {
    const path = createPackageJson({ dependencies: { react: '19.0.0' }, devDependencies: { vitest: '5.0.0' } });
    assert.deepEqual(verifyDependencies(path), []);
});

test('polyfill elliptic dependencies use the corrected P-521 nonce', () => {
    const require = createRequire(import.meta.url);
    const digest = [...createHash('sha512').update('msg697').digest()];
    for (const consumer of ['browserify-sign', 'create-ecdh']) {
        const elliptic = createRequire(require.resolve(consumer))('elliptic');
        const curve = new elliptic.ec('p521');
        const signature = curve.sign(digest, 'c9afa9d845ba75166b5c215767b1d6934e50c3db36e89b127b8a622b120f6721', { msgBitLength: 512 });
        assert.equal(signature.r.toString(16), '1bef27ee555006314cac0babcf71434f417940f5cefe6a479838f553f26a8e007b269ce938a6234990884cab24ee29db8752c03a0b0fd009835a93bc238f6895d4f', consumer);
    }
});
