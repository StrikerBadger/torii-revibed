import type { ExecutionResult, OutputKind, ProgramSnapshot } from '../engine/types';
import { runMiniPython } from './miniPython';

declare global {
  interface Window {
    loadPyodide?: (opts: { indexURL: string }) => Promise<PyodideInterface>;
  }
}

interface PyodideInterface {
  runPythonAsync: (code: string) => Promise<unknown>;
  globals: {
    set: (key: string, val: unknown) => void;
    get: (key: string) => unknown;
  };
}

let pyodideInstance: PyodideInterface | null = null;
let pyodideState: 'idle' | 'loading' | 'ready' | 'unavailable' = 'idle';
const listeners = new Set<() => void>();

export function getPyodideStatus(): 'idle' | 'loading' | 'ready' | 'unavailable' {
  return pyodideState;
}

export function subscribePyodideStatus(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function notify() {
  listeners.forEach((cb) => cb());
}

/**
 * Optionally loads full CPython 3.12 via Pyodide WebAssembly from jsDelivr CDN.
 * Non-blocking: MiniPython executes immediately in <2ms while Pyodide loads or if offline.
 */
export async function loadPyodideEngine(): Promise<boolean> {
  if (pyodideInstance) return true;
  if (pyodideState === 'loading') return false;

  pyodideState = 'loading';
  notify();

  try {
    if (!window.loadPyodide) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js';
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Pyodide CDN unreachable'));
        document.head.appendChild(script);
      });
    }
    if (window.loadPyodide) {
      pyodideInstance = await window.loadPyodide({
        indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/',
      });
      pyodideState = 'ready';
      notify();
      return true;
    }
  } catch {
    pyodideState = 'unavailable';
    notify();
  }
  return false;
}

async function runPythonWithPyodide(code: string): Promise<ExecutionResult> {
  const start = performance.now();
  if (!pyodideInstance) {
    const mini = runMiniPython(code);
    return {
      stdout: mini.stdout,
      stderr: mini.stderr,
      error: mini.error,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      engine: 'mini-python',
      timestamp: Date.now(),
    };
  }

  try {
    pyodideInstance.globals.set('__torii_src__', code);
    const jsonResult = await pyodideInstance.runPythonAsync(`
import sys, io, traceback, json
_buf_out = io.StringIO()
_buf_err = io.StringIO()
_old_out, _old_err = sys.stdout, sys.stderr
sys.stdout, sys.stderr = _buf_out, _buf_err
_err_msg = None
try:
    exec(compile(__torii_src__, "<snapshot>", "exec"), {})
except Exception:
    _err_msg = traceback.format_exc()
finally:
    sys.stdout, sys.stderr = _old_out, _old_err
json.dumps({"stdout": _buf_out.getvalue(), "stderr": _buf_err.getvalue(), "error": _err_msg})
`);
    const parsed = JSON.parse(String(jsonResult)) as {
      stdout: string;
      stderr: string;
      error: string | null;
    };
    return {
      stdout: parsed.stdout,
      stderr: parsed.stderr,
      error: parsed.error || undefined,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      engine: 'pyodide',
      timestamp: Date.now(),
    };
  } catch (err) {
    return {
      stdout: '',
      stderr: String(err),
      error: String(err),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      engine: 'pyodide',
      timestamp: Date.now(),
    };
  }
}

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
 * Executes a ProgramSnapshot for an Output cell.
 */
export async function executeSnapshot(
  snapshot: ProgramSnapshot,
  kind: OutputKind,
  entryPath: string,
  preferPyodide = true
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

  if (preferPyodide && pyodideInstance) {
    return runPythonWithPyodide(file.text);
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
