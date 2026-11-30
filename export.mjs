#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { stdin as input, stdout as output } from "node:process";
import { chromium } from "playwright";
import { PDFDocument } from "pdf-lib";
import {
  buildCoverHtml,
  buildSynopsisHtml,
  buildTocHtml,
  mergeChapterPdfs,
} from "./src/pdf.mjs";

export const DEFAULT_PROFILE_DIR = ".zenn-browser-profile";
export const DEFAULT_PAPER_SIZE = "A4";
export const DEFAULT_CONCURRENCY = 12;
export const CONTENT_SELECTOR = ".znc";

const SUPPORTED_PAPER_SIZES = new Set(["A4", "Letter"]);
const VIEWPORT = { width: 1440, height: 1000 };
const NAV_TIMEOUT_MS = 120_000;
const SELECTOR_TIMEOUT_MS = 60_000;
const IMAGE_TIMEOUT_MS = 10_000;
const FONT_TIMEOUT_MS = 2_000;
const CHAPTER_RETRIES = 2;

const BLOCKED_HOST_FRAGMENTS = [
  "googletagmanager.com",
  "google-analytics.com",
  "doubleclick.net",
  "connect.facebook.net",
];

export function buildPrintCss(paperSize = DEFAULT_PAPER_SIZE) {
  return `
    @page { size: ${paperSize}; margin: 16mm 15mm 18mm; }
    @media print {
      html, body {
        background: #fff !important;
        margin: 0 !important;
        padding: 0 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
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
        font-family: 'Noto Sans JP', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', 'Meiryo', Arial, sans-serif !important;
        font-size: 10.5pt !important;
        line-height: 1.65 !important;
        text-rendering: optimizeLegibility !important;
        -webkit-font-smoothing: antialiased !important;
      }
      .znc * {
        box-sizing: border-box !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .znc p, .znc li { orphans: 3; widows: 3; }
      .znc pre, .znc pre code {
        white-space: pre-wrap !important;
        overflow-wrap: anywhere !important;
        word-break: normal !important;
        max-width: 100% !important;
        font-size: 9pt !important;
        line-height: 1.5 !important;
      }
      .znc table { max-width: 100% !important; border-collapse: collapse !important; }
      .znc thead { display: table-header-group !important; }
      .znc tr, .znc figure, .znc blockquote { break-inside: avoid-page !important; page-break-inside: avoid !important; }
      .znc img, .znc video { max-width: 100% !important; height: auto !important; image-rendering: high-quality !important; }
      .znc h1, .znc h2, .znc h3, .znc h4 { break-after: avoid-page !important; page-break-after: avoid !important; }
      .znc a { color: inherit !important; text-decoration: none !important; }
    }
  `;
}

export function printUsage() {
  console.log(`Usage: node export.mjs [options]

Options:
  --url <url>               Zenn book URL (env: ZENN_BOOK_URL)
  --out <path>              Output PDF path (env: ZENN_OUT_PDF)
  --profile <dir>           Chromium profile directory (env: ZENN_PROFILE_DIR)
  --paper-size <A4|Letter>  PDF paper size (default: A4, env: ZENN_PAPER_SIZE)
  --concurrency <n>         Parallel chapter workers (default: ${DEFAULT_CONCURRENCY}, env: ZENN_CONCURRENCY)
  --executable-path <path>  Custom Chrome/Chromium binary (env: PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH)
  --keep-chapters           Save per-chapter PDFs and manifest.json alongside output
  --no-cover                Skip the generated cover page
  --no-toc                  Skip the generated Table of Contents page (keeps PDF bookmarks)
  --skip-login              Skip interactive login prompt (env: ZENN_SKIP_LOGIN=1)
  -h, --help                Show this help message`);
}

export function deriveDefaultOutputPath(bookUrl) {
  const normalized = bookUrl.replace(/\/$/, "");
  const slug =
    new URL(normalized).pathname.split("/").filter(Boolean).pop() ||
    "zenn-book";
  const safeSlug = slug.replace(/[^a-zA-Z0-9._-]/g, "-");
  return `output/${safeSlug}.pdf`;
}

