import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  DEFAULT_BOOK_URL,
  DEFAULT_OUTPUT_PDF,
  DEFAULT_PROFILE_DIR,
  buildBookConfig,
  getChapterLinks,
  isMainModule,
  parseCliArgs,
} from '../export.mjs';

test('parseCliArgs returns defaults when no flags or env vars are set', () => {
  const result = parseCliArgs([], {});
  assert.deepEqual(result, {
    url: DEFAULT_BOOK_URL,
    out: DEFAULT_OUTPUT_PDF,
    profileDir: DEFAULT_PROFILE_DIR,
    skipLogin: false,
    help: false,
  });
});

test('parseCliArgs prefers CLI flags over environment variables', () => {
  const result = parseCliArgs(
    ['--url', 'https://zenn.dev/alice/books/my-book', '--out', 'out.pdf', '--skip-login'],
    { ZENN_BOOK_URL: 'https://zenn.dev/bob/books/other', ZENN_OUT_PDF: 'env.pdf' }
  );
  assert.equal(result.url, 'https://zenn.dev/alice/books/my-book');
  assert.equal(result.out, 'out.pdf');
  assert.equal(result.skipLogin, true);
});

test('parseCliArgs throws on missing flag values and unknown flags', () => {
  assert.throws(() => parseCliArgs(['--url'], {}), /Missing value for --url/);
  assert.throws(() => parseCliArgs(['--bogus'], {}), /Unknown argument: --bogus/);
});

test('buildBookConfig normalizes trailing slash and derives viewer prefix', () => {
  const config = buildBookConfig({
    url: 'https://zenn.dev/alice/books/demo-book/',
    out: 'demo.pdf',
    profileDir: '.profile',
    skipLogin: false,
  });
  assert.equal(config.bookUrl, 'https://zenn.dev/alice/books/demo-book');
  assert.equal(config.bookOrigin, 'https://zenn.dev');
  assert.equal(config.viewerPrefix, '/alice/books/demo-book/viewer/');
  assert.equal(config.outputPdf, path.resolve('demo.pdf'));
});

test('buildBookConfig places default output inside output directory', () => {
  const defaults = parseCliArgs([], {});
  const config = buildBookConfig(defaults);
  assert.equal(config.outputPdf, path.resolve('output', 'Cursor-pstack-book.pdf'));
});

test('buildBookConfig rejects invalid or non-http URLs', () => {
  assert.throws(
    () => buildBookConfig({ url: 'not-a-url', out: 'a.pdf', profileDir: '.p' }),
    /Invalid book URL/
  );
  assert.throws(
    () => buildBookConfig({ url: 'file:///etc/passwd', out: 'a.pdf', profileDir: '.p' }),
    /Unsupported URL protocol/
  );
});

test('getChapterLinks deduplicates matching viewer URLs and ignores external links', () => {
  const anchors = [
    { href: 'https://zenn.dev/alice/books/demo/viewer/ch1?tab=1#top', label: 'Chapter 1' },
    { href: 'https://zenn.dev/alice/books/demo/viewer/ch1', label: 'Duplicate' },
    { href: 'https://zenn.dev/alice/books/demo/viewer/ch2', label: '' },
    { href: 'https://example.com/alice/books/demo/viewer/ch3', label: 'External' },
    { href: 'not a url', label: 'Broken' },
  ];

  const chapters = getChapterLinks(anchors, 'https://zenn.dev', '/alice/books/demo/viewer/');
  assert.deepEqual(chapters, [
    { url: 'https://zenn.dev/alice/books/demo/viewer/ch1', label: 'Chapter 1' },
    { url: 'https://zenn.dev/alice/books/demo/viewer/ch2', label: 'Chapter 2' },
  ]);
});

test('isMainModule matches resolved file URL only for entry script', () => {
  const fakeEntry = path.resolve('export.mjs');
  const metaUrl = pathToFileURL(fakeEntry).href;
  assert.equal(isMainModule(metaUrl, 'export.mjs'), true);
  assert.equal(isMainModule(metaUrl, 'other.mjs'), false);
  assert.equal(isMainModule(metaUrl, undefined), false);
});
