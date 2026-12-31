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

const POLYFILL_AND_DIAG_SCRIPT = `<script id="ferro-polyfills">(function(){
var root=document.documentElement;
if(typeof globalThis==='undefined'){window.globalThis=window;}
if(!Object.hasOwn){Object.hasOwn=function(o,p){return Object.prototype.hasOwnProperty.call(o,p);};}
if(!Array.prototype.at){Array.prototype.at=function(n){n=Math.trunc(n)||0;if(n<0)n+=this.length;if(n<0||n>=this.length)return undefined;return this[n];};}
if(!String.prototype.at){String.prototype.at=function(n){n=Math.trunc(n)||0;if(n<0)n+=this.length;if(n<0||n>=this.length)return undefined;return this.charAt(n);};}
if(!String.prototype.replaceAll){String.prototype.replaceAll=function(s,r){if(s instanceof RegExp){if(!s.global)throw new TypeError('replaceAll requires global RegExp');return this.replace(s,r);}return this.split(String(s)).join(typeof r==='function'?r(String(s)):String(r));};}
if(typeof queueMicrotask!=='function'){window.queueMicrotask=function(cb){Promise.resolve().then(cb).catch(function(e){setTimeout(function(){throw e;},0);});};}
if(typeof window.matchMedia!=='function'){window.matchMedia=function(q){return{matches:false,media:String(q||''),onchange:null,addListener:function(){},removeListener:function(){},addEventListener:function(){},removeEventListener:function(){},dispatchEvent:function(){return false;}};};}
if(!Array.prototype.flat){Array.prototype.flat=function(d){var depth=d===undefined?1:Number(d);return this.reduce(function(acc,val){return acc.concat(Array.isArray(val)&&depth>0?val.flat(depth-1):val);},[]);};}
var errors=[];
function showDiag(title,detail){
  if(root.dataset.ferroHydrated==='1'&&!errors.length)return;
  var existing=document.getElementById('ferro-diag-banner');
  var uaMatch=(navigator.userAgent||'').match(/Chrome\\/([0-9.]+)/);
  var wvVer=uaMatch?'WebView Chrome '+uaMatch[1]:(navigator.userAgent||'unknown');
  var msg=title+'\\n'+detail+'\\n['+wvVer+']';
  if(existing){var pre=existing.querySelector('pre');if(pre)pre.textContent=msg;return;}
  if(!document.body){setTimeout(function(){showDiag(title,detail);},60);return;}
  var bar=document.createElement('div');
  bar.id='ferro-diag-banner';
  bar.setAttribute('style','position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;background:#241414;color:#ffd2d2;border:1px solid #e05252;border-radius:10px;padding:10px 12px;font-family:monospace;font-size:11px;line-height:1.4;box-shadow:0 8px 28px rgba(0,0,0,0.65);');
  var row=document.createElement('div');
  row.setAttribute('style','display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;font-family:sans-serif;font-weight:600;');
  var label=document.createElement('span');
  label.textContent='FerroIDE Startup Diagnostic';
  var btns=document.createElement('div');
  btns.setAttribute('style','display:flex;gap:6px;');
  var copyBtn=document.createElement('button');
  copyBtn.type='button';
  copyBtn.textContent='Copy';
  copyBtn.setAttribute('style','background:#3b2020;color:#ffe4e4;border:1px solid #a84848;border-radius:6px;padding:3px 8px;font-size:11px;');
  copyBtn.onclick=function(){
    try{if(window.FerroNative&&window.FerroNative.copyToClipboard){window.FerroNative.copyToClipboard(msg);copyBtn.textContent='Copied';return;}}catch(e){}
    try{var ta=document.createElement('textarea');ta.value=msg;document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();copyBtn.textContent='Copied';}catch(e){}
  };
  var closeBtn=document.createElement('button');
  closeBtn.type='button';
  closeBtn.textContent='Close';
  closeBtn.setAttribute('style','background:transparent;color:#ffd2d2;border:1px solid #754040;border-radius:6px;padding:3px 8px;font-size:11px;');
  closeBtn.onclick=function(){bar.remove();};
  btns.appendChild(copyBtn);
  btns.appendChild(closeBtn);
  row.appendChild(label);
  row.appendChild(btns);
  var pre=document.createElement('pre');
  pre.setAttribute('style','margin:0;white-space:pre-wrap;word-break:break-word;max-height:140px;overflow:auto;');
  pre.textContent=msg;
  bar.appendChild(row);
  bar.appendChild(pre);
  document.body.appendChild(bar);
}
window.addEventListener('error',function(e){
  var info=(e&&e.message?e.message:'Script error')+(e&&e.filename?' @ '+e.filename.split('/').pop()+':'+(e.lineno||0):'');
  errors.push(info);
  showDiag('Runtime / Script Error',errors.slice(0,4).join('\\n'));
},true);
window.addEventListener('unhandledrejection',function(e){
  var r=e&&e.reason;
  var info='Unhandled promise: '+(r&&r.message?r.message:String(r||'unknown'));
  errors.push(info);
  showDiag('Startup Rejection',errors.slice(0,4).join('\\n'));
});
setTimeout(function(){
  if(root.dataset.ferroHydrated!=='1'){
    showDiag('App did not finish booting (hydration stalled)',errors.length?errors.slice(0,4).join('\\n'):'No script error reported — check WebView version or asset loading.');
  }
},4000);
})();</script>`;

function walkJsFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkJsFiles(full));
    else if (entry.name.endsWith('.js')) results.push(full);
  }
  return results;
}

async function scanAndLowerModernJs() {
  const chunksDir = path.join(OUT_DIR, '_next', 'static', 'chunks');
  const files = walkJsFiles(chunksDir);
  if (files.length === 0) return { scanned: 0, lowered: 0, remaining: 0 };

  let ts = null;
  try {
    const mod = await import('typescript');
    ts = mod.default || mod;
  } catch {
    ts = null;
  }

  let lowered = 0;
  let remaining = 0;
  const suspiciousTokens = [];

  const hasModernSyntaxAst = (code, filename) => {
    if (!ts) {
      return /\?\.(?!\d)|\?\?=|\|\|=|&&=|\?\?/.test(code);
    }
    const sf = ts.createSourceFile(filename, code, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
    let found = false;
    const visit = (node) => {
      if (found) return;
      if (
        (ts.isPropertyAccessExpression(node) && node.questionDotToken) ||
        (ts.isElementAccessExpression(node) && node.questionDotToken) ||
        (ts.isCallExpression(node) && node.questionDotToken)
      ) {
        found = true;
        return;
      }
      if (ts.isBinaryExpression(node)) {
        const op = node.operatorToken.kind;
        if (
          op === ts.SyntaxKind.QuestionQuestionToken ||
          op === ts.SyntaxKind.QuestionQuestionEqualsToken ||
          op === ts.SyntaxKind.BarBarEqualsToken ||
          op === ts.SyntaxKind.AmpersandAmpersandEqualsToken
        ) {
          found = true;
          return;
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    return found;
  };

  for (const filePath of files) {
    const rel = path.relative(OUT_DIR, filePath);
    const code = fs.readFileSync(filePath, 'utf8');
    if (!hasModernSyntaxAst(code, filePath)) continue;

    if (!ts) {
      remaining++;
      suspiciousTokens.push(rel);
      continue;
    }

    const res = ts.transpileModule(code, {
      fileName: filePath,
      compilerOptions: {
        target: ts.ScriptTarget.ES2017,
        module: ts.ModuleKind.Preserve,
        allowJs: true,
        removeComments: false,
      },
    });
    fs.writeFileSync(filePath, res.outputText, 'utf8');
    lowered++;

    if (hasModernSyntaxAst(res.outputText, filePath)) {
      remaining++;
      suspiciousTokens.push(rel);
    }
  }

  if (suspiciousTokens.length > 0) {
    console.warn(`WARN: Remaining ES2020+ syntax in chunks: ${suspiciousTokens.join(', ')}`);
  }
  return { scanned: files.length, lowered, remaining };
}

async function main() {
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

  // Inject ES5 polyfills + error/hydration watchdog BEFORE any Next.js script executes
  if (!html.includes('id="ferro-polyfills"')) {
    if (/<meta\s+charSet=[^>]*>/i.test(html)) {
      html = html.replace(/(<meta\s+charSet=[^>]*>)/i, `$1${POLYFILL_AND_DIAG_SCRIPT}`);
    } else if (/<head>/i.test(html)) {
      html = html.replace(/<head>/i, `<head>${POLYFILL_AND_DIAG_SCRIPT}`);
    } else {
      console.error('ERROR: Could not find <head> tag in out/index.html to inject polyfills.');
      process.exit(1);
    }
  }

  fs.writeFileSync(indexPath, html, 'utf8');

  const jsStats = await scanAndLowerModernJs();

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
    `OK: Flattened @layer + 100vh fallback + inlined ${stylesheetLinks.length} stylesheet(s) (${(
      totalCssBytes / 1024
    ).toFixed(1)} KB) + polyfills/diag injected + JS chunks checked (${jsStats.scanned} scanned, ${
      jsStats.lowered
    } lowered to ES2017, ${jsStats.remaining} remaining).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
