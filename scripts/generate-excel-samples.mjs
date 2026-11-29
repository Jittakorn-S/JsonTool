import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import ExcelJS from 'exceljs';
import officeCrypto from 'officecrypto-tool';

const directory = new URL('../samples/excel/', import.meta.url);
const workbook = new ExcelJS.Workbook();
const orders = workbook.addWorksheet('Orders');
orders.addRows([
    ['Order ID', 'Product', 'Quantity', 'Price'],
    ['ORD-001', 'Keyboard', 2, 1200],
    ['ORD-002', 'Mouse', 3, 450],
]);
const summary = workbook.addWorksheet('Summary');
summary.addRows([
    ['Description', 'Value'],
    ['Total orders', 2],
    ['Total quantity', 5],
]);

const original = Buffer.from(await workbook.xlsx.writeBuffer());
const protectedWorkbook = officeCrypto.encrypt(original, { password: 'Test1234' });
assert.equal(officeCrypto.isEncrypted(protectedWorkbook), true);
await assert.rejects(officeCrypto.decrypt(protectedWorkbook, { password: 'wrong' }));
const decrypted = await officeCrypto.decrypt(protectedWorkbook, { password: 'Test1234' });
assert.deepEqual(decrypted, original);
const verified = new ExcelJS.Workbook();
await verified.xlsx.load(decrypted);
assert.deepEqual(verified.worksheets.map((sheet) => sheet.name), ['Orders', 'Summary']);
assert.equal(verified.getWorksheet('Orders').getCell('B2').value, 'Keyboard');

await mkdir(directory, { recursive: true });
await Promise.all([
    writeFile(new URL('sample.xlsx', directory), original, { flag: 'wx' }),
    writeFile(new URL('sample-base64.txt', directory), original.toString('base64'), { flag: 'wx' }),
    writeFile(new URL('sample-protected.xlsx', directory), protectedWorkbook, { flag: 'wx' }),
    writeFile(new URL('sample-protected-base64.txt', directory), protectedWorkbook.toString('base64'), { flag: 'wx' }),
]);
console.log('Created and verified Excel samples. Password: Test1234');