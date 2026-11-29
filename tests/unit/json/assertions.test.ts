import { describe, expect, test } from 'vitest';
import { runAssertions } from '../../../src/core/json/assertions';

describe('declarative JSON assertions', () => {
  test('supports all documented operators without evaluating user code', () => {
    const root = { user: { id: 1001, active: true, name: 'Ada' }, items: ['a', 'b', 'c'] };
    const results = runAssertions(root, [
      { path: '/user/id', operator: 'exists' },
      { path: '/user/missing', operator: 'notExists' },
      { path: '/user/id', operator: 'equals', expected: 1001 },
      { path: '/user/id', operator: 'notEquals', expected: 1002 },
      { path: '/user/active', operator: 'type', expected: 'boolean' },
      { path: '/user/name', operator: 'contains', expected: 'Ad' },
      { path: '/items', operator: 'length', expected: 3 },
      { path: '/user/id', operator: 'greaterThan', expected: 1000 },
      { path: '/user/id', operator: 'lessThan', expected: 1002 },
    ]);

    expect(results.map((result) => result.status)).toEqual(Array(9).fill('passed'));
  });

  test('reports invalid pointers and unknown operators as errors', () => {
    const results = runAssertions({}, [
      { path: '/invalid~escape', operator: 'exists' },
      { path: '/value', operator: 'script', expected: 'alert(1)' },
    ]);

    expect(results.map((result) => result.status)).toEqual(['error', 'error']);
  });
});
