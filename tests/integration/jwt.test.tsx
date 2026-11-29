import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import JwtPage from '../../src/features/jwt-decoder/JwtPage';

function segment(value: unknown): string {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

afterEach(cleanup);

test('decodes claims and always warns that the signature is not verified', async () => {
    render(<JwtPage />);
    const token = `${segment({ alg: 'HS256' })}.${segment({ sub: 'user-1', exp: 4_102_444_800 })}.c2ln`;
    fireEvent.change(screen.getByLabelText('JWT input'), { target: { value: token } });
    screen.getByRole('button', { name: 'Decode JWT' }).click();
    await waitFor(() => expect(screen.getByText('user-1')).toBeTruthy());
    expect(screen.getByText(/does not verify its signature/i)).toBeTruthy();
});

test('does not label a malformed expiration claim as not expired', async () => {
    render(<JwtPage />);
    const token = `${segment({ alg: 'HS256' })}.${segment({ exp: 'later' })}.c2ln`;
    fireEvent.change(screen.getByLabelText('JWT input'), { target: { value: token } });
    screen.getByRole('button', { name: 'Decode JWT' }).click();
    await waitFor(() => expect(screen.getByText('Invalid expiration')).toBeTruthy());
});