export function parseCliArgs(argv = [], env = {}) {
  const options = {
    url: env.ZENN_BOOK_URL || "",
    out: env.ZENN_OUT_PDF || "",
    profileDir: env.ZENN_PROFILE_DIR || DEFAULT_PROFILE_DIR,
    paperSize: env.ZENN_PAPER_SIZE || DEFAULT_PAPER_SIZE,
    concurrency: env.ZENN_CONCURRENCY || String(DEFAULT_CONCURRENCY),
    executablePath: env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || "",
    keepChapters: false,
    includeCover: true,
    includeToc: true,
    skipLogin: env.ZENN_SKIP_LOGIN === "1",
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      options.help = true;
      continue;
    }
    if (arg === "--skip-login") {
      options.skipLogin = true;
      continue;
    }
    if (arg === "--keep-chapters") {
      options.keepChapters = true;
      continue;
    }
    if (arg === "--no-cover") {
      options.includeCover = false;
      continue;
    }
    if (arg === "--no-toc") {
      options.includeToc = false;
      continue;
    }
    if (
      arg === "--url" ||
      arg === "--out" ||
      arg === "--profile" ||
      arg === "--paper-size" ||
      arg === "--concurrency" ||
      arg === "--executable-path"
    ) {
      const value = argv[i + 1];
      if (!value || value.startsWith("-")) {
        throw new Error(`Missing value for ${arg}`);
      }
      if (arg === "--url") options.url = value;
      if (arg === "--out") options.out = value;
      if (arg === "--profile") options.profileDir = value;
      if (arg === "--paper-size") options.paperSize = value;
      if (arg === "--concurrency") options.concurrency = value;
      if (arg === "--executable-path") options.executablePath = value;
      i += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

export function buildBookConfig(options) {
  const rawUrl = String(options.url || "").trim();
  if (!rawUrl) {
    throw new Error(
      "Missing book URL. Pass --url <zenn-book-url> or set ZENN_BOOK_URL.",
    );
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid book URL: ${rawUrl}`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Unsupported URL protocol: ${parsed.protocol}`);
  }

  const bookPath = parsed.pathname.replace(/\/$/, "");
  if (!bookPath) {
    throw new Error(`Book URL must include a book path: ${options.url}`);
  }

  const paperSize = options.paperSize || DEFAULT_PAPER_SIZE;
  if (!SUPPORTED_PAPER_SIZES.has(paperSize)) {
    throw new Error(
      `Unsupported paper size: ${paperSize}. Expected A4 or Letter.`,
    );
  }

  const rawConcurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
  const concurrency = Number(rawConcurrency);
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16) {
    throw new Error(
      `Unsupported concurrency: ${rawConcurrency}. Expected an integer between 1 and 16.`,
    );
  }

  const bookUrl = `${parsed.origin}${bookPath}`;
  const outPath = options.out || deriveDefaultOutputPath(bookUrl);

  return {
    bookUrl,
    bookOrigin: parsed.origin,
    bookPath,
    bookSlug: bookPath.split("/").filter(Boolean).pop() || "zenn-book",
    viewerPrefix: `${bookPath}/viewer/`,
    outputPdf: path.resolve(outPath),
    profileDir: path.resolve(options.profileDir || DEFAULT_PROFILE_DIR),
    paperSize,
    concurrency,
    executablePath: options.executablePath
      ? path.resolve(options.executablePath)
      : undefined,
    keepChapters: Boolean(options.keepChapters),
    includeCover: options.includeCover !== false,
    includeToc: options.includeToc !== false,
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
    if (url.origin !== bookOrigin || !url.pathname.startsWith(viewerPrefix))
      continue;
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

async function launchBrowserContext(config, headless) {
  return chromium.launchPersistentContext(config.profileDir, {
    headless,
    executablePath: config.executablePath,
    viewport: VIEWPORT,
    args: headless
      ? [
          "--disable-dev-shm-usage",
          "--disable-background-timer-throttling",
          "--disable-backgrounding-occluded-windows",
          "--disable-renderer-backgrounding",
        ]
      : ["--disable-blink-features=AutomationControlled"],
  });
}

const BLOCKED_URL_PATTERN = new RegExp(
  `${BLOCKED_HOST_FRAGMENTS.map((f) => f.replaceAll(".", "\\.")).join("|")}|\\.(mp4|webm|ogg|mp3|wav)(\\?|$)`,
  "i",
);

async function blockNonEssentialRequests(context) {
  await context.route(BLOCKED_URL_PATTERN, (route) => route.abort());
}

async function gotoChecked(page, url) {
  const response = await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: NAV_TIMEOUT_MS,
  });
  if (response && response.status() >= 400) {
    throw new Error(`HTTP ${response.status()} loading ${url}`);
  }
}

