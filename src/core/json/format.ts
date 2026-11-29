export type JsonIndent = 2 | 4;

export interface FormatOptions {
  indent: JsonIndent;
  sortKeys: boolean;
}

export interface JsonValidationResult {
  valid: boolean;
  error?: string;
  line?: number;
  column?: number;
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, sortValue((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}

export function formatJson(input: string, options: FormatOptions): string {
  const parsed: unknown = JSON.parse(input);
  return JSON.stringify(options.sortKeys ? sortValue(parsed) : parsed, null, options.indent);
}

export function minifyJson(input: string): string {
  return JSON.stringify(JSON.parse(input));
}

export function validateJson(input: string): JsonValidationResult {
  if (!input.trim()) return { valid: false, error: 'Input is empty' };
  try {
    JSON.parse(input);
    return { valid: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON';
    const position = message.match(/position\s+(\d+)/i);
    if (!position) return { valid: false, error: message };

    const index = Number(position[1]);
    const before = input.slice(0, index);
    return {
      valid: false,
      error: message,
      line: before.split('\n').length,
      column: index - before.lastIndexOf('\n'),
    };
  }
}
