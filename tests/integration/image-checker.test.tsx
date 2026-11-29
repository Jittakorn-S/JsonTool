import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import App from '../../src/app/App';

vi.mock('../../src/components/editor/CodeEditor', () => ({
  default: () => <textarea aria-label="JSON input" />,
}));

afterEach(cleanup);

test('navigates to the image checker and reports the actual format of a mismatched file', async () => {
  render(<App />);
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Main navigation' }))
    .getByRole('button', { name: 'Image Type Checker' }));
  const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'photo.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText('Choose image file'), { target: { files: [file] } });
  await waitFor(() => expect(screen.getByText(/does not match/i)).toBeTruthy());
  expect(screen.getByText('Detected type: JPEG')).toBeTruthy();
  expect(screen.getByText(/\.jpg, \.jpeg/)).toBeTruthy();
});

test('reports matching and unknown files and clears an earlier result', async () => {
  render(<App />);
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Main navigation' }))
    .getByRole('button', { name: 'Image Type Checker' }));
  const input = screen.getByLabelText('Choose image file');
  fireEvent.change(input, { target: { files: [new File([new Uint8Array([0x42, 0x4d])], 'photo.bmp')] } });
  await waitFor(() => expect(screen.getByText(/extension matches/i)).toBeTruthy());
  fireEvent.change(input, { target: { files: [new File(['unknown'], 'photo.png')] } });
  await waitFor(() => expect(screen.getByText(/unknown image type/i)).toBeTruthy());
  expect(screen.queryByText(/extension matches/i)).toBeNull();
});