async function promptInput(message) {
  const rl = readline.createInterface({ input, output });
  try {
    return (await rl.question(message)).trim();
  } finally {
    rl.close();
  }
}

async function collectBookIndex(page, config) {
  await gotoChecked(page, config.bookUrl);
  await page.waitForFunction(
    (prefix) =>
      [...document.querySelectorAll("a[href]")].some((a) => {
        try {
          return new URL(a.href).pathname.startsWith(prefix);
        } catch {
          return false;
        }
      }),
    config.viewerPrefix,
    { timeout: SELECTOR_TIMEOUT_MS },
  );

  const metadata = await page.evaluate(() => {
    let nextBook;
    try {
      const nextEl = document.querySelector("#__NEXT_DATA__");
      if (nextEl?.textContent) {
        const nextData = JSON.parse(nextEl.textContent);
        nextBook = nextData?.props?.pageProps?.book;
      }
    } catch {}

    const heading = document.querySelector("h1");
    const title = (
      nextBook?.title ||
      heading?.innerText ||
      document.title ||
      ""
    ).trim();

    const authorLink = document.querySelector(
      'a[href^="/"][class*="User"], a[href^="/"][class*="Author"]',
    );
    const author = (
      nextBook?.user?.name ||
      nextBook?.user?.displayName ||
      authorLink?.innerText ||
      ""
    ).trim();

    const ogImage =
      document.querySelector('meta[property="og:image"]')?.content || "";
    const coverImg =
      document.querySelector('img[alt*="cover"], img[src*="cover"]')?.src || "";
    const rawCover = nextBook?.coverImageUrl || coverImg || ogImage;
    const coverImageUrl = /^https?:\/\//i.test(rawCover) ? rawCover : "";

    let domDescription = "";
    const headerScope =
      heading?.closest("header, section, article, main") ||
      heading?.parentElement?.parentElement;
    if (headerScope) {
      const lines = [...headerScope.querySelectorAll("p")]
        .filter((el) => !el.contains(heading) && !el.querySelector("h1"))
        .map((el) => (el.innerText || "").trim())
        .filter((text) => text.length > 10);
      domDescription = lines.join("\n\n");
    }

    const metaDesc =
      document.querySelector(
        'meta[name="description"], meta[property="og:description"]',
      )?.content || "";
    const description = (
      nextBook?.body ||
      nextBook?.summary ||
      domDescription ||
      metaDesc ||
      ""
    ).trim();

    return { title, author, coverImageUrl, description };
  });

  const anchors = await page.locator("a[href]").evaluateAll((items) =>
    items.map((a) => ({
      href: a.href,
      label: (a.innerText || a.getAttribute("aria-label") || "").trim(),
    })),
  );
  const chapters = getChapterLinks(
    anchors,
    config.bookOrigin,
    config.viewerPrefix,
  );
  if (chapters.length === 0) {
    throw new Error(
      "No chapter links found. Confirm book page is visible and accessible in browser.",
    );
  }

  return {
    title: metadata.title || `Zenn Book (${config.bookSlug})`,
    author: metadata.author,
    coverImageUrl: metadata.coverImageUrl,
    description: metadata.description,
    chapters,
  };
}

