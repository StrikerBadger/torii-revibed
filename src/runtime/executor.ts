import type { ExecutionResult, OutputKind, ProgramSnapshot } from '../engine/types';
import { runMiniPython } from './miniPython';

function runJavaScript(code: string): ExecutionResult {
  const start = performance.now();
  const logs: string[] = [];
  const errors: string[] = [];

  const formatArg = (v: unknown): string => {
    if (typeof v === 'string') return v;
    if (v === null) return 'null';
    if (v === undefined) return 'undefined';
    try {
      return JSON.stringify(v);
    } catch {
      return String(v);
    }
  };

  const sandboxConsole = {
    log: (...args: unknown[]) => logs.push(args.map(formatArg).join(' ')),
    info: (...args: unknown[]) => logs.push(args.map(formatArg).join(' ')),
    warn: (...args: unknown[]) => logs.push('[warn] ' + args.map(formatArg).join(' ')),
    error: (...args: unknown[]) => errors.push(args.map(formatArg).join(' ')),
  };

  try {
    const fn = new Function('console', `"use strict";\n${code}`);
    fn(sandboxConsole);
    return {
      stdout: logs.join('\n') + (logs.length ? '\n' : ''),
      stderr: errors.join('\n'),
      error: errors.length ? errors.join('\n') : undefined,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      engine: 'javascript',
      timestamp: Date.now(),
    };
  } catch (err) {
    const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return {
      stdout: logs.join('\n') + (logs.length ? '\n' : ''),
      stderr: msg,
      error: msg,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      engine: 'javascript',
      timestamp: Date.now(),
    };
  }
}

function buildHtmlPreview(snapshot: ProgramSnapshot): ExecutionResult {
  const start = performance.now();
  const htmlFile = Object.values(snapshot.files).find((f) => f.language === 'html');
  const cssFiles = Object.values(snapshot.files).filter((f) => f.language === 'css');
  const jsFiles = Object.values(snapshot.files).filter((f) => f.language === 'javascript');

  const combinedCss = cssFiles.map((f) => f.text).join('\n');
  const combinedJs = jsFiles.map((f) => f.text).join('\n');

  const errorBannerScript = `
<script>
window.onerror = function(msg, src, line) {
  var el = document.getElementById('__torii_err');
  if (!el) {
    el = document.createElement('div');
    el.id = '__torii_err';
    el.style.cssText = 'position:fixed;bottom:8px;left:8px;right:8px;background:#fef2f2;color:#991b1b;border:1px solid #fecaca;padding:8px 10px;border-radius:6px;font:12px/1.4 monospace;z-index:9999;';
    document.body.appendChild(el);
  }
  el.textContent = 'Runtime Error: ' + msg;
};
</script>`;

  let docHtml = htmlFile?.text || '<div id="app"></div>';
  if (!/<html[\s>]/i.test(docHtml)) {
    docHtml = `<!doctype html><html><head><meta charset="utf-8" /><style>body{margin:0;font-family:system-ui,sans-serif;}${combinedCss}</style></head><body>${docHtml}${errorBannerScript}<script>try{${combinedJs}}catch(e){window.onerror(e.message);}</script></body></html>`;
  } else {
    if (combinedCss) {
      docHtml = docHtml.replace('</head>', `<style>${combinedCss}</style></head>`);
    }
    docHtml = docHtml.replace(
      '</body>',
      `${errorBannerScript}<script>try{${combinedJs}}catch(e){window.onerror(e.message);}</script></body>`
    );
  }

  return {
    stdout: '',
    stderr: '',
    html: docHtml,
    durationMs: Math.max(1, Math.round(performance.now() - start)),
    engine: 'html-sandbox',
    timestamp: Date.now(),
  };
}

/**
 * Executes a ProgramSnapshot for an Output cell using our instant in-browser Python, JS, and HTML sandboxes.
 */
export async function executeSnapshot(
  snapshot: ProgramSnapshot,
  kind: OutputKind,
  entryPath: string
): Promise<ExecutionResult> {
  if (kind === 'html') {
    return buildHtmlPreview(snapshot);
  }

  const file = snapshot.files[entryPath] || Object.values(snapshot.files)[0];
  if (!file || !file.text.trim()) {
    return {
      stdout: '',
      stderr: '',
      durationMs: 0,
      engine: 'mini-python',
      timestamp: Date.now(),
    };
  }

  if (file.language === 'javascript') {
    return runJavaScript(file.text);
  }

  const start = performance.now();
  const mini = runMiniPython(file.text);
  return {
    stdout: mini.stdout,
    stderr: mini.stderr,
    error: mini.error,
    durationMs: Math.max(1, Math.round(performance.now() - start)),
    engine: 'mini-python',
    timestamp: Date.now(),
  };
}
