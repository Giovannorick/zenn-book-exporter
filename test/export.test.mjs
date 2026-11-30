import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import {
  DEFAULT_CONCURRENCY,
  DEFAULT_PROFILE_DIR,
  buildBookConfig,
  buildPrintCss,
  deriveDefaultOutputPath,
  getChapterLinks,
  isMainModule,
  parseCliArgs,
} from "../export.mjs";
import {
  TOC_LINK_PREFIX,
  addPdfOutlines,
  buildCoverHtml,
  buildSynopsisHtml,
  buildTocHtml,
  mergeChapterPdfs,
  rewriteTocLinkAnnotations,
} from "../src/pdf.mjs";

test("parseCliArgs returns defaults when no flags or env vars are set", () => {
  const result = parseCliArgs([], {});
  assert.deepEqual(result, {
    url: "",
    out: "",
    profileDir: DEFAULT_PROFILE_DIR,
    paperSize: "A4",
    concurrency: String(DEFAULT_CONCURRENCY),
    executablePath: "",
    keepChapters: false,
    includeCover: true,
    includeToc: true,
    skipLogin: false,
    help: false,
  });
});

test("parseCliArgs prefers CLI flags over environment variables", () => {
  const result = parseCliArgs(
    [
      "--url",
      "https://zenn.dev/alice/books/my-book",
      "--out",
      "out.pdf",
      "--paper-size",
      "Letter",
      "--concurrency",
      "8",
      "--keep-chapters",
      "--no-cover",
      "--no-toc",
      "--skip-login",
    ],
    {
      ZENN_BOOK_URL: "https://zenn.dev/bob/books/other",
      ZENN_OUT_PDF: "env.pdf",
      ZENN_CONCURRENCY: "4",
    },
  );
  assert.equal(result.url, "https://zenn.dev/alice/books/my-book");
  assert.equal(result.out, "out.pdf");
  assert.equal(result.paperSize, "Letter");
  assert.equal(result.concurrency, "8");
  assert.equal(result.keepChapters, true);
  assert.equal(result.includeCover, false);
  assert.equal(result.includeToc, false);
  assert.equal(result.skipLogin, true);
});

test("parseCliArgs throws on missing flag values and unknown flags", () => {
  assert.throws(() => parseCliArgs(["--url"], {}), /Missing value for --url/);
  assert.throws(
    () => parseCliArgs(["--bogus"], {}),
    /Unknown argument: --bogus/,
  );
});

test("deriveDefaultOutputPath derives output/<slug>.pdf from book URL", () => {
  assert.equal(
    deriveDefaultOutputPath("https://zenn.dev/alice/books/my-awesome-book/"),
    "output/my-awesome-book.pdf",
  );
});

test("buildBookConfig normalizes trailing slash and derives viewer prefix", () => {
  const config = buildBookConfig({
    url: "https://zenn.dev/alice/books/demo-book/",
    out: "",
    profileDir: ".profile",
    paperSize: "A4",
    skipLogin: false,
  });
  assert.equal(config.bookUrl, "https://zenn.dev/alice/books/demo-book");
  assert.equal(config.bookOrigin, "https://zenn.dev");
  assert.equal(config.bookSlug, "demo-book");
  assert.equal(config.viewerPrefix, "/alice/books/demo-book/viewer/");
  assert.equal(config.outputPdf, path.resolve("output", "demo-book.pdf"));
});

