import { describe, expect, test } from 'vitest';
import { inspectImage } from '../../../src/core/image/inspect';

describe('image signature inspection', () => {
  test.each([
    ['photo.JPG', [0xff, 0xd8, 0xff], 'JPEG', '.jpg, .jpeg', true],
    ['photo.jpeg', [0xff, 0xd8, 0xff], 'JPEG', '.jpg, .jpeg', true],
    ['photo.png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'PNG', '.png', true],
    ['photo.gif', [0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 'GIF', '.gif', true],
    ['photo.webp', [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], 'WebP', '.webp', true],
    ['photo.bmp', [0x42, 0x4d], 'BMP', '.bmp', true],
    ['photo.tif', [0x49, 0x49, 0x2a, 0], 'TIFF', '.tif, .tiff', true],
    ['photo.tiff', [0x4d, 0x4d, 0, 0x2a], 'TIFF', '.tif, .tiff', true],
    ['photo.png', [0xff, 0xd8, 0xff], 'JPEG', '.jpg, .jpeg', false],
    ['photo', [0xff, 0xd8, 0xff], 'JPEG', '.jpg, .jpeg', false],
  ])('inspects %s', (name, bytes, type, extensions, matches) => {
    expect(inspectImage(name, new Uint8Array(bytes))).toEqual({ type, extensions, matches });
  });

  test.each([
    [],
    [0x89, 0x50, 0x4e, 0x47],
    [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45],
  ])('does not classify unrecognized or truncated signatures', (...bytes) => {
    expect(inspectImage('file.png', new Uint8Array(bytes))).toBeNull();
  });
});
