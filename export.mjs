#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { stdin as input, stdout as output } from 'node:process';
import { chromium } from 'playwright';
import { PDFDocument } from 'pdf-lib';

export const DEFAULT_BOOK_URL = 'https://zenn.dev/sc30gsw/books/7ff701b9811d04';
export const DEFAULT_OUTPUT_PDF = 'output/Cursor-pstack-book.pdf';
export const DEFAULT_PROFILE_DIR = '.zenn-browser-profile';
export const CONTENT_SELECTOR = '.znc';

const VIEWPORT = { width: 1440, height: 1000 };
const NAV_TIMEOUT_MS = 120_000;
const SELECTOR_TIMEOUT_MS = 60_000;
const IMAGE_TIMEOUT_MS = 10_000;
const CHAPTER_RETRIES = 2;

const BLOCKED_HOST_FRAGMENTS = [
  'googletagmanager.com',
  'google-analytics.com',
  'doubleclick.net',
  'connect.facebook.net',
];

const PRINT_CSS = `
  @page { size: A4; margin: 16mm 15mm 18mm; }
  @media print {
    html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; }
    body * { visibility: hidden !important; }
    .znc, .znc * { visibility: visible !important; }
    .znc {
      position: absolute !important;
      left: 0 !important;
      top: 0 !important;
      width: 100% !important;
      max-width: none !important;
      margin: 0 !important;
      padding: 0 !important;
      color: #151515 !important;
      background: #fff !important;
      font-family: Arial, sans-serif !important;
      font-size: 10.5pt !important;
      line-height: 1.6 !important;
    }
    .znc * { box-sizing: border-box !important; }
    .znc pre, .znc pre code {
      white-space: pre-wrap !important;
      overflow-wrap: anywhere !important;
      word-break: normal !important;
      max-width: 100% !important;
    }
    .znc table { max-width: 100% !important; border-collapse: collapse !important; }
    .znc img, .znc video { max-width: 100% !important; height: auto !important; }
    .znc h1, .znc h2, .znc h3, .znc h4 { break-after: avoid-page !important; page-break-after: avoid !important; }
    .znc a { color: inherit !important; text-decoration: none !important; }
  }
`;

export function printUsage() {
  console.log(`Usage: node export.mjs [options]

Options:
  --url <url>        Zenn book URL (env: ZENN_BOOK_URL)
  --out <path>       Output PDF path (env: ZENN_OUT_PDF)
  --profile <dir>    Chromium profile directory (env: ZENN_PROFILE_DIR)
  --skip-login       Skip interactive login prompt (env: ZENN_SKIP_LOGIN=1)
  -h, --help         Show this help message`);
}