test("buildBookConfig rejects missing, invalid URLs and unsupported options", () => {
  assert.throws(
    () => buildBookConfig({ url: "", out: "a.pdf", profileDir: ".p" }),
    /Missing book URL/,
  );
  assert.throws(
    () => buildBookConfig({ url: "not-a-url", out: "a.pdf", profileDir: ".p" }),
    /Invalid book URL/,
  );
  assert.throws(
    () =>
      buildBookConfig({
        url: "file:///etc/passwd",
        out: "a.pdf",
        profileDir: ".p",
      }),
    /Unsupported URL protocol/,
  );
  assert.throws(
    () =>
      buildBookConfig({
        url: "https://zenn.dev/alice/books/demo",
        out: "a.pdf",
        paperSize: "A3",
      }),
    /Unsupported paper size/,
  );
  assert.throws(
    () =>
      buildBookConfig({
        url: "https://zenn.dev/alice/books/demo",
        out: "a.pdf",
        concurrency: "0",
      }),
    /Unsupported concurrency/,
  );
  assert.throws(
    () =>
      buildBookConfig({
        url: "https://zenn.dev/alice/books/demo",
        out: "a.pdf",
        concurrency: "abc",
      }),
    /Unsupported concurrency/,
  );
  assert.throws(
    () =>
      buildBookConfig({
        url: "https://zenn.dev/alice/books/demo",
        out: "a.pdf",
        concurrency: "17",
      }),
    /Unsupported concurrency/,
  );
  assert.throws(
    () =>
      buildBookConfig({
        url: "https://zenn.dev/alice/books/demo",
        out: "a.pdf",
        concurrency: "1.5",
      }),
    /Unsupported concurrency/,
  );
});

test("buildPrintCss applies HD print color, typography, and pagination rules", () => {
  const css = buildPrintCss("Letter");
  assert.match(css, /@page\s*\{\s*size:\s*Letter;/);
  assert.match(css, /print-color-adjust:\s*exact/);
  assert.match(css, /text-rendering:\s*optimizeLegibility/);
  assert.match(css, /image-rendering:\s*high-quality/);
  assert.match(css, /orphans:\s*3;\s*widows:\s*3;/);
});

test("getChapterLinks deduplicates matching viewer URLs and ignores external links", () => {
  const anchors = [
    {
      href: "https://zenn.dev/alice/books/demo/viewer/ch1?tab=1#top",
      label: "Chapter 1",
    },
    {
      href: "https://zenn.dev/alice/books/demo/viewer/ch1",
      label: "Duplicate",
    },
    { href: "https://zenn.dev/alice/books/demo/viewer/ch2", label: "" },
    {
      href: "https://example.com/alice/books/demo/viewer/ch3",
      label: "External",
    },
    { href: "not a url", label: "Broken" },
  ];

  const chapters = getChapterLinks(
    anchors,
    "https://zenn.dev",
    "/alice/books/demo/viewer/",
  );
  assert.deepEqual(chapters, [
    { url: "https://zenn.dev/alice/books/demo/viewer/ch1", label: "Chapter 1" },
    { url: "https://zenn.dev/alice/books/demo/viewer/ch2", label: "Chapter 2" },
  ]);
});

test("isMainModule matches resolved file URL only for entry script", () => {
  const fakeEntry = path.resolve("export.mjs");
  const metaUrl = pathToFileURL(fakeEntry).href;
  assert.equal(isMainModule(metaUrl, "export.mjs"), true);
  assert.equal(isMainModule(metaUrl, "other.mjs"), false);
  assert.equal(isMainModule(metaUrl, undefined), false);
});

test("buildTocHtml escapes HTML and renders clickable chapter links", () => {
  const html = buildTocHtml({
    title: "Test <Book>",
    author: "kaito",
    bookUrl: "https://zenn.dev/alice/books/demo",
    entries: [{ label: "第1章 & Intro", pageNumber: 2 }],
  });
  assert.match(html, /Test &lt;Book&gt;/);
  assert.match(html, /第1章 &amp; Intro/);
  assert.match(html, /p\.2/);
  assert.ok(html.includes(`href="${TOC_LINK_PREFIX}0"`));
});

test("buildCoverHtml renders full-page cover image when provided and typographic cover otherwise", () => {
  const withImg = buildCoverHtml({
    title: "My <Book>",
    author: "kaito",
    bookUrl: "https://zenn.dev/alice/books/demo",
    coverImageUrl: "https://res.cloudinary.com/demo/cover.png",
    exportedAt: "2026-11-30",
  });
  assert.match(withImg, /width: 210mm;/);
  assert.match(withImg, /height: 297mm;/);
  assert.match(withImg, /object-fit: cover;/);
  assert.match(
    withImg,
    /<img class="cover" src="https:\/\/res\.cloudinary\.com\/demo\/cover\.png"/,
  );

  const withoutImg = buildCoverHtml({
    title: "No <Cover>",
    author: "kaito",
    bookUrl: "https://zenn.dev/alice/books/demo",
    coverImageUrl: "",
    exportedAt: "2026-11-30",
  });
  assert.doesNotMatch(withoutImg, /<img /);
  assert.match(withoutImg, /No &lt;Cover&gt;/);
  assert.match(withoutImg, /Exported 2026-11-30/);
});

test("buildSynopsisHtml escapes HTML and splits paragraphs", () => {
  const html = buildSynopsisHtml({
    title: "Demo <Book>",
    author: "kaito",
    description: "First paragraph & intro.\n\nSecond paragraph.",
  });
  assert.match(html, /Demo &lt;Book&gt;/);
  assert.match(html, /<p>First paragraph &amp; intro\.<\/p>/);
  assert.match(html, /<p>Second paragraph\.<\/p>/);
});

test("rewriteTocLinkAnnotations converts placeholder URI links to internal page Dest", async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  const tocPage = doc.addPage();
  const ch1Page = doc.addPage();

  const action = PDFDict.withContext(doc.context);
  action.set(PDFName.of("S"), PDFName.of("URI"));
  action.set(PDFName.of("URI"), PDFString.of(`${TOC_LINK_PREFIX}0`));

  const annot = PDFDict.withContext(doc.context);
  annot.set(PDFName.of("Type"), PDFName.of("Annot"));
  annot.set(PDFName.of("Subtype"), PDFName.of("Link"));
  annot.set(PDFName.of("A"), action);

  const annots = PDFArray.withContext(doc.context);
  annots.push(annot);
  tocPage.node.set(PDFName.of("Annots"), annots);

  rewriteTocLinkAnnotations(doc, 1, 1, [ch1Page.ref]);

  assert.equal(annot.get(PDFName.of("A")), undefined);
  const dest = annot.lookupMaybe(PDFName.of("Dest"), PDFArray);
  assert.ok(dest);
  assert.equal(dest.get(0), ch1Page.ref);
});

