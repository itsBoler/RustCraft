#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'out');
const ASSETS_WWW_DIR = path.join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'www');
const SKIP_COPY = process.argv.includes('--no-copy');

/**
 * Unwraps top-level `@layer name { ... }` blocks while preserving exact source
 * order and removing empty `@layer a, b;` statements.
 * This ensures Tailwind v4 utilities and preflight work identically on older
 * Android System WebViews (Chromium < 99) that silently drop `@layer` blocks.
 */
function unwrapCssLayers(css) {
  let out = '';
  let i = 0;
  const len = css.length;

  function skipString(pos) {
    const quote = css[pos];
    let p = pos + 1;
    while (p < len) {
      if (css[p] === '\\') {
        p += 2;
        continue;
      }
      if (css[p] === quote) return p + 1;
      p++;
    }
    return len;
  }

  function skipComment(pos) {
    const end = css.indexOf('*/', pos + 2);
    return end === -1 ? len : end + 2;
  }

  function findMatchingBrace(openPos) {
    let depth = 1;
    let p = openPos + 1;
    while (p < len) {
      const ch = css[p];
      if (ch === '"' || ch === "'") {
        p = skipString(p);
        continue;
      }
      if (ch === '/' && css[p + 1] === '*') {
        p = skipComment(p);
        continue;
      }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return p;
      }
      p++;
    }
    return -1;
  }

  while (i < len) {
    if (css[i] === '"' || css[i] === "'") {
      const end = skipString(i);
      out += css.slice(i, end);
      i = end;
      continue;
    }
    if (css[i] === '/' && css[i + 1] === '*') {
      const end = skipComment(i);
      out += css.slice(i, end);
      i = end;
      continue;
    }

    if (
      css.startsWith('@layer', i) &&
      (i === 0 || /[\s};/]/.test(css[i - 1])) &&
      /[\s{;]/.test(css[i + 6] ?? '')
    ) {
      let j = i + 6;
      while (j < len && css[j] !== '{' && css[j] !== ';') {
        if (css[j] === '"' || css[j] === "'") j = skipString(j);
        else if (css[j] === '/' && css[j + 1] === '*') j = skipComment(j);
        else j++;
      }
      if (j < len && css[j] === ';') {
        // Drop empty `@layer components;` / `@layer a, b;` declaration
        i = j + 1;
        continue;
      }
      if (j < len && css[j] === '{') {
        const closePos = findMatchingBrace(j);
        if (closePos !== -1) {
          out += unwrapCssLayers(css.slice(j + 1, closePos));
          i = closePos + 1;
          continue;
        }
      }
    }

    out += css[i];
    i++;
  }

  return out;
}

/**
 * Adds a `100vh` fallback right before `100dvh` declarations for Android
 * WebViews older than Chromium 108.
 */
function addViewportUnitFallbacks(css) {
  return css.replace(/height\s*:\s*100dvh(?=[;}])/g, 'height:100vh;height:100dvh');
}

function countBraces(css) {
  let open = 0;
  let close = 0;
  let i = 0;
  while (i < css.length) {
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      while (i < css.length) {
        if (css[i] === '\\') {
          i += 2;
          continue;
        }
        if (css[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end === -1 ? css.length : end + 2;
      continue;
    }
    if (ch === '{') open++;
    else if (ch === '}') close++;
    i++;
  }
  return { open, close };
}

function main() {
  const indexPath = path.join(OUT_DIR, 'index.html');
  if (!fs.existsSync(indexPath)) {
    console.error(`ERROR: Missing ${indexPath}. Run with NODE_ENV=production BUILD_STATIC=true npm run build first.`);
    process.exit(1);
  }

  let html = fs.readFileSync(indexPath, 'utf8');
  const stylesheetLinks = [];
  const linkRegex = /<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi;

  html = html.replace(linkRegex, (tag) => {
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
    if (!hrefMatch) return tag;
    const href = hrefMatch[1];
    if (!href.startsWith('/_next/static/css/')) return tag;

    const cssFilePath = path.join(OUT_DIR, href.replace(/^\//, ''));
    if (!fs.existsSync(cssFilePath)) {
      console.error(`ERROR: Referenced CSS file missing: ${cssFilePath}`);
      process.exit(1);
    }

    const rawCss = fs.readFileSync(cssFilePath, 'utf8');
    const unwrapped = addViewportUnitFallbacks(unwrapCssLayers(rawCss));
    const { open, close } = countBraces(unwrapped);
    if (open !== close) {
      console.error(`ERROR: Brace mismatch after unwrapping @layer in ${href}: {=${open}, }=${close}`);
      process.exit(1);
    }
    if (/@layer\b/.test(unwrapped)) {
      console.error(`ERROR: Remaining @layer directive detected in ${href}`);
      process.exit(1);
    }

    // Write flattened CSS back to disk so any RSC stylesheet re-fetch also gets Android-safe CSS
    fs.writeFileSync(cssFilePath, unwrapped, 'utf8');
    stylesheetLinks.push({ href, css: unwrapped });

    const safeInline = unwrapped.replace(/<\/style/gi, '<\\/style');
    return `<style id="ferro-offline-css" data-href="${href}">${safeInline}</style>`;
  });

  if (stylesheetLinks.length === 0) {
    console.error('ERROR: No /_next/static/css/ stylesheet link found in out/index.html.');
    process.exit(1);
  }

  const totalCssBytes = stylesheetLinks.reduce((sum, item) => sum + Buffer.byteLength(item.css, 'utf8'), 0);
  if (totalCssBytes < 10_000) {
    console.error(`ERROR: Inlined CSS unexpectedly small (${totalCssBytes} bytes).`);
    process.exit(1);
  }

  fs.writeFileSync(indexPath, html, 'utf8');

  // Remove user chat screenshot attachments from the APK bundle
  const aistudioAssets = path.join(OUT_DIR, 'assets', 'aistudio');
  if (fs.existsSync(aistudioAssets)) {
    fs.rmSync(aistudioAssets, { recursive: true, force: true });
  }

  if (!SKIP_COPY) {
    fs.rmSync(ASSETS_WWW_DIR, { recursive: true, force: true });
    fs.mkdirSync(ASSETS_WWW_DIR, { recursive: true });
    fs.cpSync(OUT_DIR, ASSETS_WWW_DIR, { recursive: true });
    const bundledIndex = path.join(ASSETS_WWW_DIR, 'index.html');
    if (!fs.existsSync(bundledIndex)) {
      console.error('ERROR: Failed to copy index.html into Android assets/www/.');
      process.exit(1);
    }
    console.log(`Copied offline bundle to ${ASSETS_WWW_DIR}`);
  }

  console.log(
    `OK: Flattened @layer + added 100vh fallback + inlined ${stylesheetLinks.length} stylesheet(s) (${(
      totalCssBytes / 1024
    ).toFixed(1)} KB) into out/index.html`
  );
}

main();
