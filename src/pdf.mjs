import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  PDFString,
} from "pdf-lib";

export const TOC_LINK_PREFIX = "https://toc.invalid/ch/";

export function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildCoverHtml({
  title,
  author,
  bookUrl,
  coverImageUrl,
  exportedAt,
}) {
  if (coverImageUrl) {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 210mm;
      height: 297mm;
      overflow: hidden;
      background: #000;
    }
    .cover-wrap {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #000;
    }
    .cover {
      width: 210mm;
      height: 297mm;
      object-fit: cover;
      object-position: center top;
      display: block;
    }
  </style>
</head>
<body>
  <div class="cover-wrap">
    <img class="cover" src="${escapeHtml(coverImageUrl)}" alt="${escapeHtml(title)}" />
  </div>
</body>
</html>`;
  }

  const safeDate = exportedAt || new Date().toISOString().slice(0, 10);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4; margin: 20mm 18mm; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      text-align: center;
      color: #151515;
      background: #fff;
      font-family: 'Noto Sans JP', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', 'Meiryo', Arial, sans-serif;
    }
    h1 {
      font-size: 22pt;
      line-height: 1.35;
      margin: 0 0 12px;
      max-width: 90%;
    }
    .author {
      font-size: 12pt;
      color: #444;
      margin: 0 0 24px;
    }
    .footer {
      font-size: 9pt;
      color: #666;
      line-height: 1.6;
      word-break: break-all;
      max-width: 85%;
    }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  ${author ? `<p class="author">${escapeHtml(author)}</p>` : ""}
  <p class="footer">${escapeHtml(bookUrl)}<br />Exported ${escapeHtml(safeDate)}</p>
</body>
</html>`;
}

export function buildSynopsisHtml({ title, author, description }) {
  const paragraphs = String(description || "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replaceAll("\n", "<br />")}</p>`)
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4; margin: 22mm 20mm; }
    body {
      margin: 0;
      color: #151515;
      background: #fff;
      font-family: 'Noto Sans JP', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', 'Meiryo', Arial, sans-serif;
      font-size: 11pt;
      line-height: 1.75;
    }
    .eyebrow {
      font-size: 9.5pt;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #666;
      margin: 0 0 8px;
    }
    h1 {
      font-size: 17pt;
      line-height: 1.35;
      margin: 0 0 6px;
    }
    .author {
      font-size: 10pt;
      color: #555;
      margin: 0 0 20px;
      padding-bottom: 12px;
      border-bottom: 1px solid #ddd;
    }
    .synopsis p {
      margin: 0 0 14px;
    }
  </style>
</head>
<body>
  <p class="eyebrow">Synopsis</p>
  <h1>${escapeHtml(title)}</h1>
  ${author ? `<p class="author">${escapeHtml(author)}</p>` : ""}
  <div class="synopsis">${paragraphs}</div>
</body>
</html>`;
}

export function buildTocHtml({ title, author, bookUrl, entries }) {
  const rows = entries
    .map(
      (entry, index) => `
      <li>
        <a href="${TOC_LINK_PREFIX}${index}">
          <span class="num">${String(index + 1).padStart(2, "0")}</span>
          <span class="label">${escapeHtml(entry.label)}</span>
          <span class="page">p.${entry.pageNumber}</span>
        </a>
      </li>`,
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4; margin: 18mm 16mm; }
    body {
      margin: 0;
      color: #151515;
      background: #fff;
      font-family: 'Noto Sans JP', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', 'Meiryo', Arial, sans-serif;
      font-size: 10.5pt;
      line-height: 1.5;
    }
    h1 { font-size: 18pt; margin: 0 0 6px; line-height: 1.3; }
    .meta { color: #555; font-size: 9.5pt; margin: 0 0 18px; word-break: break-all; }
    h2 { font-size: 12pt; margin: 0 0 10px; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
    ol { list-style: none; margin: 0; padding: 0; }
    li {
      border-bottom: 1px dotted #e5e5e5;
      break-inside: avoid;
    }
    li a {
      display: flex;
      align-items: baseline;
      gap: 10px;
      padding: 4px 0;
      color: inherit;
      text-decoration: none;
    }
    .num { color: #666; font-variant-numeric: tabular-nums; min-width: 24px; }
    .label { flex: 1; }
    .page { color: #444; font-variant-numeric: tabular-nums; }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <p class="meta">${author ? `${escapeHtml(author)} · ` : ""}${escapeHtml(bookUrl)}</p>
  <h2>Table of Contents</h2>
  <ol>${rows}</ol>
</body>
</html>`;
}

