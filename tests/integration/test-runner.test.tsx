import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import TestRunner from '../../src/features/json-test/TestRunner';

vi.mock('../../src/components/editor/CodeEditor', () => ({
    default: ({ value, label, onChange }: { value: string; label: string; onChange?: (value: string) => void }) => (
        <textarea aria-label={label} value={value} onChange={(event) => onChange?.(event.currentTarget.value)} />
    ),
}));

test('runs declarative JSON assertions and displays results', async () => {
    render(<TestRunner theme="dark" />);
    fireEvent.change(screen.getByLabelText('Test input JSON'), { target: { value: '{"active":true}' } });
    fireEvent.change(screen.getByLabelText('Test definitions'), {
        target: { value: '{"tests":[{"name":"active","path":"/active","operator":"equals","expected":true}]}' },
    });
    screen.getByRole('button', { name: 'Run tests' }).click();
    await waitFor(() => expect(screen.getByText('active')).toBeTruthy());
    expect(screen.getByText('Passed')).toBeTruthy();
});