export function parseCliArgs(argv = [], env = {}) {
  const options = {
    url: env.ZENN_BOOK_URL || DEFAULT_BOOK_URL,
    out: env.ZENN_OUT_PDF || DEFAULT_OUTPUT_PDF,
    profileDir: env.ZENN_PROFILE_DIR || DEFAULT_PROFILE_DIR,
    skipLogin: env.ZENN_SKIP_LOGIN === '1',
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      options.help = true;
      continue;
    }
    if (arg === '--skip-login') {
      options.skipLogin = true;
      continue;
    }
    if (arg === '--url' || arg === '--out' || arg === '--profile') {
      const value = argv[i + 1];
      if (!value || value.startsWith('-')) {
        throw new Error(`Missing value for ${arg}`);
      }
      if (arg === '--url') options.url = value;
      if (arg === '--out') options.out = value;
      if (arg === '--profile') options.profileDir = value;
      i += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

export function buildBookConfig(options) {
  let parsed;
  try {
    parsed = new URL(options.url);
  } catch {
    throw new Error(`Invalid book URL: ${options.url}`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Unsupported URL protocol: ${parsed.protocol}`);
  }

  const bookPath = parsed.pathname.replace(/\/$/, '');
  if (!bookPath) {
    throw new Error(`Book URL must include a book path: ${options.url}`);
  }

  return {
    bookUrl: `${parsed.origin}${bookPath}`,
    bookOrigin: parsed.origin,
    bookPath,
    viewerPrefix: `${bookPath}/viewer/`,
    outputPdf: path.resolve(options.out),
    profileDir: path.resolve(options.profileDir),
    skipLogin: Boolean(options.skipLogin),
  };
}

export function getChapterLinks(anchors, bookOrigin, viewerPrefix) {
  const found = new Map();
  for (const item of anchors) {
    let url;
    try {
      url = new URL(item.href);
    } catch {
      continue;
    }
    if (url.origin !== bookOrigin || !url.pathname.startsWith(viewerPrefix)) continue;
    const cleanUrl = `${url.origin}${url.pathname}`;
    if (!found.has(cleanUrl)) {
      found.set(cleanUrl, item.label || `Chapter ${found.size + 1}`);
    }
  }
  return [...found.entries()].map(([url, label]) => ({ url, label }));
}

export function isMainModule(metaUrl, argv1) {
  if (!argv1) return false;
  return pathToFileURL(path.resolve(argv1)).href === metaUrl;
}

async function launchBrowserContext(profileDir, headless) {
  return chromium.launchPersistentContext(profileDir, {
    headless,
    viewport: VIEWPORT,
    args: headless
      ? ['--disable-dev-shm-usage']
      : ['--disable-blink-features=AutomationControlled'],
  });
}

async function blockNonEssentialRequests(context) {
  await context.route('**/*', (route) => {
    const request = route.request();
    const type = request.resourceType();
    if (type === 'media') {
      return route.abort();
    }
    const url = request.url();
    if (BLOCKED_HOST_FRAGMENTS.some((fragment) => url.includes(fragment))) {
      return route.abort();
    }
    return route.continue();
  });
}

async function gotoChecked(page, url) {
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS });
  if (response && response.status() >= 400) {
    throw new Error(`HTTP ${response.status()} loading ${url}`);
  }
}

async function waitForManualLogin(message) {
  const rl = readline.createInterface({ input, output });
  try {
    await rl.question(message);
  } finally {
    rl.close();
  }
}

async function collectChapters(page, config) {
  await gotoChecked(page, config.bookUrl);
  await page.waitForFunction(
    (prefix) => [...document.querySelectorAll('a[href]')].some((a) => {
      try {
        return new URL(a.href).pathname.startsWith(prefix);
      } catch {
        return false;
      }
    }),
    config.viewerPrefix,
    { timeout: SELECTOR_TIMEOUT_MS }
  );

  const anchors = await page.locator('a[href]').evaluateAll((items) =>
    items.map((a) => ({ href: a.href, label: (a.innerText || a.getAttribute('aria-label') || '').trim() }))
  );
  const chapters = getChapterLinks(anchors, config.bookOrigin, config.viewerPrefix);
  if (chapters.length === 0) {
    throw new Error('No chapter links found. Confirm book page is visible and accessible in browser.');
  }
  return chapters;
}

async function renderChapterPdf(page, chapterUrl) {
  await gotoChecked(page, chapterUrl);

  try {
    await page.waitForFunction(
      (selector) => {
        const content = document.querySelector(selector);
        return Boolean(content && (content.innerText || '').trim().length > 20);
      },
      CONTENT_SELECTOR,
      { timeout: SELECTOR_TIMEOUT_MS }
    );
  } catch {
    throw new Error(`Chapter content did not load. URL: ${page.url()}. Expected selector ${CONTENT_SELECTOR}.`);
  }

  await page.evaluate(async ({ selector, timeoutMs }) => {
    const images = [...document.querySelectorAll(`${selector} img`)];
    for (const img of images) {
      if (img.loading === 'lazy') img.loading = 'eager';
    }

    const hasPending = images.some((img) => !img.complete);
    if (hasPending) {
      const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const step = Math.max(600, window.innerHeight);
      for (let y = 0; y < document.body.scrollHeight; y += step) {
        window.scrollTo(0, y);
        await pause(30);
      }
      window.scrollTo(0, 0);

      await Promise.all(images.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise((resolve) => {
          const timer = setTimeout(resolve, timeoutMs);
          const done = () => {
            clearTimeout(timer);
            resolve();
          };
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        });
      }));
    }
  }, { selector: CONTENT_SELECTOR, timeoutMs: IMAGE_TIMEOUT_MS });

  await page.addStyleTag({ content: PRINT_CSS });
  await page.emulateMedia({ media: 'print' });
  return page.pdf({
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: false,
  });
}

async function renderChapterWithRetry(page, chapterUrl) {
  let lastError;
  for (let attempt = 1; attempt <= CHAPTER_RETRIES; attempt += 1) {
    try {
      return await renderChapterPdf(page, chapterUrl);
    } catch (error) {
      lastError = error;
      if (attempt < CHAPTER_RETRIES) {
        console.warn(`    Retry ${attempt}/${CHAPTER_RETRIES - 1} for ${chapterUrl}`);
      }
    }
  }
  throw lastError;
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const options = parseCliArgs(argv, env);
  if (options.help) {
    printUsage();
    return;
  }

  const config = buildBookConfig(options);

  console.log('\nZenn book PDF exporter');
  console.log('Book:', config.bookUrl);
  console.log('A browser window will open. No password is collected by this script.\n');

  let activeContext;
  const handleSignal = async (signal) => {
    console.error(`\nReceived ${signal}, closing browser...`);
    if (activeContext) await activeContext.close().catch(() => {});
    process.exit(130);
  };
  process.once('SIGINT', handleSignal);
  process.once('SIGTERM', handleSignal);

  try {
    let chapters;

    if (!config.skipLogin) {
      activeContext = await launchBrowserContext(config.profileDir, false);
      const loginPage = activeContext.pages()[0] ?? await activeContext.newPage();
      await gotoChecked(loginPage, config.bookUrl);
      await waitForManualLogin(
        'Check browser window. If Zenn asks, sign in manually. When book page is visible, return here and press Enter...\n'
      );
      chapters = await collectChapters(loginPage, config);
      await activeContext.close();
      activeContext = undefined;
    }

    activeContext = await launchBrowserContext(config.profileDir, true);
    await blockNonEssentialRequests(activeContext);
    const page = activeContext.pages()[0] ?? await activeContext.newPage();

    if (!chapters) {
      chapters = await collectChapters(page, config);
    }

    console.log(`\nFound ${chapters.length} viewer entries.`);

    const pageTitle = await page.title().catch(() => '');
    const mergedPdf = await PDFDocument.create();
    mergedPdf.setTitle(pageTitle || `Zenn Book (${config.bookPath})`);
    mergedPdf.setSubject('Personal offline reading copy of Zenn book');
    mergedPdf.setCreator('zenn-book-exporter');

    for (let index = 0; index < chapters.length; index += 1) {
      const chapter = chapters[index];
      const number = String(index + 1).padStart(2, '0');
      console.log(`[${number}/${chapters.length}] ${chapter.label || chapter.url}`);

      const chapterPdfBytes = await renderChapterWithRetry(page, chapter.url);
      const chapterPdf = await PDFDocument.load(chapterPdfBytes);
      const copiedPages = await mergedPdf.copyPages(chapterPdf, chapterPdf.getPageIndices());
      for (const pdfPage of copiedPages) mergedPdf.addPage(pdfPage);

      console.log(`    Added ${copiedPages.length} PDF page(s).`);
    }

    await fs.mkdir(path.dirname(config.outputPdf), { recursive: true });
    const finalBytes = await mergedPdf.save();
    await fs.writeFile(config.outputPdf, finalBytes);
    const stat = await fs.stat(config.outputPdf);

    console.log('\nSUCCESS');
    console.log(`PDF: ${config.outputPdf}`);
    console.log(`Viewer entries: ${chapters.length}`);
    console.log(`PDF pages: ${mergedPdf.getPageCount()}`);
    console.log(`File size: ${(stat.size / 1024 / 1024).toFixed(1)} MB`);
  } finally {
    process.removeListener('SIGINT', handleSignal);
    process.removeListener('SIGTERM', handleSignal);
    if (activeContext) await activeContext.close().catch(() => {});
  }
}

if (isMainModule(import.meta.url, process.argv[1])) {
  main().catch((error) => {
    console.error('\nEXPORT FAILED');
    console.error(error?.stack || error);
    console.error('\nKeep this terminal output and share it if you need troubleshooting.');
    process.exitCode = 1;
  });
}