async function renderChapterPdf(page, chapterUrl, printCss, paperSize) {
  await page.emulateMedia({ media: "screen" });
  await gotoChecked(page, chapterUrl);

  try {
    await page.waitForFunction(
      (selector) => {
        const content = document.querySelector(selector);
        return Boolean(content && (content.innerText || "").trim().length > 20);
      },
      CONTENT_SELECTOR,
      { timeout: SELECTOR_TIMEOUT_MS },
    );
  } catch {
    throw new Error(
      `Chapter content did not load. URL: ${page.url()}. Expected selector ${CONTENT_SELECTOR}.`,
    );
  }

  await page.evaluate(
    async ({ selector, timeoutMs, fontTimeoutMs }) => {
      const images = [...document.querySelectorAll(`${selector} img`)];
      for (const img of images) {
        if (img.loading === "lazy") img.loading = "eager";
        img.decoding = "sync";
      }

      const pending = images.filter((img) => !img.complete);
      if (pending.length > 0) {
        for (const img of pending) {
          img.scrollIntoView({ behavior: "instant", block: "center" });
        }
        await new Promise((resolve) => requestAnimationFrame(resolve));
        window.scrollTo(0, 0);

        await Promise.all(
          pending.map(
            (img) =>
              new Promise((resolve) => {
                if (img.complete) return resolve();
                const timer = setTimeout(resolve, timeoutMs);
                const done = () => {
                  clearTimeout(timer);
                  resolve();
                };
                img.addEventListener("load", done, { once: true });
                img.addEventListener("error", done, { once: true });
              }),
          ),
        );
      }

      await Promise.all(
        images.map((img) =>
          img.complete && img.naturalWidth > 0
            ? img.decode().catch(() => {})
            : Promise.resolve(),
        ),
      );

      if (document.fonts?.ready) {
        await Promise.race([
          document.fonts.ready,
          new Promise((resolve) => setTimeout(resolve, fontTimeoutMs)),
        ]);
      }
    },
    {
      selector: CONTENT_SELECTOR,
      timeoutMs: IMAGE_TIMEOUT_MS,
      fontTimeoutMs: FONT_TIMEOUT_MS,
    },
  );

  await page.addStyleTag({ content: printCss });
  await page.emulateMedia({ media: "print" });
  return page.pdf({
    format: paperSize,
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: false,
  });
}

async function renderChapterWithRetry(page, chapterUrl, printCss, paperSize) {
  let lastError;
  for (let attempt = 1; attempt <= CHAPTER_RETRIES; attempt += 1) {
    try {
      return await renderChapterPdf(page, chapterUrl, printCss, paperSize);
    } catch (error) {
      lastError = error;
      if (attempt < CHAPTER_RETRIES) {
        console.warn(
          `    Retry ${attempt}/${CHAPTER_RETRIES - 1} for ${chapterUrl}`,
        );
      }
    }
  }
  throw lastError;
}

async function renderHtmlPdf(context, html, paperSize) {
  const htmlPage = await context.newPage();
  try {
    await htmlPage.setContent(html, { waitUntil: "load" });
    return await htmlPage.pdf({
      format: paperSize,
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: false,
    });
  } finally {
    await htmlPage.close();
  }
}

