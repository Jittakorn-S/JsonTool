import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import JsonTree from '../../src/features/json-formatter/JsonTree';

test('expands tree nodes safely and exposes values and JSON Pointer paths', () => {
    const copy = vi.fn();
    render(<JsonTree value={{ '<img src=x onerror=alert(1)>': ['safe'] }} onCopy={copy} />);
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /expand/i }));
    expect(screen.getByText('safe')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /copy path/i }));
    expect(copy).toHaveBeenCalledWith('/<img src=x onerror=alert(1)>');
});