export function addPdfOutlines(pdfDoc, items) {
  if (!items || items.length === 0) return;

  const pages = pdfDoc.getPages();
  const context = pdfDoc.context;
  const outlinesRef = context.nextRef();
  const itemRefs = items.map(() => context.nextRef());

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const page = pages[item.pageIndex];
    if (!page) continue;

    const dest = PDFArray.withContext(context);
    dest.push(page.ref);
    dest.push(PDFName.of("XYZ"));
    dest.push(PDFNull);
    dest.push(PDFNull);
    dest.push(PDFNull);

    const dict = PDFDict.withContext(context);
    dict.set(PDFName.of("Title"), PDFHexString.fromText(item.title));
    dict.set(PDFName.of("Parent"), outlinesRef);
    dict.set(PDFName.of("Dest"), dest);
    if (i > 0) dict.set(PDFName.of("Prev"), itemRefs[i - 1]);
    if (i < items.length - 1) dict.set(PDFName.of("Next"), itemRefs[i + 1]);

    context.assign(itemRefs[i], dict);
  }

  const outlinesDict = PDFDict.withContext(context);
  outlinesDict.set(PDFName.of("Type"), PDFName.of("Outlines"));
  outlinesDict.set(PDFName.of("First"), itemRefs[0]);
  outlinesDict.set(PDFName.of("Last"), itemRefs[itemRefs.length - 1]);
  outlinesDict.set(PDFName.of("Count"), PDFNumber.of(items.length));

  context.assign(outlinesRef, outlinesDict);
  pdfDoc.catalog.set(PDFName.of("Outlines"), outlinesRef);
  pdfDoc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));
}

export function rewriteTocLinkAnnotations(
  pdfDoc,
  tocStartPageIndex,
  tocPageCount,
  chapterStartPageRefs,
) {
  if (tocPageCount <= 0 || chapterStartPageRefs.length === 0) return;

  const pages = pdfDoc.getPages();
  const context = pdfDoc.context;
  const endIdx = tocStartPageIndex + tocPageCount;

  for (let pageIdx = tocStartPageIndex; pageIdx < endIdx; pageIdx += 1) {
    const page = pages[pageIdx];
    const annots = page?.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
    if (!annots) continue;

    for (let i = 0; i < annots.size(); i += 1) {
      const annot = annots.lookupMaybe(i, PDFDict);
      const action = annot?.lookupMaybe(PDFName.of("A"), PDFDict);
      const uriObj = action?.get(PDFName.of("URI"));
      const uri =
        uriObj instanceof PDFString || uriObj instanceof PDFHexString
          ? uriObj.decodeText()
          : "";
      if (!uri.startsWith(TOC_LINK_PREFIX)) continue;

      const chapterIdx = Number(uri.slice(TOC_LINK_PREFIX.length));
      const targetRef = chapterStartPageRefs[chapterIdx];
      if (!targetRef) continue;

      const dest = PDFArray.withContext(context);
      dest.push(targetRef);
      dest.push(PDFName.of("XYZ"));
      dest.push(PDFNull);
      dest.push(PDFNull);
      dest.push(PDFNull);

      annot.delete(PDFName.of("A"));
      annot.set(PDFName.of("Dest"), dest);
    }
  }
}

export async function mergeChapterPdfs({
  chapterBuffers,
  coverBuffer,
  synopsisBuffer,
  tocBuffer,
  chapters,
  metadata,
}) {
  const mergedPdf = await PDFDocument.create();
  mergedPdf.setTitle(metadata.title);
  if (metadata.author) mergedPdf.setAuthor(metadata.author);
  mergedPdf.setSubject(metadata.subject);
  mergedPdf.setCreator(metadata.creator);

  for (const frontBuffer of [coverBuffer, synopsisBuffer]) {
    if (!frontBuffer) continue;
    const frontPdf = await PDFDocument.load(frontBuffer);
    const frontPages = await mergedPdf.copyPages(
      frontPdf,
      frontPdf.getPageIndices(),
    );
    for (const page of frontPages) mergedPdf.addPage(page);
  }

  const tocStartPageIndex = mergedPdf.getPageCount();
  let tocPageCount = 0;
  if (tocBuffer) {
    const tocPdf = await PDFDocument.load(tocBuffer);
    const tocPages = await mergedPdf.copyPages(tocPdf, tocPdf.getPageIndices());
    for (const page of tocPages) mergedPdf.addPage(page);
    tocPageCount = tocPages.length;
  }

  const outlineItems = [];
  const chapterPages = [];
  const chapterStartPageRefs = [];

  for (let i = 0; i < chapterBuffers.length; i += 1) {
    const chapterPdf = await PDFDocument.load(chapterBuffers[i]);
    const startPageIndex = mergedPdf.getPageCount();
    const copiedPages = await mergedPdf.copyPages(
      chapterPdf,
      chapterPdf.getPageIndices(),
    );
    for (const page of copiedPages) mergedPdf.addPage(page);

    const startPage = mergedPdf.getPages()[startPageIndex];
    if (startPage) chapterStartPageRefs.push(startPage.ref);

    outlineItems.push({
      title: chapters[i]?.label || `Chapter ${i + 1}`,
      pageIndex: startPageIndex,
    });
    chapterPages.push({
      index: i + 1,
      label: chapters[i]?.label || `Chapter ${i + 1}`,
      url: chapters[i]?.url || "",
      startPage: startPageIndex + 1,
      pageCount: copiedPages.length,
    });
  }

  rewriteTocLinkAnnotations(
    mergedPdf,
    tocStartPageIndex,
    tocPageCount,
    chapterStartPageRefs,
  );
  addPdfOutlines(mergedPdf, outlineItems);

  const pdfBytes = await mergedPdf.save({ useObjectStreams: true });
  return {
    pdfBytes,
    totalPages: mergedPdf.getPageCount(),
    chapterPages,
  };
}
