import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ExcelJS from 'exceljs';
import officeCrypto from 'officecrypto-tool';
import { Buffer } from 'buffer';
import { afterEach, expect, test } from 'vitest';
import ExcelPage from '../../src/features/base64-excel/ExcelPage';

afterEach(cleanup);

async function workbookBytes() {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('First').addRow(['Hello', 42]);
    workbook.addWorksheet('Second').addRow(['Another sheet']);
    return Buffer.from(await workbook.xlsx.writeBuffer());
}

test('previews workbook sheets and clears the preview when input changes', async () => {
    const data = await workbookBytes();
    render(<ExcelPage />);
    fireEvent.change(screen.getByLabelText('Base64 Excel input'), { target: { value: data.toString('base64') } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview Excel' }));
    await screen.findByText('Hello');
    expect(screen.getByText('42')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Excel sheet'), { target: { value: '1' } });
    expect(screen.getByText('Another sheet')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Base64 Excel input'), { target: { value: 'changed' } });
    expect(screen.queryByText('Another sheet')).toBeNull();
    expect((screen.getByRole('button', { name: 'Download Excel' }) as HTMLButtonElement).disabled).toBe(true);
});

test('previews worksheet cell formatting, dimensions, and merged cells', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Styled');
    sheet.getColumn(1).width = 24;
    sheet.getRow(1).height = 30;
    sheet.mergeCells('A1:B1');
    const title = sheet.getCell('A1');
    title.value = 'Styled title';
    title.font = { bold: true, color: { argb: 'FFFF0000' } };
    title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };
    title.alignment = { horizontal: 'center', vertical: 'middle' };
    title.border = { bottom: { style: 'thin', color: { argb: 'FF000000' } } };
    const data = Buffer.from(await workbook.xlsx.writeBuffer());

    render(<ExcelPage />);
    fireEvent.change(screen.getByLabelText('Base64 Excel input'), { target: { value: data.toString('base64') } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview Excel' }));

    const [titleCell] = await screen.findAllByText('Styled title');
    expect(titleCell.tagName).toBe('TD');
    expect(titleCell.getAttribute('colspan')).toBe('2');
    expect((titleCell as HTMLTableCellElement).style.fontWeight).toBe('bold');
    expect((titleCell as HTMLTableCellElement).style.color).toBe('rgb(255, 0, 0)');
    expect((titleCell as HTMLTableCellElement).style.backgroundColor).toBe('rgb(255, 255, 0)');
    expect((titleCell as HTMLTableCellElement).style.textAlign).toBe('center');
    expect((titleCell as HTMLTableCellElement).style.borderBottomStyle).toBe('solid');
    expect(screen.getByRole('columnheader', { name: 'A' }).closest('table')?.querySelectorAll('col')[1].getAttribute('style')).toContain('173px');
    expect(screen.getByRole('row', { name: /1 Styled title/ }).getAttribute('style')).toContain('40px');
});

test('preserves multiple merged ranges and clips spans at the preview edge', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Merged');
    sheet.mergeCells('A1:B2');
    sheet.getCell('A1').value = 'First merge';
    sheet.mergeCells('AX1:AZ1');
    sheet.getCell('AX1').value = 'Edge merge';
    const data = Buffer.from(await workbook.xlsx.writeBuffer());

    render(<ExcelPage />);
    fireEvent.change(screen.getByLabelText('Base64 Excel input'), { target: { value: data.toString('base64') } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview Excel' }));

    const first = await screen.findByText('First merge');
    expect(first.getAttribute('colspan')).toBe('2');
    expect(first.getAttribute('rowspan')).toBe('2');
    const edge = screen.getByText('Edge merge');
    expect(edge.getAttribute('colspan')).toBe('1');
    expect(screen.getByRole('table').querySelectorAll('tbody tr')[1].querySelectorAll('td')).toHaveLength(48);
});

test('requires a valid password for encrypted workbooks', async () => {
    const encrypted = officeCrypto.encrypt(await workbookBytes(), { password: 'correct' });
    render(<ExcelPage />);
    fireEvent.change(screen.getByLabelText('Base64 Excel input'), { target: { value: encrypted.toString('base64') } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview Excel' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/requires a password/i));
    fireEvent.change(screen.getByLabelText('Password (optional)'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview Excel' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/incorrect/i));
    fireEvent.change(screen.getByLabelText('Password (optional)'), { target: { value: 'correct' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview Excel' }));
    expect(await screen.findByText('Hello')).toBeTruthy();
});

test('rejects invalid Base64', async () => {
    render(<ExcelPage />);
    fireEvent.change(screen.getByLabelText('Base64 Excel input'), { target: { value: 'not-base64' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview Excel' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/invalid Base64/i);
});