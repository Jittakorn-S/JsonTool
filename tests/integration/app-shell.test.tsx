import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import App from '../../src/app/App';

vi.mock('../../src/components/editor/CodeEditor', () => ({
  default: ({ value, label, onChange }: { value: string; label: string; onChange?: (value: string) => void }) => (
    <textarea aria-label={label} value={value} onChange={(event) => onChange?.(event.currentTarget.value)} />
  ),
}));

afterEach(cleanup);
beforeEach(() => localStorage.removeItem('devkit-local-theme'));

test('renders the local-only DevKit Local shell', () => {
  render(<App />);
  expect(screen.getAllByText('DevKit Local', { exact: true }).length).toBeGreaterThan(0);
  expect(screen.getByText(/offline.*no network/i)).toBeTruthy();
});

test('starts in the formatter with default dark theme and no Overview', () => {
  render(<App />);
  const navigation = screen.getByRole('navigation', { name: 'Main navigation' });
  expect(screen.getByLabelText('JSON input')).toBeTruthy();
  expect(within(navigation).queryByRole('button', { name: 'Overview' })).toBeNull();
  expect(screen.queryByLabelText('Theme preference')).toBeNull();
  expect(document.documentElement.dataset.theme).toBe('dark');
});

test('sorts navigation alphabetically with Settings last', () => {
  render(<App />);
  const navigation = screen.getByRole('navigation', { name: 'Main navigation' });
  expect(within(navigation).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
    'Base64 to Excel',
    'Base64 to PDF',
    'Image Type Checker',
    'JSON Compare',
    'JSON Formatter',
    'JWT Decoder',
    'Settings',
  ]);
});

test('keeps saved theme preferences and allows updates from Settings', () => {
  localStorage.setItem('devkit-local-theme', 'light');
  render(<App />);
  expect(document.documentElement.dataset.theme).toBe('light');
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Main navigation' }))
    .getByRole('button', { name: 'Settings' }));
  fireEvent.click(within(screen.getByRole('group', { name: 'Theme' }))
    .getByRole('button', { name: 'Dark' }));
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(localStorage.getItem('devkit-local-theme')).toBe('dark');
});

test('maps Alt shortcuts to visible tool navigation', () => {
  render(<App />);
  const navigation = screen.getByRole('navigation', { name: 'Main navigation' });
  const items = [
    { key: '1', name: 'Base64 to Excel' },
    { key: '2', name: 'Base64 to PDF' },
    { key: '3', name: 'Image Type Checker' },
    { key: '4', name: 'JSON Compare' },
    { key: '5', name: 'JSON Formatter' },
    { key: '6', name: 'JWT Decoder' },
    { key: '7', name: 'Settings' },
  ];

  for (const item of items) {
    fireEvent.keyDown(window, { key: item.key, altKey: true });
    expect(within(navigation).getByRole('button', { name: item.name }).getAttribute('aria-current')).toBe('page');
  }

  fireEvent.keyDown(window, { key: '5', altKey: true });
  const input = screen.getByLabelText('JSON input');
  fireEvent.keyDown(input, { key: '1', altKey: true });
  expect(within(navigation).getByRole('button', { name: 'JSON Formatter' }).getAttribute('aria-current')).toBe('page');
});

test('shows the updated keyboard shortcut range in Settings', () => {
  render(<App />);
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Main navigation' }))
    .getByRole('button', { name: 'Settings' }));
  expect(screen.getByText(/Keyboard navigation: Alt\+1 through Alt\+7/)).toBeTruthy();
});

test('names compare navigation and breadcrumb JSON Compare without Test Runner', () => {
  render(<App />);
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole('button', { name: 'JSON Compare' }));
  expect(screen.getByText('JSON Compare', { selector: '.breadcrumbs strong' })).toBeTruthy();
  expect(screen.queryByText('JSON Compare & Test')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Test Runner' })).toBeNull();
});
