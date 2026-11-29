type ImageFormat = {
  type: string;
  extensions: string;
  suffixes: readonly string[];
  matches: (bytes: Uint8Array) => boolean;
};

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((value, index) => bytes[index] === value);
}

const formats: readonly ImageFormat[] = [
  { type: 'JPEG', extensions: '.jpg, .jpeg', suffixes: ['jpg', 'jpeg'], matches: (bytes) => startsWith(bytes, [0xff, 0xd8, 0xff]) },
  { type: 'PNG', extensions: '.png', suffixes: ['png'], matches: (bytes) => startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { type: 'GIF', extensions: '.gif', suffixes: ['gif'], matches: (bytes) => startsWith(bytes, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || startsWith(bytes, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]) },
  { type: 'WebP', extensions: '.webp', suffixes: ['webp'], matches: (bytes) => startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes.subarray(8), [0x57, 0x45, 0x42, 0x50]) },
  { type: 'BMP', extensions: '.bmp', suffixes: ['bmp'], matches: (bytes) => startsWith(bytes, [0x42, 0x4d]) },
  { type: 'TIFF', extensions: '.tif, .tiff', suffixes: ['tif', 'tiff'], matches: (bytes) => startsWith(bytes, [0x49, 0x49, 0x2a, 0]) || startsWith(bytes, [0x4d, 0x4d, 0, 0x2a]) },
];

export function inspectImage(name: string, bytes: Uint8Array): { type: string; extensions: string; matches: boolean } | null {
  const format = formats.find((candidate) => candidate.matches(bytes));
  if (!format) return null;
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  return { type: format.type, extensions: format.extensions, matches: format.suffixes.includes(extension) };
}
