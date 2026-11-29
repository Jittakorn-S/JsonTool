import { chromium, expect, test } from '@playwright/test';
import type { Browser, ConsoleMessage, Page, Request } from '@playwright/test';
import ExcelJS from 'exceljs';
import officeCrypto from 'officecrypto-tool';
import { Buffer } from 'buffer';

// No Node fs/path APIs: this project has no @types/node, so resolve the dist artifact
// as a file:// URL via the global URL constructor and probe it with a real navigation.
const distFileUrl = new URL('../../dist/DevKitLocal.html', import.meta.url).href;

let browser: Browser | undefined;
let page: Page | undefined;
let skipReason: string | null = null;

test.beforeAll(async () => {
    try {
        browser = await chromium.launch();
    } catch (error) {
        skipReason = `Chromium binary unavailable (run "npx playwright install chromium"): ${(error as Error).message}`;
        return;
    }
    page = await browser.newPage();
    try {
        await page.goto(distFileUrl);
    } catch (error) {
        skipReason = `dist artifact missing at ${distFileUrl}; run "npm run build" first (${(error as Error).message})`;
    }
});

test.afterAll(async () => {
    await browser?.close();
});

test('loads the built artifact offline without external network requests or console errors', async () => {
    test.skip(skipReason !== null, skipReason ?? '');
    const activePage = page!;
    const consoleErrors: string[] = [];
    const externalRequests: string[] = [];
    activePage.on('console', (message: ConsoleMessage) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
    });
    activePage.on('pageerror', (error) => consoleErrors.push(error.message));
    activePage.on('request', (request: Request) => {
        if (!/^(?:file|blob|data):/.test(request.url())) externalRequests.push(`${request.method()} ${request.url()}`);
    });

    await activePage.goto(distFileUrl);
    await expect(activePage.getByText('DevKit Local', { exact: true }).first()).toBeVisible();
    await expect(activePage.getByRole('status').filter({ hasText: /offline.*no network/i })).toBeVisible();

    expect(externalRequests, `unexpected network requests: ${externalRequests.join(', ')}`).toEqual([]);
    expect(consoleErrors, `unexpected console errors: ${consoleErrors.join(', ')}`).toEqual([]);
});

test('navigates into the JSON Formatter tool', async () => {
    test.skip(skipReason !== null, skipReason ?? '');
    const activePage = page!;
    await activePage.goto(distFileUrl);
    await activePage.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'JSON Formatter' }).click();
    await expect(activePage.getByRole('heading', { name: 'Formatter' })).toBeVisible();
});

for (const format of ['agile', 'standard'] as const) test(`previews ${format} encrypted Excel locally on desktop and mobile`, async () => {
    test.skip(skipReason !== null, skipReason ?? '');
    test.setTimeout(120000);
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('First').addRow(['Private value', 123]);
    workbook.addWorksheet('Second').addRow(['Other sheet']);
    const encrypted = officeCrypto.encrypt(Buffer.from(await workbook.xlsx.writeBuffer()), { password: 'correct', ...(format === 'standard' ? { type: 'standard' as const } : {}) }).toString('base64');
    const activePage = page!;
    for (const width of [1440, 390]) {
        await activePage.setViewportSize({ width, height: 900 });
        await activePage.goto(distFileUrl);
        await activePage.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Base64 to Excel' }).click();
        await activePage.getByLabel('Base64 Excel input').fill(encrypted);
        await activePage.getByLabel('Password (optional)').fill('wrong');
        await activePage.getByRole('button', { name: 'Preview Excel' }).click();
        await expect(activePage.getByRole('alert')).toContainText('incorrect', { timeout: 30000 });
        await activePage.getByLabel('Password (optional)').fill('correct');
        await activePage.getByRole('button', { name: 'Preview Excel' }).click();
        await expect(activePage.getByText('Private value')).toBeVisible({ timeout: 30000 });
        await activePage.getByLabel('Excel sheet').selectOption('1');
        await expect(activePage.getByText('Other sheet')).toBeVisible();
        expect(await activePage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
});

test('navigates into the JWT Decoder tool', async () => {
    test.skip(skipReason !== null, skipReason ?? '');
    const activePage = page!;
    await activePage.goto(distFileUrl);
    await activePage.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'JWT Decoder' }).click();
    await expect(activePage.getByRole('heading', { name: 'JWT Decoder' })).toBeVisible();
});

