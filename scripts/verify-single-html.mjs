import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const expectedFile = 'DevKitLocal.html';
const externalScheme = /^(?:https?:)?\/\//i;
const assetExtension = /\.(?:css|js|mjs|cjs|wasm|worker|woff2?|ttf|otf|png|jpe?g|gif|svg|webp)(?:[?#].*)?$/i;

export function verifySingleHtml(distDirectory) {
  const directory = resolve(distDirectory);
  const issues = [];

  if (!existsSync(directory)) {
    return ['dist directory is missing'];
  }

  const htmlPath = join(directory, expectedFile);
  if (!existsSync(htmlPath)) {
    issues.push(`${expectedFile} is missing`);
  }

  const files = [];
  function collect(path, prefix = '') {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const relativePath = prefix ? `${prefix}${sep}${entry.name}` : entry.name;
      if (entry.isDirectory()) collect(join(path, entry.name), relativePath);
      else files.push(relativePath);
    }
  }
  collect(directory);

  for (const file of files) {
    if (file !== expectedFile) issues.push(`unexpected dist asset: ${file.replaceAll(sep, '/')}`);
  }

  if (!existsSync(htmlPath)) return issues;

  const html = readFileSync(htmlPath, 'utf8');
  const cspTag = html.match(/<meta\b[^>]*\bhttp-equiv\s*=\s*["']Content-Security-Policy["'][^>]*>/i)?.[0];
  const csp = cspTag?.match(/\bcontent\s*=\s*(["'])(.*?)\1/i)?.[2];
  if (!csp) {
    issues.push('Content-Security-Policy is missing');
  } else {
    const directives = new Map(csp.split(';').map((directive) => {
      const [name, ...sources] = directive.trim().split(/\s+/);
      return [name?.toLowerCase(), sources];
    }));
    const scriptSources = directives.get('script-src') ?? directives.get('default-src') ?? [];
    const workerSources = directives.get('worker-src') ?? directives.get('child-src') ?? directives.get('default-src') ?? [];
    if (scriptSources.includes('blob:')) issues.push('blob: is allowed by script-src');
    if (!workerSources.includes('blob:')) issues.push('worker-src does not allow blob: workers');
  }

  for (const match of html.matchAll(/<(?:script|link|img|source|iframe|a)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
    const url = match[1].trim();
    if (externalScheme.test(url)) {
      issues.push(`external resource or navigation: ${url}`);
    } else if (assetExtension.test(url) && !/^(?:data:|blob:|#)/i.test(url)) {
      issues.push(`sibling asset reference: ${url}`);
    }
  }
  if (/@import\s+(?:url\()?['"]?(?:https?:)?\/\//i.test(html)) {
    issues.push('external CSS import');
  }
  if (/\bimport\s*(?:\(|[^;]*?\bfrom\s*)['"](?:https?:)?\/\//i.test(html)) {
    issues.push('external module import');
  }
  if (/\b(?:src|href)\s*=\s*["'](?:\.{1,2}\/|\/)[^"']+/i.test(html)) {
    issues.push('sibling asset reference in HTML');
  }

  return [...new Set(issues)];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const issues = verifySingleHtml(process.argv[2] ?? resolve('dist'));
  if (issues.length) {
    console.error(issues.map((issue) => `FAIL: ${issue}`).join('\n'));
    process.exitCode = 1;
  } else {
    console.log(`PASS: dist contains only ${expectedFile}`);
  }
}
