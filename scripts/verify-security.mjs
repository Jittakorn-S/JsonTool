import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.css']);
const forbiddenPatterns = [
  ['fetch', /\bfetch\s*\(/i],
  ['XMLHttpRequest', /\bXMLHttpRequest\b/],
  ['WebSocket', /\bWebSocket\b/],
  ['EventSource', /\bEventSource\b/],
  ['sendBeacon', /\bsendBeacon\b/],
  ['innerHTML', /\.(?:innerHTML|outerHTML)\s*=|dangerouslySetInnerHTML/],
  ['eval', /\beval\s*\(/],
  ['new Function', /\bnew\s+Function\s*\(/],
  ['external import', /\bimport\s*(?:\(|[^;]*?\bfrom\s*)['"](?:https?:)?\/\//i],
];

// Only a theme preference may persist; any other key in these APIs stores user content.
const storageItemPattern = /\b(localStorage|sessionStorage)\s*\.\s*(setItem|getItem|removeItem)\s*\(\s*(['"`])([^'"`]*)\3/g;
const storagePatterns = [
  ['indexedDB usage', /\bindexedDB\b/],
  ['document.cookie write', /\bdocument\.cookie\s*=/],
  ['dynamic storage key', /\b(?:localStorage|sessionStorage)\s*\[\s*(?!['"`])/],
];

const analyticsPatterns = [
  ['Google Analytics gtag', /\bgtag\s*\(/],
  ['Google Analytics ga()', /\bga\s*\(\s*['"]/],
  ['Google Tag Manager dataLayer', /\bdataLayer\s*\.\s*push\s*\(/],
  ['Facebook Pixel', /\bfbq\s*\(/],
  ['Segment analytics.js', /\banalytics\s*\.\s*(?:track|page|identify)\s*\(/],
  ['Mixpanel', /\bmixpanel\s*\.\s*(?:track|init)\s*\(/],
  ['Amplitude', /\bamplitude\s*\.\s*(?:init|track|logEvent)\s*\(/],
  ['PostHog', /\bposthog\s*\.\s*(?:init|capture)\s*\(/],
  ['Sentry', /\bSentry\s*\.\s*init\s*\(/],
  ['Matomo/Piwik', /\b_paq\s*\.\s*push\s*\(/],
  ['Microsoft Clarity', /\bclarity\s*\(\s*['"]/],
  ['Hotjar', /\bhotjar\b|\bhj\s*\(\s*['"]/],
  ['Heap Analytics', /\bheap\s*\.\s*track\s*\(/],
];

const navigationPatterns = [
  ['window.open to external URL', /\bwindow\s*\.\s*open\s*\(\s*['"`](?:https?:)?\/\//i],
  ['location assignment to external URL', /\b(?:window\.)?location(?:\.href)?\s*=\s*['"`](?:https?:)?\/\//i],
  ['external resource reference', /\b(?:src|href)\s*=\s*['"`](?:https?:)?\/\//i],
  ['CSS external import', /@import\s+(?:url\(\s*)?['"]?(?:https?:)?\/\//i],
];

const analyticsDependencyDenylist = [
  'react-ga', 'react-ga4', 'mixpanel-browser', 'amplitude-js', 'posthog-js', 'analytics',
  'universal-analytics', 'fullstory', 'heap', 'clarity-js', 'vue-gtag', 'hotjar',
  '@amplitude/analytics-browser', '@segment/analytics-next', '@sentry/browser', '@sentry/react',
  '@vercel/analytics', '@datadog/browser-rum', 'newrelic',
];

export function scanSource(source) {
  const issues = [];
  for (const [name, pattern] of forbiddenPatterns) {
    if (pattern.test(source)) issues.push(`forbidden source pattern: ${name}`);
  }
  for (const [name, pattern] of storagePatterns) {
    if (pattern.test(source)) issues.push(`forbidden user-content storage: ${name}`);
  }
  for (const match of source.matchAll(storageItemPattern)) {
    const [, api, method, , key] = match;
    if (key !== 'devkit-local-theme') {
      issues.push(`forbidden user-content storage: ${api}.${method}("${key}")`);
    }
  }
  for (const [name, pattern] of analyticsPatterns) {
    if (pattern.test(source)) issues.push(`forbidden analytics/telemetry pattern: ${name}`);
  }
  for (const [name, pattern] of navigationPatterns) {
    if (pattern.test(source)) issues.push(`forbidden external navigation or resource: ${name}`);
  }
  return issues;
}

export function verifySourceDirectory(sourceDirectory) {
  const root = resolve(sourceDirectory);
  const issues = [];
  function visit(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (sourceExtensions.has(extname(entry.name))) {
        for (const issue of scanSource(readFileSync(path, 'utf8'))) {
          issues.push(`${path}: ${issue}`);
        }
      }
    }
  }
  visit(root);
  return issues;
}

export function verifyDependencies(packageJsonPath) {
  const pkg = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
  const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  return names
    .filter((name) => analyticsDependencyDenylist.includes(name))
    .map((name) => `${packageJsonPath}: forbidden analytics/telemetry dependency: ${name}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const issues = [
    ...verifySourceDirectory(process.argv[2] ?? resolve('src')),
    ...verifyDependencies(resolve('package.json')),
  ];
  if (issues.length) {
    console.error(issues.map((issue) => `FAIL: ${issue}`).join('\n'));
    process.exitCode = 1;
  } else {
    console.log('PASS: source scan found no prohibited network, storage, analytics, or dynamic-code patterns');
  }
}
