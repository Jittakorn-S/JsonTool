import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { verifySingleHtml } from '../../scripts/verify-single-html.mjs';
import { scanSource } from '../../scripts/verify-security.mjs';

const temporaryDirectories = [];

function createDist(files) {
  const directory = mkdtempSync(join(tmpdir(), 'devkit-dist-'));
  temporaryDirectories.push(directory);
  for (const [name, content] of Object.entries(files)) {
    const path = join(directory, name);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, content);
  }
  return directory;
}

afterEach(() => {
  while (temporaryDirectories.length) {
    rmSync(temporaryDirectories.pop(), { recursive: true, force: true });
  }
});

test('accepts one self-contained HTML artifact', () => {
  const dist = createDist({
    'DevKitLocal.html': '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; worker-src blob:"></head></html>',
  });
  assert.deepEqual(verifySingleHtml(dist), []);
});

test('rejects blob script execution while allowing blob workers', () => {
  const dist = createDist({
    'DevKitLocal.html': '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' blob:; worker-src blob:">',
  });
  assert.ok(verifySingleHtml(dist).some((issue) => issue.includes('script-src') && issue.includes('blob:')));
});

test('rejects missing HTML and sibling runtime assets', () => {
  const missing = createDist({});
  assert.ok(verifySingleHtml(missing).some((issue) => issue.includes('missing')));

  const extra = createDist({
    'DevKitLocal.html': '<!doctype html><html></html>',
    'assets/app.js': 'export {};',
  });
  assert.ok(verifySingleHtml(extra).some((issue) => issue.includes('assets/app.js')));
});

test('rejects external URLs and sibling asset references in the artifact', () => {
  const dist = createDist({
    'DevKitLocal.html': '<script src="https://example.invalid/app.js"></script><link href="./app.css" rel="stylesheet">',
  });
  const issues = verifySingleHtml(dist);
  assert.ok(issues.some((issue) => issue.includes('external')));
  assert.ok(issues.some((issue) => issue.includes('sibling')));
});

test('flags source network APIs, unsafe HTML injection, and dynamic code execution', () => {
  const issues = scanSource('fetch("/api"); element.innerHTML = userValue; new Function("return 1")();');
  assert.ok(issues.some((issue) => issue.includes('fetch')));
  assert.ok(issues.some((issue) => issue.includes('innerHTML')));
  assert.ok(issues.some((issue) => issue.includes('new Function')));
});

test('allows safe text-node updates and ordinary local parsing', () => {
  assert.deepEqual(scanSource('element.textContent = value; JSON.parse(text);'), []);
});