async function renderAllChapters(
  context,
  initialPage,
  chapters,
  printCss,
  paperSize,
  concurrency = DEFAULT_CONCURRENCY,
) {
  const chapterBuffers = new Array(chapters.length);
  const chapterPageCounts = new Array(chapters.length);
  const workerCount = Math.max(1, Math.min(concurrency, chapters.length));
  const extraPages = await Promise.all(
    Array.from({ length: workerCount - 1 }, () => context.newPage()),
  );
  const workerPages = [initialPage, ...extraPages];

  let nextIndex = 0;

  try {
    await Promise.all(
      workerPages.map(async (workerPage) => {
        while (true) {
          const index = nextIndex;
          nextIndex += 1;
          if (index >= chapters.length) break;

          const chapter = chapters[index];
          const number = String(index + 1).padStart(2, "0");
          const pdfBytes = await renderChapterWithRetry(
            workerPage,
            chapter.url,
            printCss,
            paperSize,
          );
          const loaded = await PDFDocument.load(pdfBytes);
          const count = loaded.getPageCount();
          chapterBuffers[index] = pdfBytes;
          chapterPageCounts[index] = count;
          console.log(
            `[${number}/${chapters.length}] ${chapter.label || chapter.url} (${count}p)`,
          );
        }
      }),
    );
  } finally {
    await Promise.all(extraPages.map((p) => p.close().catch(() => {})));
  }

  return { chapterBuffers, chapterPageCounts };
}

async function buildClickableTocBuffer(
  context,
  config,
  bookIndex,
  chapterPageCounts,
  coverPageCount,
) {
  if (!config.includeToc) return undefined;

  const { chapters, title, author } = bookIndex;
  const probeEntries = chapters.map((ch) => ({
    label: ch.label,
    url: ch.url,
    pageNumber: 1,
  }));
  const probeToc = await renderHtmlPdf(
    context,
    buildTocHtml({
      title,
      author,
      bookUrl: config.bookUrl,
      entries: probeEntries,
    }),
    config.paperSize,
  );
  const tocPageCount = (await PDFDocument.load(probeToc)).getPageCount();

  let runningPage = coverPageCount + tocPageCount + 1;
  const finalEntries = chapters.map((ch, idx) => {
    const entry = { label: ch.label, url: ch.url, pageNumber: runningPage };
    runningPage += chapterPageCounts[idx];
    return entry;
  });

  return renderHtmlPdf(
    context,
    buildTocHtml({
      title,
      author,
      bookUrl: config.bookUrl,
      entries: finalEntries,
    }),
    config.paperSize,
  );
}

