import { describe, expect, test } from 'vitest';
import { compareJson, compareJsonLines } from '../../../src/core/json/compare';

const defaults = { ignoredPaths: [], ignoreNull: false };

describe('line JSON comparison', () => {
  test.each(['left', 'right'])('filters ignored descendants when the object is on the %s of a type change', (side) => {
    const object = { node: { secret: 1, noise: null } };
    const array = { node: [] };
    const left = side === 'left' ? object : array;
    const right = side === 'right' ? object : array;
    const result = compareJsonLines(left, right, { ignoredPaths: ['/node/secret'], ignoreNull: true });
    expect(result.canonicalLeft).toBe(JSON.stringify(side === 'left' ? { node: {} } : array, null, 2));
    expect(result.canonicalRight).toBe(JSON.stringify(side === 'right' ? { node: {} } : array, null, 2));
    expect(result.equal).toBe(false);
    expect(result.formattedLeft).toBe(JSON.stringify(left, null, 2));
    expect(result.formattedRight).toBe(JSON.stringify(right, null, 2));
    expect(object).toEqual({ node: { secret: 1, noise: null } });
    expect(array).toEqual({ node: [] });
    for (const row of result.rows) {
      if (row.left) expect(result.canonicalLeft.split('\n')[row.left.number - 1]).toBe(row.left.text);
      if (row.right) expect(result.canonicalRight.split('\n')[row.right.number - 1]).toBe(row.right.text);
    }
  });
});

describe('structural JSON comparison', () => {
  test('ignores object insertion order but preserves array order', () => {
    expect(compareJson({ a: 1, b: 2 }, { b: 2, a: 1 }, defaults).equal).toBe(true);
    const result = compareJson([1, 2], [2, 1], defaults);
    expect(result.equal).toBe(false);
    expect(result.modified).toBe(2);
  });

  test('distinguishes missing, null, strings, numbers, booleans, and zero', () => {
    const result = compareJson(
      { nullable: null, number: 1, flag: false },
      { number: '1', flag: 0 },
      defaults,
    );
    expect(result.removed).toBe(1);
    expect(result.modified).toBe(2);
    expect(result.differences.map((item) => item.path)).toEqual([
      '/nullable',
      '/number',
      '/flag',
    ]);
  });

  test('treats inherited property names as missing JSON keys', () => {
    const value = JSON.parse('{"constructor":1,"toString":2,"__proto__":3}');
    expect(compareJson(value, {}, defaults).differences).toEqual([
      { path: '/constructor', kind: 'removed', oldValue: 1 },
      { path: '/toString', kind: 'removed', oldValue: 2 },
      { path: '/__proto__', kind: 'removed', oldValue: 3 },
    ]);
    expect(compareJson({}, value, defaults).differences).toEqual([
      { path: '/constructor', kind: 'added', newValue: 1 },
      { path: '/toString', kind: 'added', newValue: 2 },
      { path: '/__proto__', kind: 'added', newValue: 3 },
    ]);
  });

  test('escapes object keys using RFC 6901 and ignores exact pointers', () => {
    const result = compareJson(
      { 'a/b': { '~key': 1 }, ignored: 1 },
      { 'a/b': { '~key': 2 }, ignored: 2 },
      { ignoredPaths: ['/ignored'], ignoreNull: false },
    );
    expect(result.differences).toEqual([
      { path: '/a~1b/~0key', kind: 'modified', oldValue: 1, newValue: 2 },
    ]);
  });

  test('ignores null-valued paths only when ignoreNull is enabled', () => {
    expect(compareJson({ value: null }, {}, defaults).removed).toBe(1);
    expect(compareJson({ value: null }, {}, { ...defaults, ignoreNull: true }).equal).toBe(true);
  });
});