test("mergeChapterPdfs merges cover, synopsis, TOC, and chapters and writes PDF outlines", async () => {
  const coverDoc = await PDFDocument.create();
  coverDoc.addPage();
  const coverBuffer = await coverDoc.save();

  const synopsisDoc = await PDFDocument.create();
  synopsisDoc.addPage();
  const synopsisBuffer = await synopsisDoc.save();

  const tocDoc = await PDFDocument.create();
  tocDoc.addPage();
  const tocBuffer = await tocDoc.save();

  const ch1Doc = await PDFDocument.create();
  ch1Doc.addPage();
  ch1Doc.addPage();
  const ch1Buffer = await ch1Doc.save();

  const ch2Doc = await PDFDocument.create();
  ch2Doc.addPage();
  const ch2Buffer = await ch2Doc.save();

  const merged = await mergeChapterPdfs({
    chapterBuffers: [ch1Buffer, ch2Buffer],
    coverBuffer,
    synopsisBuffer,
    tocBuffer,
    chapters: [
      { label: "第1章", url: "https://zenn.dev/a/books/b/viewer/1" },
      { label: "Chapter 2", url: "https://zenn.dev/a/books/b/viewer/2" },
    ],
    metadata: {
      title: "Demo",
      author: "Alice",
      subject: "Test",
      creator: "zenn-book-exporter",
    },
  });

  assert.equal(merged.totalPages, 6);
  assert.deepEqual(
    merged.chapterPages.map((c) => ({
      startPage: c.startPage,
      pageCount: c.pageCount,
    })),
    [
      { startPage: 4, pageCount: 2 },
      { startPage: 6, pageCount: 1 },
    ],
  );

  const parsed = await PDFDocument.load(merged.pdfBytes);
  assert.ok(parsed.catalog.get(PDFName.of("Outlines")));
});

test("addPdfOutlines handles empty items without mutating catalog", async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  addPdfOutlines(doc, []);
  assert.equal(doc.catalog.get(PDFName.of("Outlines")), undefined);
});