async function saveBookOutputs(config, bookIndex, chapterBuffers, merged) {
  await fs.mkdir(path.dirname(config.outputPdf), { recursive: true });
  await fs.writeFile(config.outputPdf, merged.pdfBytes);
  const stat = await fs.stat(config.outputPdf);

  if (config.keepChapters) {
    const chaptersDir = path.join(
      path.dirname(config.outputPdf),
      config.bookSlug,
    );
    await fs.mkdir(chaptersDir, { recursive: true });
    for (let i = 0; i < chapterBuffers.length; i += 1) {
      const num = String(i + 1).padStart(2, "0");
      await fs.writeFile(
        path.join(chaptersDir, `${num}.pdf`),
        chapterBuffers[i],
      );
    }
    await fs.writeFile(
      path.join(chaptersDir, "manifest.json"),
      JSON.stringify(
        {
          bookUrl: config.bookUrl,
          title: bookIndex.title,
          author: bookIndex.author,
          chapters: merged.chapterPages,
        },
        null,
        2,
      ),
    );
  }

  return stat;
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const options = parseCliArgs(argv, env);
  if (options.help) {
    printUsage();
    return;
  }

  if (!options.url.trim() && !options.skipLogin && input.isTTY) {
    options.url = await promptInput(
      "Paste Zenn book URL (e.g. https://zenn.dev/<author>/books/<slug>): ",
    );
  }

  const config = buildBookConfig(options);
  const printCss = buildPrintCss(config.paperSize);

  console.log("\nZenn book PDF exporter");
  console.log("Book:", config.bookUrl);
  console.log(
    "A browser window will open. No password is collected by this script.\n",
  );

  let activeContext;
  const handleSignal = async (signal) => {
    console.error(`\nReceived ${signal}, closing browser...`);
    if (activeContext) await activeContext.close().catch(() => {});
    process.exit(130);
  };
  process.once("SIGINT", handleSignal);
  process.once("SIGTERM", handleSignal);

  try {
    let bookIndex;

    if (!config.skipLogin) {
      activeContext = await launchBrowserContext(config, false);
      const loginPage =
        activeContext.pages()[0] ?? (await activeContext.newPage());
      await gotoChecked(loginPage, config.bookUrl);
      await promptInput(
        "Check browser window. If Zenn asks, sign in manually. When book page is visible, return here and press Enter...\n",
      );
      bookIndex = await collectBookIndex(loginPage, config);
      await activeContext.close();
      activeContext = undefined;
    }

    activeContext = await launchBrowserContext(config, true);
    await blockNonEssentialRequests(activeContext);
    const page = activeContext.pages()[0] ?? (await activeContext.newPage());

    if (!bookIndex) {
      bookIndex = await collectBookIndex(page, config);
    }

    const startedAt = Date.now();
    const { chapters, title, author } = bookIndex;
    console.log(
      `\nFound ${chapters.length} viewer entries (concurrency: ${config.concurrency}).`,
    );

    const { chapterBuffers, chapterPageCounts } = await renderAllChapters(
      activeContext,
      page,
      chapters,
      printCss,
      config.paperSize,
      config.concurrency,
    );

    const [coverResult, synopsisResult] = await Promise.all([
      config.includeCover
        ? (async () => {
            const buf = await renderHtmlPdf(
              activeContext,
              buildCoverHtml({
                title,
                author,
                bookUrl: config.bookUrl,
                coverImageUrl: bookIndex.coverImageUrl,
              }),
              config.paperSize,
            );
            const pages = (await PDFDocument.load(buf)).getPageCount();
            return { buf, pages };
          })()
        : Promise.resolve(undefined),
      bookIndex.description
        ? (async () => {
            const buf = await renderHtmlPdf(
              activeContext,
              buildSynopsisHtml({
                title,
                author,
                description: bookIndex.description,
              }),
              config.paperSize,
            );
            const pages = (await PDFDocument.load(buf)).getPageCount();
            return { buf, pages };
          })()
        : Promise.resolve(undefined),
    ]);

    const coverBuffer = coverResult?.buf;
    const synopsisBuffer = synopsisResult?.buf;
    const frontMatterPages =
      (coverResult?.pages || 0) + (synopsisResult?.pages || 0);

    const tocBuffer = await buildClickableTocBuffer(
      activeContext,
      config,
      bookIndex,
      chapterPageCounts,
      frontMatterPages,
    );

    const merged = await mergeChapterPdfs({
      chapterBuffers,
      coverBuffer,
      synopsisBuffer,
      tocBuffer,
      chapters,
      metadata: {
        title,
        author,
        subject: "Personal offline reading copy of Zenn book",
        creator: "zenn-book-exporter",
      },
    });

    const stat = await saveBookOutputs(
      config,
      bookIndex,
      chapterBuffers,
      merged,
    );

    console.log("\nSUCCESS");
    console.log(`PDF: ${config.outputPdf}`);
    console.log(`Viewer entries: ${chapters.length}`);
    console.log(`PDF pages: ${merged.totalPages}`);
    console.log(`File size: ${(stat.size / 1024 / 1024).toFixed(1)} MB`);
    console.log(`Elapsed: ${((Date.now() - startedAt) / 1000).toFixed(2)}s`);
  } finally {
    process.removeListener("SIGINT", handleSignal);
    process.removeListener("SIGTERM", handleSignal);
    if (activeContext) await activeContext.close().catch(() => {});
  }
}

if (isMainModule(import.meta.url, process.argv[1])) {
  main().catch((error) => {
    console.error("\nEXPORT FAILED");
    console.error(error?.stack || error);
    console.error(
      "\nKeep this terminal output and share it if you need troubleshooting.",
    );
    process.exitCode = 1;
  });
}
