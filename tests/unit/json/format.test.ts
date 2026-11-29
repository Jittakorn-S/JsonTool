import { describe, expect, test } from 'vitest';
import { formatJson, minifyJson, validateJson } from '../../../src/core/json/format';

describe('JSON formatting', () => {
  test('sorts nested object keys without changing array order or values', () => {
    const output = formatJson('{"z":[{"b":2,"a":1},true],"a":null}', {
      indent: 2,
      sortKeys: true,
    });

    expect(output).toBe('{\n  "a": null,\n  "z": [\n    {\n      "a": 1,\n      "b": 2\n    },\n    true\n  ]\n}');
  });

  test('minifies valid JSON without changing its parsed value', () => {
    const source = '{ "unicode": "π", "value": 1 }';
    expect(JSON.parse(minifyJson(source))).toEqual(JSON.parse(source));
  });

  test('reports empty and malformed inputs as invalid', () => {
    expect(validateJson('').valid).toBe(false);
    expect(validateJson('{"broken":}').valid).toBe(false);
    expect(validateJson('{"ok":true}').valid).toBe(true);
  });
});