test('stacks tool navigation and uses one full-width editor on mobile viewport', async () => {
    test.skip(skipReason !== null, skipReason ?? '');
    const activePage = page!;
    await activePage.setViewportSize({ width: 390, height: 844 });
    await activePage.evaluate(() => localStorage.removeItem('devkit-local-theme'));
    await activePage.goto(distFileUrl);
    await expect(activePage.getByRole('heading', { name: 'Formatter' })).toBeVisible();
    await expect(activePage.locator('.cm-editor').first()).toHaveCSS('background-color', 'rgb(14, 19, 16)');

    const navigationButtons = activePage.locator('.nav button');
    const first = await navigationButtons.nth(0).boundingBox();
    const second = await navigationButtons.nth(1).boundingBox();
    const third = await navigationButtons.nth(2).boundingBox();
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(third).not.toBeNull();
    expect(Math.abs(first!.y - second!.y)).toBeLessThan(2);
    expect(third!.y).toBeGreaterThan(first!.y + 10);

    const editorPanels = activePage.locator('.editor-panel');
    await expect(editorPanels).toHaveCount(1);
    const inputPanel = await editorPanels.nth(0).boundingBox();
    expect(inputPanel).not.toBeNull();
    expect(inputPanel!.width).toBeGreaterThan(300);
    expect(await activePage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('beautifies pasted JSON in one editable document on desktop and mobile', async ({ }, testInfo) => {
    test.skip(skipReason !== null, skipReason ?? '');
    const activePage = page!;
    for (const width of [1440, 390]) {
        await activePage.setViewportSize({ width, height: 900 });
        await activePage.goto(distFileUrl);
        const editor = activePage.getByRole('textbox', { name: 'JSON input', exact: true });
        await editor.evaluate((element) => {
            const clipboardData = new DataTransfer();
            clipboardData.setData('text/plain', '{"b":2,"a":[1,true]}');
            element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
        });
        await expect.poll(() => editor.locator('.cm-line').allTextContents()).toEqual([
            '{', '  "b": 2,', '  "a": [', '    1,', '    true', '  ]', '}',
        ]);
        await expect(activePage.locator('.editor-panel')).toHaveCount(1);
        await expect(activePage.getByRole('button', { name: 'Copy JSON' })).toBeEnabled();
        await expect(activePage.getByRole('button', { name: 'Export JSON' })).toBeEnabled();
        await activePage.screenshot({ path: testInfo.outputPath(`formatter-${width}.png`), fullPage: true });
        expect(await activePage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
});

test('keeps JSON syntax and selected theme text readable in both themes', async () => {
    test.skip(skipReason !== null, skipReason ?? '');
    const activePage = page!;
    await activePage.goto(distFileUrl);

    for (const theme of ['light', 'dark']) {
        await activePage.getByRole('navigation').getByRole('button', { name: 'Settings' }).click();
        await activePage.getByRole('group', { name: 'Theme', exact: true })
            .getByRole('button', { name: new RegExp(`^${theme}$`, 'i') }).click();
        await checkContrast('.segmented button[aria-pressed="true"]');
        await activePage.getByRole('navigation').getByRole('button', { name: 'JSON Formatter' }).click();
        await activePage.locator('.cm-content[contenteditable="true"]').first()
            .fill('{"name":"DevKit","count":42,"enabled":true,"empty":null}');
        await expect(activePage.locator('.cm-line span').first()).toBeVisible();
        await checkContrast('.cm-line span', '.cm-editor');
    }

    async function checkContrast(selector: string, backgroundSelector?: string) {
        const samples = await activePage.locator(selector).evaluateAll((elements, backgroundSelector) => {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 1;
            const context = canvas.getContext('2d', { willReadFrequently: true })!;
            function luminance(color: string) {
                context.clearRect(0, 0, 1, 1);
                context.fillStyle = color;
                context.fillRect(0, 0, 1, 1);
                const channels = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((channel) => {
                    const value = channel / 255;
                    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
                });
                return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
            }
            return elements.filter((element) => element.textContent?.trim()).map((element) => {
                const foreground = luminance(getComputedStyle(element).color);
                const background = luminance(getComputedStyle(
                    backgroundSelector ? element.closest(backgroundSelector)! : element
                ).backgroundColor);
                return {
                    text: element.textContent,
                    ratio: (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
                };
            });
        }, backgroundSelector);
        expect(samples.length).toBeGreaterThan(0);
        for (const sample of samples) {
            expect(sample.ratio, `Text contrast: ${sample.text}`).toBeGreaterThanOrEqual(4.5);
        }
    }
});
