/**
 * Instant, zero-latency pure-TypeScript Python 3 subset interpreter for Torii Revibed.
 * Runs synchronously in <2ms even offline or while Pyodide WASM loads in the background.
 * Supports classes, methods, functions with default/keyword args, f-strings, control flow,
 * lists/dicts/tuples, common builtins, math module, and accurate IndentationError/SyntaxError/NameError.
 */

export interface MiniPythonResult {
  stdout: string;
  stderr: string;
  error?: string;
}

class PyRuntimeError extends Error {
  pyType: string;
  line?: number;
  constructor(pyType: string, message: string, line?: number) {
    super(message);
    this.pyType = pyType;
    this.line = line;
  }
  format(): string {
    const loc = this.line ? `  File "<snapshot>", line ${this.line}\n` : '';
    return `${loc}${this.pyType}: ${this.message}`;
  }
}

class ReturnSignal {
  value: unknown;
  constructor(value: unknown) {
    this.value = value;
  }
}
class BreakSignal {}
class ContinueSignal {}

interface PyClass {
  __kind: 'class';
  name: string;
  methods: Record<string, PyFunction>;
  attrs: Record<string, unknown>;
}

interface PyInstance {
  __kind: 'instance';
  cls: PyClass;
  attrs: Record<string, unknown>;
}

interface PyParam {
  name: string;
  defaultExpr?: string;
}

interface PyFunction {
  __kind: 'function';
  name: string;
  params: PyParam[];
  body: Stmt[];
  closure: Scope;
  boundSelf?: PyInstance;
}

interface PyBuiltin {
  __kind: 'builtin';
  name: string;
  fn: (args: unknown[], kwargs: Record<string, unknown>, line: number) => unknown;
}

interface PyModule {
  __kind: 'module';
  name: string;
  attrs: Record<string, unknown>;
}

class Scope {
  vars: Record<string, unknown> = {};
  parent: Scope | null;
  constructor(parent: Scope | null = null) {
    this.parent = parent;
  }
  get(name: string): { found: boolean; value: unknown } {
    if (Object.prototype.hasOwnProperty.call(this.vars, name)) {
      return { found: true, value: this.vars[name] };
    }
    if (this.parent) return this.parent.get(name);
    return { found: false, value: undefined };
  }
  set(name: string, value: unknown) {
    this.vars[name] = value;
  }
}

type Stmt =
  | { type: 'expr'; expr: string; line: number }
  | { type: 'assign'; target: string; op: string; expr: string; line: number }
  | { type: 'return'; expr: string | null; line: number }
  | { type: 'pass'; line: number }
  | { type: 'break'; line: number }
  | { type: 'continue'; line: number }
  | { type: 'import'; module: string; alias: string; names?: Array<{ name: string; alias: string }>; line: number }
  | { type: 'if'; branches: Array<{ cond: string | null; body: Stmt[]; line: number }>; line: number }
  | { type: 'for'; target: string; iterExpr: string; body: Stmt[]; line: number }
  | { type: 'while'; cond: string; body: Stmt[]; line: number }
  | { type: 'def'; name: string; params: PyParam[]; body: Stmt[]; line: number }
  | { type: 'class'; name: string; body: Stmt[]; line: number };

interface LogicalLine {
  indent: number;
  text: string;
  line: number;
}

function stripComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === '#' && !inSingle && !inDouble) {
      return line.slice(0, i);
    }
  }
  return line;
}

function countBracketBalance(s: string): number {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (!inSingle && !inDouble) {
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') depth--;
    }
  }
  return depth;
}

function tokenizeLines(source: string): LogicalLine[] {
  const rawLines = source.replace(/\r\n/g, '\n').split('\n');
  const result: LogicalLine[] = [];
  let i = 0;

  while (i < rawLines.length) {
    const raw = rawLines[i];
    const lineNum = i + 1;
    const stripped = stripComment(raw);
    if (stripped.trim() === '') {
      i++;
      continue;
    }

    // Measure leading indentation (tabs = 4 spaces)
    let indent = 0;
    for (const ch of raw) {
      if (ch === ' ') indent += 1;
      else if (ch === '\t') indent += 4;
      else break;
    }

    let combined = stripped.trim();
    let balance = countBracketBalance(combined);
    while (balance > 0 && i + 1 < rawLines.length) {
      i++;
      const nextStripped = stripComment(rawLines[i]).trim();
      combined += ' ' + nextStripped;
      balance = countBracketBalance(combined);
    }

    result.push({ indent, text: combined, line: lineNum });
    i++;
  }
  return result;
}

function splitTopLevel(str: string, sep: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let escaped = false;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      current += ch;
      escaped = true;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      current += ch;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
    } else if (!inSingle && !inDouble) {
      if (ch === '(' || ch === '[' || ch === '{') {
        depth++;
        current += ch;
      } else if (ch === ')' || ch === ']' || ch === '}') {
        depth--;
        current += ch;
      } else if (depth === 0 && str.slice(i, i + sep.length) === sep) {
        parts.push(current);
        current = '';
        i += sep.length - 1;
      } else {
        current += ch;
      }
    } else {
      current += ch;
    }
  }
  if (current !== '' || parts.length > 0) parts.push(current);
  return parts;
}

function parseParams(paramStr: string): PyParam[] {
  const trimmed = paramStr.trim();
  if (!trimmed) return [];
  return splitTopLevel(trimmed, ',')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const eqIdx = findTopLevelOp(p, '=');
      if (eqIdx !== -1) {
        return {
          name: p.slice(0, eqIdx).trim().replace(/:.*$/, '').trim(),
          defaultExpr: p.slice(eqIdx + 1).trim(),
        };
      }
      return { name: p.replace(/:.*$/, '').trim() };
    });
}

function findTopLevelOp(expr: string, op: string): number {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (!inSingle && !inDouble) {
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') depth--;
      else if (depth === 0 && expr.slice(i, i + op.length) === op) {
        // Avoid matching ==, !=, <=, >= when looking for =
        if (op === '=') {
          const prev = expr[i - 1];
          const next = expr[i + 1];
          if (next === '=' || prev === '!' || prev === '<' || prev === '>' || prev === '=' || prev === '+' || prev === '-' || prev === '*' || prev === '/') {
            continue;
          }
        }
        return i;
      }
    }
  }
  return -1;
}

function parseBlock(lines: LogicalLine[], startIdx: number, expectedIndent: number): { stmts: Stmt[]; nextIdx: number } {
  const stmts: Stmt[] = [];
  let idx = startIdx;

  while (idx < lines.length) {
    const cur = lines[idx];
    if (cur.indent < expectedIndent) {
      break;
    }
    if (cur.indent > expectedIndent) {
      throw new PyRuntimeError('IndentationError', 'unexpected indent', cur.line);
    }

    const txt = cur.text;

    if (txt === 'pass') {
      stmts.push({ type: 'pass', line: cur.line });
      idx++;
      continue;
    }
    if (txt === 'break') {
      stmts.push({ type: 'break', line: cur.line });
      idx++;
      continue;
    }
    if (txt === 'continue') {
      stmts.push({ type: 'continue', line: cur.line });
      idx++;
      continue;
    }
    if (txt === 'return' || txt.startsWith('return ')) {
      stmts.push({
        type: 'return',
        expr: txt === 'return' ? null : txt.slice(7).trim(),
        line: cur.line,
      });
      idx++;
      continue;
    }
    if (txt.startsWith('import ')) {
      const m = txt.match(/^import\s+([A-Za-z_]\w*)(?:\s+as\s+([A-Za-z_]\w*))?$/);
      if (m) {
        stmts.push({ type: 'import', module: m[1], alias: m[2] || m[1], line: cur.line });
        idx++;
        continue;
      }
    }
    if (txt.startsWith('from ')) {
      const m = txt.match(/^from\s+([A-Za-z_]\w*)\s+import\s+(.+)$/);
      if (m) {
        const names = m[2].split(',').map((part) => {
          const asMatch = part.trim().match(/^([A-Za-z_]\w*)(?:\s+as\s+([A-Za-z_]\w*))?$/);
          return { name: asMatch ? asMatch[1] : part.trim(), alias: asMatch?.[2] || (asMatch ? asMatch[1] : part.trim()) };
        });
        stmts.push({ type: 'import', module: m[1], alias: m[1], names, line: cur.line });
        idx++;
        continue;
      }
    }

    // Class definition
    if (txt.startsWith('class ') && txt.endsWith(':')) {
      const m = txt.match(/^class\s+([A-Za-z_]\w*)(?:\s*\([^)]*\))?\s*:$/);
      if (!m) throw new PyRuntimeError('SyntaxError', `invalid class syntax: ${txt}`, cur.line);
      idx++;
      if (idx >= lines.length || lines[idx].indent <= expectedIndent) {
        throw new PyRuntimeError('IndentationError', 'expected an indented block after class definition', cur.line);
      }
      const childIndent = lines[idx].indent;
      const bodyRes = parseBlock(lines, idx, childIndent);
      stmts.push({ type: 'class', name: m[1], body: bodyRes.stmts, line: cur.line });
      idx = bodyRes.nextIdx;
      continue;
    }

    // Function definition
    if (txt.startsWith('def ') && txt.endsWith(':')) {
      const m = txt.match(/^def\s+([A-Za-z_]\w*)\s*\((.*)\)\s*(?:->\s*[^:]+)?\s*:$/);
      if (!m) throw new PyRuntimeError('SyntaxError', `invalid function syntax: ${txt}`, cur.line);
      const params = parseParams(m[2]);
      idx++;
      if (idx >= lines.length || lines[idx].indent <= expectedIndent) {
        throw new PyRuntimeError('IndentationError', 'expected an indented block after function definition', cur.line);
      }
      const childIndent = lines[idx].indent;
      const bodyRes = parseBlock(lines, idx, childIndent);
      stmts.push({ type: 'def', name: m[1], params, body: bodyRes.stmts, line: cur.line });
      idx = bodyRes.nextIdx;
      continue;
    }

    // If / Elif / Else
    if (txt.startsWith('if ') && txt.endsWith(':')) {
      const branches: Array<{ cond: string | null; body: Stmt[]; line: number }> = [];
      const firstCond = txt.slice(3, -1).trim();
      const firstLine = cur.line;
      idx++;
      if (idx >= lines.length || lines[idx].indent <= expectedIndent) {
        throw new PyRuntimeError('IndentationError', 'expected an indented block after if statement', firstLine);
      }
      const firstBody = parseBlock(lines, idx, lines[idx].indent);
      branches.push({ cond: firstCond, body: firstBody.stmts, line: firstLine });
      idx = firstBody.nextIdx;

      while (idx < lines.length && lines[idx].indent === expectedIndent) {
        const nextTxt = lines[idx].text;
        if (nextTxt.startsWith('elif ') && nextTxt.endsWith(':')) {
          const bLine = lines[idx].line;
          const bCond = nextTxt.slice(5, -1).trim();
          idx++;
          if (idx >= lines.length || lines[idx].indent <= expectedIndent) {
            throw new PyRuntimeError('IndentationError', 'expected an indented block after elif', bLine);
          }
          const bBody = parseBlock(lines, idx, lines[idx].indent);
          branches.push({ cond: bCond, body: bBody.stmts, line: bLine });
          idx = bBody.nextIdx;
        } else if (nextTxt === 'else:') {
          const bLine = lines[idx].line;
          idx++;
          if (idx >= lines.length || lines[idx].indent <= expectedIndent) {
            throw new PyRuntimeError('IndentationError', 'expected an indented block after else', bLine);
          }
          const bBody = parseBlock(lines, idx, lines[idx].indent);
          branches.push({ cond: null, body: bBody.stmts, line: bLine });
          idx = bBody.nextIdx;
          break;
        } else {
          break;
        }
      }
      stmts.push({ type: 'if', branches, line: firstLine });
      continue;
    }

    // For loop
    if (txt.startsWith('for ') && txt.endsWith(':')) {
      const m = txt.match(/^for\s+(.+?)\s+in\s+(.+):$/);
      if (!m) throw new PyRuntimeError('SyntaxError', `invalid for loop: ${txt}`, cur.line);
      idx++;
      if (idx >= lines.length || lines[idx].indent <= expectedIndent) {
        throw new PyRuntimeError('IndentationError', 'expected an indented block after for statement', cur.line);
      }
      const bodyRes = parseBlock(lines, idx, lines[idx].indent);
      stmts.push({ type: 'for', target: m[1].trim(), iterExpr: m[2].trim(), body: bodyRes.stmts, line: cur.line });
      idx = bodyRes.nextIdx;
      continue;
    }

    // While loop
    if (txt.startsWith('while ') && txt.endsWith(':')) {
      const cond = txt.slice(6, -1).trim();
      idx++;
      if (idx >= lines.length || lines[idx].indent <= expectedIndent) {
        throw new PyRuntimeError('IndentationError', 'expected an indented block after while statement', cur.line);
      }
      const bodyRes = parseBlock(lines, idx, lines[idx].indent);
      stmts.push({ type: 'while', cond, body: bodyRes.stmts, line: cur.line });
      idx = bodyRes.nextIdx;
      continue;
    }

    // Augmented assignment
    let matchedAug = false;
    for (const op of ['+=', '-=', '*=', '/=', '//=']) {
      const opIdx = findTopLevelOp(txt, op);
      if (opIdx !== -1) {
        stmts.push({
          type: 'assign',
          target: txt.slice(0, opIdx).trim(),
          op,
          expr: txt.slice(opIdx + op.length).trim(),
          line: cur.line,
        });
        idx++;
        matchedAug = true;
        break;
      }
    }
    if (matchedAug) continue;

    // Simple assignment
    const eqIdx = findTopLevelOp(txt, '=');
    if (eqIdx !== -1) {
      stmts.push({
        type: 'assign',
        target: txt.slice(0, eqIdx).trim(),
        op: '=',
        expr: txt.slice(eqIdx + 1).trim(),
        line: cur.line,
      });
      idx++;
      continue;
    }

    // Expression statement
    stmts.push({ type: 'expr', expr: txt, line: cur.line });
    idx++;
  }

  return { stmts, nextIdx: idx };
}

function pyTruth(val: unknown): boolean {
  if (val === null || val === undefined || val === false || val === 0 || val === '') return false;
  if (Array.isArray(val)) return val.length > 0;
  if (typeof val === 'object' && !('__kind' in (val as Record<string, unknown>))) {
    return Object.keys(val as Record<string, unknown>).length > 0;
  }
  return true;
}

function pyStr(val: unknown): string {
  if (val === null || val === undefined) return 'None';
  if (val === true) return 'True';
  if (val === false) return 'False';
  if (typeof val === 'string') return val;
  if (typeof val === 'number') {
    return Object.is(val, -0) ? '0' : String(val);
  }
  if (Array.isArray(val)) {
    return '[' + val.map((v) => pyRepr(v)).join(', ') + ']';
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (obj.__kind === 'instance') {
      const inst = val as PyInstance;
      return `<${inst.cls.name} object>`;
    }
    if (obj.__kind === 'class') return `<class '${(val as PyClass).name}'>`;
    if (obj.__kind === 'function') return `<function ${(val as PyFunction).name}>`;
    const entries = Object.entries(obj).map(([k, v]) => `${pyRepr(k)}: ${pyRepr(v)}`);
    return '{' + entries.join(', ') + '}';
  }
  return String(val);
}

function pyRepr(val: unknown): string {
  if (typeof val === 'string') return `'${val.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  return pyStr(val);
}

function isKeywordAt(str: string, idx: number, kw: string): boolean {
  if (str.slice(idx, idx + kw.length) !== kw) return false;
  const before = idx > 0 ? str[idx - 1] : ' ';
  const after = idx + kw.length < str.length ? str[idx + kw.length] : ' ';
  return !/[A-Za-z0-9_]/.test(before) && !/[A-Za-z0-9_]/.test(after);
}

class Interpreter {
  output: string[] = [];
  steps = 0;
  readonly maxSteps = 40000;

  tick(line: number) {
    this.steps += 1;
    if (this.steps > this.maxSteps) {
      throw new PyRuntimeError('RuntimeError', 'Execution step limit exceeded (possible infinite loop)', line);
    }
  }

  createGlobalScope(): Scope {
    const g = new Scope(null);
    const addBuiltin = (
      name: string,
      fn: (args: unknown[], kwargs: Record<string, unknown>, line: number) => unknown
    ) => {
      g.set(name, { __kind: 'builtin', name, fn } as PyBuiltin);
    };

    addBuiltin('print', (args, kwargs) => {
      const sep = kwargs.sep !== undefined ? pyStr(kwargs.sep) : ' ';
      const end = kwargs.end !== undefined ? pyStr(kwargs.end) : '\n';
      this.output.push(args.map((a) => pyStr(a)).join(sep) + end);
      return null;
    });
    addBuiltin('len', (args, _kw, line) => {
      const x = args[0];
      if (typeof x === 'string' || Array.isArray(x)) return x.length;
      if (x && typeof x === 'object') return Object.keys(x as Record<string, unknown>).length;
      throw new PyRuntimeError('TypeError', `object of type '${typeof x}' has no len()`, line);
    });
    addBuiltin('str', (args) => (args.length ? pyStr(args[0]) : ''));
    addBuiltin('int', (args, _kw, line) => {
      const n = Number(args[0]);
      if (Number.isNaN(n)) throw new PyRuntimeError('ValueError', `invalid literal for int(): ${pyRepr(args[0])}`, line);
      return Math.trunc(n);
    });
    addBuiltin('float', (args, _kw, line) => {
      const n = Number(args[0]);
      if (Number.isNaN(n)) throw new PyRuntimeError('ValueError', `could not convert to float: ${pyRepr(args[0])}`, line);
      return n;
    });
    addBuiltin('bool', (args) => pyTruth(args[0]));
    addBuiltin('abs', (args) => Math.abs(Number(args[0])));
    addBuiltin('round', (args) => {
      const n = Number(args[0]);
      const digits = args.length > 1 ? Number(args[1]) : 0;
      const factor = Math.pow(10, digits);
      return Math.round(n * factor) / factor;
    });
    addBuiltin('min', (args) => {
      const arr = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
      return Math.min(...arr.map(Number));
    });
    addBuiltin('max', (args) => {
      const arr = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
      return Math.max(...arr.map(Number));
    });
    addBuiltin('sum', (args) => {
      const arr = Array.isArray(args[0]) ? args[0] : [];
      const start = args.length > 1 ? Number(args[1]) : 0;
      return arr.reduce((acc: number, v: unknown) => acc + Number(v), start);
    });
    addBuiltin('range', (args) => {
      let start = 0;
      let stop = 0;
      let step = 1;
      if (args.length === 1) stop = Number(args[0]);
      else if (args.length === 2) {
        start = Number(args[0]);
        stop = Number(args[1]);
      } else if (args.length >= 3) {
        start = Number(args[0]);
        stop = Number(args[1]);
        step = Number(args[2]);
      }
      const res: number[] = [];
      if (step > 0) {
        for (let i = start; i < stop; i += step) res.push(i);
      } else if (step < 0) {
        for (let i = start; i > stop; i += step) res.push(i);
      }
      return res;
    });
    addBuiltin('enumerate', (args) => {
      const arr = Array.isArray(args[0]) ? args[0] : [];
      const start = args.length > 1 ? Number(args[1]) : 0;
      return arr.map((v, i) => [start + i, v]);
    });
    addBuiltin('sorted', (args) => {
      const arr = Array.isArray(args[0]) ? [...args[0]] : [];
      return arr.sort((a, b) => (Number(a) < Number(b) ? -1 : Number(a) > Number(b) ? 1 : 0));
    });
    addBuiltin('list', (args) => {
      if (!args.length) return [];
      if (Array.isArray(args[0])) return [...args[0]];
      if (typeof args[0] === 'string') return args[0].split('');
      return [];
    });
    addBuiltin('type', (args) => {
      const v = args[0];
      if (v === null) return "<class 'NoneType'>";
      if (typeof v === 'boolean') return "<class 'bool'>";
      if (typeof v === 'number') return Number.isInteger(v) ? "<class 'int'>" : "<class 'float'>";
      if (typeof v === 'string') return "<class 'str'>";
      if (Array.isArray(v)) return "<class 'list'>";
      if (v && typeof v === 'object' && (v as PyInstance).__kind === 'instance') {
        return `<class '${(v as PyInstance).cls.name}'>`;
      }
      return "<class 'dict'>";
    });

    return g;
  }

  getModule(name: string, line: number): PyModule {
    if (name === 'math') {
      const wrap = (n: string, fn: (...a: number[]) => number): PyBuiltin => ({
        __kind: 'builtin',
        name: n,
        fn: (args) => fn(...args.map(Number)),
      });
      return {
        __kind: 'module',
        name: 'math',
        attrs: {
          pi: Math.PI,
          e: Math.E,
          sqrt: wrap('sqrt', Math.sqrt),
          floor: wrap('floor', Math.floor),
          ceil: wrap('ceil', Math.ceil),
          sin: wrap('sin', Math.sin),
          cos: wrap('cos', Math.cos),
          pow: wrap('pow', Math.pow),
          fabs: wrap('fabs', Math.abs),
        },
      };
    }
    throw new PyRuntimeError('ModuleNotFoundError', `No module named '${name}'`, line);
  }

  execStmts(stmts: Stmt[], scope: Scope): unknown {
    for (const stmt of stmts) {
      this.tick(stmt.line);
      const res = this.execStmt(stmt, scope);
      if (res instanceof ReturnSignal || res instanceof BreakSignal || res instanceof ContinueSignal) {
        return res;
      }
    }
    return undefined;
  }

  execStmt(stmt: Stmt, scope: Scope): unknown {
    switch (stmt.type) {
      case 'pass':
        return undefined;
      case 'break':
        return new BreakSignal();
      case 'continue':
        return new ContinueSignal();
      case 'return':
        return new ReturnSignal(stmt.expr ? this.evalExpr(stmt.expr, scope, stmt.line) : null);
      case 'import': {
        const mod = this.getModule(stmt.module, stmt.line);
        if (stmt.names) {
          for (const item of stmt.names) {
            if (!(item.name in mod.attrs)) {
              throw new PyRuntimeError('ImportError', `cannot import name '${item.name}' from '${stmt.module}'`, stmt.line);
            }
            scope.set(item.alias, mod.attrs[item.name]);
          }
        } else {
          scope.set(stmt.alias, mod);
        }
        return undefined;
      }
      case 'expr':
        this.evalExpr(stmt.expr, scope, stmt.line);
        return undefined;
      case 'assign': {
        const rhs = this.evalExpr(stmt.expr, scope, stmt.line);
        this.assignTarget(stmt.target, stmt.op, rhs, scope, stmt.line);
        return undefined;
      }
      case 'def': {
        const fn: PyFunction = {
          __kind: 'function',
          name: stmt.name,
          params: stmt.params,
          body: stmt.body,
          closure: scope,
        };
        scope.set(stmt.name, fn);
        return undefined;
      }
      case 'class': {
        const classScope = new Scope(scope);
        this.execStmts(stmt.body, classScope);
        const methods: Record<string, PyFunction> = {};
        const attrs: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(classScope.vars)) {
          if (v && typeof v === 'object' && (v as PyFunction).__kind === 'function') {
            methods[k] = v as PyFunction;
          } else {
            attrs[k] = v;
          }
        }
        const cls: PyClass = { __kind: 'class', name: stmt.name, methods, attrs };
        scope.set(stmt.name, cls);
        return undefined;
      }
      case 'if': {
        for (const br of stmt.branches) {
          if (br.cond === null || pyTruth(this.evalExpr(br.cond, scope, br.line))) {
            return this.execStmts(br.body, scope);
          }
        }
        return undefined;
      }
      case 'for': {
        const iterable = this.evalExpr(stmt.iterExpr, scope, stmt.line);
        const items: unknown[] = Array.isArray(iterable)
          ? iterable
          : typeof iterable === 'string'
            ? iterable.split('')
            : iterable && typeof iterable === 'object'
              ? Object.keys(iterable as Record<string, unknown>)
              : [];
        for (const item of items) {
          this.tick(stmt.line);
          this.assignTarget(stmt.target, '=', item, scope, stmt.line);
          const res = this.execStmts(stmt.body, scope);
          if (res instanceof ReturnSignal) return res;
          if (res instanceof BreakSignal) break;
        }
        return undefined;
      }
      case 'while': {
        while (pyTruth(this.evalExpr(stmt.cond, scope, stmt.line))) {
          this.tick(stmt.line);
          const res = this.execStmts(stmt.body, scope);
          if (res instanceof ReturnSignal) return res;
          if (res instanceof BreakSignal) break;
        }
        return undefined;
      }
    }
  }

  applyAugOp(op: string, cur: unknown, rhs: unknown, line: number): unknown {
    if (op === '+=') {
      if (typeof cur === 'string' || typeof rhs === 'string') return String(cur) + String(rhs);
      if (Array.isArray(cur) && Array.isArray(rhs)) return [...cur, ...rhs];
      return Number(cur) + Number(rhs);
    }
    if (op === '-=') return Number(cur) - Number(rhs);
    if (op === '*=') return Number(cur) * Number(rhs);
    if (op === '/=') {
      if (Number(rhs) === 0) throw new PyRuntimeError('ZeroDivisionError', 'division by zero', line);
      return Number(cur) / Number(rhs);
    }
    if (op === '//=') {
      if (Number(rhs) === 0) throw new PyRuntimeError('ZeroDivisionError', 'integer division or modulo by zero', line);
      return Math.floor(Number(cur) / Number(rhs));
    }
    return rhs;
  }

  assignTarget(target: string, op: string, rhs: unknown, scope: Scope, line: number) {
    // Tuple unpacking: a, b = ...
    const tupleParts = splitTopLevel(target, ',');
    if (tupleParts.length > 1 && op === '=') {
      const arr = Array.isArray(rhs) ? rhs : [];
      tupleParts.forEach((p, idx) => {
        this.assignTarget(p.trim(), '=', arr[idx], scope, line);
      });
      return;
    }

    // Attribute assignment: obj.attr = ...
    const dotMatch = target.match(/^(.+)\.([A-Za-z_]\w*)$/);
    if (dotMatch) {
      const obj = this.evalExpr(dotMatch[1].trim(), scope, line) as PyInstance | PyClass;
      const attr = dotMatch[2];
      if (!obj || typeof obj !== 'object' || !('attrs' in obj)) {
        throw new PyRuntimeError('AttributeError', `cannot set attribute '${attr}'`, line);
      }
      const nextVal = op === '=' ? rhs : this.applyAugOp(op, obj.attrs[attr], rhs, line);
      obj.attrs[attr] = nextVal;
      return;
    }

    // Subscript assignment: arr[idx] = ...
    const subMatch = target.match(/^(.+)\[(.+)\]$/);
    if (subMatch) {
      const container = this.evalExpr(subMatch[1].trim(), scope, line) as Record<string, unknown> | unknown[];
      const key = this.evalExpr(subMatch[2].trim(), scope, line);
      if (Array.isArray(container)) {
        const idx = Number(key) < 0 ? container.length + Number(key) : Number(key);
        container[idx] = op === '=' ? rhs : this.applyAugOp(op, container[idx], rhs, line);
      } else if (container && typeof container === 'object') {
        const k = String(key);
        container[k] = op === '=' ? rhs : this.applyAugOp(op, container[k], rhs, line);
      }
      return;
    }

    const name = target.trim();
    if (op === '=') {
      scope.set(name, rhs);
    } else {
      const found = scope.get(name);
      if (!found.found) {
        throw new PyRuntimeError('NameError', `name '${name}' is not defined`, line);
      }
      scope.set(name, this.applyAugOp(op, found.value, rhs, line));
    }
  }

  evalExpr(raw: string, scope: Scope, line: number): unknown {
    const expr = raw.trim();
    if (expr === '') return null;

    // Strip redundant outer parentheses
    if (expr.startsWith('(') && expr.endsWith(')') && this.wrapsEntireExpr(expr, '(', ')')) {
      const inner = expr.slice(1, -1).trim();
      const tupleParts = splitTopLevel(inner, ',');
      if (tupleParts.length > 1) {
        return tupleParts.filter((p) => p.trim() !== '').map((p) => this.evalExpr(p, scope, line));
      }
      return this.evalExpr(inner, scope, line);
    }

    // Ternary: a if cond else b
    const tern = this.findTopLevelTernary(expr);
    if (tern) {
      return pyTruth(this.evalExpr(tern.cond, scope, line))
        ? this.evalExpr(tern.ifTrue, scope, line)
        : this.evalExpr(tern.ifFalse, scope, line);
    }

    // Boolean OR
    const orParts = this.splitTopLevelKeyword(expr, 'or');
    if (orParts.length > 1) {
      let last: unknown = false;
      for (const p of orParts) {
        last = this.evalExpr(p, scope, line);
        if (pyTruth(last)) return last;
      }
      return last;
    }

    // Boolean AND
    const andParts = this.splitTopLevelKeyword(expr, 'and');
    if (andParts.length > 1) {
      let last: unknown = true;
      for (const p of andParts) {
        last = this.evalExpr(p, scope, line);
        if (!pyTruth(last)) return last;
      }
      return last;
    }

    // Boolean NOT
    if (isKeywordAt(expr, 0, 'not')) {
      return !pyTruth(this.evalExpr(expr.slice(3), scope, line));
    }

    // Comparisons
    for (const op of ['==', '!=', '<=', '>=', '<', '>', ' not in ', ' in ', ' is not ', ' is ']) {
      const idx = this.findTopLevelBinaryOp(expr, op, true);
      if (idx !== -1) {
        const left = this.evalExpr(expr.slice(0, idx), scope, line);
        const right = this.evalExpr(expr.slice(idx + op.length), scope, line);
        switch (op.trim()) {
          case '==': return left === right;
          case '!=': return left !== right;
          case '<=': return Number(left) <= Number(right);
          case '>=': return Number(left) >= Number(right);
          case '<': return Number(left) < Number(right);
          case '>': return Number(left) > Number(right);
          case 'is': return left === right;
          case 'is not': return left !== right;
          case 'in': return this.evalIn(left, right);
          case 'not in': return !this.evalIn(left, right);
        }
      }
    }

    // Addition / Subtraction (scan right-to-left for left-associativity)
    const addIdx = this.findLastTopLevelAddSub(expr);
    if (addIdx !== -1) {
      const op = expr[addIdx];
      const left = this.evalExpr(expr.slice(0, addIdx), scope, line);
      const right = this.evalExpr(expr.slice(addIdx + 1), scope, line);
      if (op === '+') {
        if (typeof left === 'string' && typeof right === 'string') return left + right;
        if (Array.isArray(left) && Array.isArray(right)) return [...left, ...right];
        if (typeof left === 'string' || typeof right === 'string') {
          throw new PyRuntimeError('TypeError', `can only concatenate str (not "${typeof right}") to str`, line);
        }
        return Number(left) + Number(right);
      }
      return Number(left) - Number(right);
    }

    // Multiplication / Division / Floor Div / Modulo
    const mulOp = this.findLastTopLevelMulDiv(expr);
    if (mulOp) {
      const left = this.evalExpr(expr.slice(0, mulOp.idx), scope, line);
      const right = this.evalExpr(expr.slice(mulOp.idx + mulOp.op.length), scope, line);
      if (mulOp.op === '*') {
        if (typeof left === 'string' && typeof right === 'number') return left.repeat(Math.max(0, Math.floor(right)));
        if (typeof right === 'string' && typeof left === 'number') return right.repeat(Math.max(0, Math.floor(left)));
        return Number(left) * Number(right);
      }
      if (mulOp.op === '/') {
        if (Number(right) === 0) throw new PyRuntimeError('ZeroDivisionError', 'division by zero', line);
        return Number(left) / Number(right);
      }
      if (mulOp.op === '//') {
        if (Number(right) === 0) throw new PyRuntimeError('ZeroDivisionError', 'integer division or modulo by zero', line);
        return Math.floor(Number(left) / Number(right));
      }
      if (mulOp.op === '%') {
        if (typeof left === 'string') {
          const vals = Array.isArray(right) ? right : [right];
          let vi = 0;
          return left.replace(/%[sdf]/g, () => pyStr(vals[vi++]));
        }
        return Number(left) % Number(right);
      }
    }

    // Unary +/-
    if (expr.startsWith('-')) return -Number(this.evalExpr(expr.slice(1), scope, line));
    if (expr.startsWith('+')) return +Number(this.evalExpr(expr.slice(1), scope, line));

    // Exponentiation **
    const powIdx = this.findTopLevelBinaryOp(expr, '**', false);
    if (powIdx !== -1) {
      return Math.pow(
        Number(this.evalExpr(expr.slice(0, powIdx), scope, line)),
        Number(this.evalExpr(expr.slice(powIdx + 2), scope, line))
      );
    }

    // Literals
    if (expr === 'True') return true;
    if (expr === 'False') return false;
    if (expr === 'None') return null;
    if (/^\d+(\.\d+)?$/.test(expr)) return Number(expr);

    // f-string
    if ((expr.startsWith('f"') && expr.endsWith('"') && this.isSingleStringLiteral(expr.slice(1))) ||
        (expr.startsWith("f'") && expr.endsWith("'") && this.isSingleStringLiteral(expr.slice(1)))) {
      return this.evalFString(expr.slice(2, -1), scope, line);
    }

    // Normal string literal
    if ((expr.startsWith('"') && expr.endsWith('"') && this.isSingleStringLiteral(expr)) ||
        (expr.startsWith("'") && expr.endsWith("'") && this.isSingleStringLiteral(expr))) {
      return this.unescapeString(expr.slice(1, -1));
    }

    // List literal / simple list comprehension
    if (expr.startsWith('[') && expr.endsWith(']') && this.wrapsEntireExpr(expr, '[', ']')) {
      const inner = expr.slice(1, -1).trim();
      if (inner === '') return [];
      const compMatch = inner.match(/^(.+?)\s+for\s+([A-Za-z_]\w*)\s+in\s+(.+?)(?:\s+if\s+(.+))?$/);
      if (compMatch) {
        const iter = this.evalExpr(compMatch[3], scope, line);
        const arr = Array.isArray(iter) ? iter : [];
        const out: unknown[] = [];
        const child = new Scope(scope);
        for (const item of arr) {
          child.set(compMatch[2], item);
          if (!compMatch[4] || pyTruth(this.evalExpr(compMatch[4], child, line))) {
            out.push(this.evalExpr(compMatch[1], child, line));
          }
        }
        return out;
      }
      return splitTopLevel(inner, ',')
        .filter((p) => p.trim() !== '')
        .map((p) => this.evalExpr(p, scope, line));
    }

    // Dict literal
    if (expr.startsWith('{') && expr.endsWith('}') && this.wrapsEntireExpr(expr, '{', '}')) {
      const inner = expr.slice(1, -1).trim();
      if (inner === '') return {};
      const obj: Record<string, unknown> = {};
      for (const pair of splitTopLevel(inner, ',')) {
        if (!pair.trim()) continue;
        const colonIdx = findTopLevelOp(pair, ':');
        if (colonIdx !== -1) {
          const k = pyStr(this.evalExpr(pair.slice(0, colonIdx), scope, line));
          const v = this.evalExpr(pair.slice(colonIdx + 1), scope, line);
          obj[k] = v;
        }
      }
      return obj;
    }

    // Postfix operations: calls `f(...)`, subscripts `a[...]`, attribute access `a.b`
    const postfix = this.splitLastPostfix(expr);
    if (postfix) {
      if (postfix.kind === 'call') {
        const callee = this.evalExpr(postfix.base, scope, line);
        const { args, kwargs } = this.evalCallArgs(postfix.inner, scope, line);
        return this.callValue(callee, args, kwargs, line);
      }
      if (postfix.kind === 'attr') {
        const obj = this.evalExpr(postfix.base, scope, line);
        return this.getAttr(obj, postfix.inner, line);
      }
      if (postfix.kind === 'sub') {
        const obj = this.evalExpr(postfix.base, scope, line);
        return this.evalSubscript(obj, postfix.inner, scope, line);
      }
    }

    // Identifier lookup
    if (/^[A-Za-z_]\w*$/.test(expr)) {
      const found = scope.get(expr);
      if (!found.found) {
        throw new PyRuntimeError('NameError', `name '${expr}' is not defined`, line);
      }
      return found.value;
    }

    throw new PyRuntimeError('SyntaxError', `cannot parse expression: ${expr}`, line);
  }

  evalIn(left: unknown, right: unknown): boolean {
    if (typeof right === 'string') return right.includes(pyStr(left));
    if (Array.isArray(right)) return right.includes(left);
    if (right && typeof right === 'object') return pyStr(left) in (right as Record<string, unknown>);
    return false;
  }

  evalSubscript(obj: unknown, inner: string, scope: Scope, line: number): unknown {
    const colonIdx = findTopLevelOp(inner, ':');
    if (colonIdx !== -1) {
      const startStr = inner.slice(0, colonIdx).trim();
      const endStr = inner.slice(colonIdx + 1).trim();
      const s = startStr ? Number(this.evalExpr(startStr, scope, line)) : undefined;
      const e = endStr ? Number(this.evalExpr(endStr, scope, line)) : undefined;
      if (typeof obj === 'string' || Array.isArray(obj)) return obj.slice(s, e);
      return null;
    }
    const key = this.evalExpr(inner, scope, line);
    if (typeof obj === 'string' || Array.isArray(obj)) {
      const idx = Number(key) < 0 ? obj.length + Number(key) : Number(key);
      if (idx < 0 || idx >= obj.length) {
        throw new PyRuntimeError('IndexError', 'index out of range', line);
      }
      return obj[idx];
    }
    if (obj && typeof obj === 'object') {
      const rec = obj as Record<string, unknown>;
      const k = String(key);
      if (!(k in rec)) throw new PyRuntimeError('KeyError', pyRepr(key), line);
      return rec[k];
    }
    throw new PyRuntimeError('TypeError', 'object is not subscriptable', line);
  }

  getAttr(obj: unknown, attr: string, line: number): unknown {
    if (typeof obj === 'string') {
      const strFn = (fn: (args: unknown[]) => unknown): PyBuiltin => ({
        __kind: 'builtin',
        name: `str.${attr}`,
        fn: (args) => fn(args),
      });
      if (attr === 'upper') return strFn(() => obj.toUpperCase());
      if (attr === 'lower') return strFn(() => obj.toLowerCase());
      if (attr === 'title') return strFn(() => obj.replace(/\b\w/g, (c) => c.toUpperCase()));
      if (attr === 'strip') return strFn(() => obj.trim());
      if (attr === 'split') return strFn((a) => (a.length ? obj.split(pyStr(a[0])) : obj.trim().split(/\s+/)));
      if (attr === 'join') return strFn((a) => (Array.isArray(a[0]) ? a[0].map(pyStr).join(obj) : ''));
      if (attr === 'replace') return strFn((a) => obj.split(pyStr(a[0])).join(pyStr(a[1])));
      if (attr === 'format') {
        return {
          __kind: 'builtin',
          name: 'str.format',
          fn: (args: unknown[], kwargs: Record<string, unknown>) => {
            let i = 0;
            return obj.replace(/\{([^}]*)\}/g, (_m, key) => {
              const k = String(key).trim();
              if (k === '') return pyStr(args[i++]);
              if (/^\d+$/.test(k)) return pyStr(args[Number(k)]);
              if (k in kwargs) return pyStr(kwargs[k]);
              return '';
            });
          },
        } as PyBuiltin;
      }
    }

    if (Array.isArray(obj)) {
      if (attr === 'append') return { __kind: 'builtin', name: 'list.append', fn: (a) => { obj.push(a[0]); return null; } } as PyBuiltin;
      if (attr === 'pop') return { __kind: 'builtin', name: 'list.pop', fn: () => obj.pop() } as PyBuiltin;
      if (attr === 'extend') return { __kind: 'builtin', name: 'list.extend', fn: (a) => { if (Array.isArray(a[0])) obj.push(...a[0]); return null; } } as PyBuiltin;
    }

    if (obj && typeof obj === 'object') {
      const anyObj = obj as Record<string, unknown>;
      if (anyObj.__kind === 'module') {
        const mod = obj as PyModule;
        if (attr in mod.attrs) return mod.attrs[attr];
      }
      if (anyObj.__kind === 'instance') {
        const inst = obj as PyInstance;
        if (attr in inst.attrs) return inst.attrs[attr];
        if (attr in inst.cls.methods) {
          return { ...inst.cls.methods[attr], boundSelf: inst } as PyFunction;
        }
        if (attr in inst.cls.attrs) return inst.cls.attrs[attr];
        throw new PyRuntimeError('AttributeError', `'${inst.cls.name}' object has no attribute '${attr}'`, line);
      }
      if (anyObj.__kind === 'class') {
        const cls = obj as PyClass;
        if (attr in cls.attrs) return cls.attrs[attr];
        if (attr in cls.methods) return cls.methods[attr];
        throw new PyRuntimeError('AttributeError', `type object '${cls.name}' has no attribute '${attr}'`, line);
      }
      // Plain dict methods
      if (attr === 'get') return { __kind: 'builtin', name: 'dict.get', fn: (a) => (pyStr(a[0]) in anyObj ? anyObj[pyStr(a[0])] : (a[1] ?? null)) } as PyBuiltin;
      if (attr === 'keys') return { __kind: 'builtin', name: 'dict.keys', fn: () => Object.keys(anyObj) } as PyBuiltin;
      if (attr === 'values') return { __kind: 'builtin', name: 'dict.values', fn: () => Object.values(anyObj) } as PyBuiltin;
      if (attr === 'items') return { __kind: 'builtin', name: 'dict.items', fn: () => Object.entries(anyObj) } as PyBuiltin;
    }

    throw new PyRuntimeError('AttributeError', `object has no attribute '${attr}'`, line);
  }

  evalCallArgs(inner: string, scope: Scope, line: number): { args: unknown[]; kwargs: Record<string, unknown> } {
    const trimmed = inner.trim();
    if (!trimmed) return { args: [], kwargs: {} };
    const args: unknown[] = [];
    const kwargs: Record<string, unknown> = {};
    for (const part of splitTopLevel(trimmed, ',')) {
      const p = part.trim();
      if (!p) continue;
      const eqIdx = findTopLevelOp(p, '=');
      if (eqIdx !== -1 && /^[A-Za-z_]\w*$/.test(p.slice(0, eqIdx).trim())) {
        const k = p.slice(0, eqIdx).trim();
        kwargs[k] = this.evalExpr(p.slice(eqIdx + 1), scope, line);
      } else {
        args.push(this.evalExpr(p, scope, line));
      }
    }
    return { args, kwargs };
  }

  callValue(callee: unknown, args: unknown[], kwargs: Record<string, unknown>, line: number): unknown {
    if (!callee || typeof callee !== 'object') {
      throw new PyRuntimeError('TypeError', `'${typeof callee}' object is not callable`, line);
    }
    const kind = (callee as { __kind?: string }).__kind;
    if (kind === 'builtin') {
      return (callee as PyBuiltin).fn(args, kwargs, line);
    }
    if (kind === 'class') {
      const cls = callee as PyClass;
      const inst: PyInstance = { __kind: 'instance', cls, attrs: {} };
      if (cls.methods.__init__) {
        this.callFunction({ ...cls.methods.__init__, boundSelf: inst }, args, kwargs, line);
      }
      return inst;
    }
    if (kind === 'function') {
      return this.callFunction(callee as PyFunction, args, kwargs, line);
    }
    throw new PyRuntimeError('TypeError', 'object is not callable', line);
  }

  callFunction(fn: PyFunction, args: unknown[], kwargs: Record<string, unknown>, line: number): unknown {
    const fnScope = new Scope(fn.closure);
    const fullArgs = fn.boundSelf ? [fn.boundSelf, ...args] : [...args];

    for (let i = 0; i < fn.params.length; i++) {
      const p = fn.params[i];
      if (i < fullArgs.length) {
        fnScope.set(p.name, fullArgs[i]);
      } else if (Object.prototype.hasOwnProperty.call(kwargs, p.name)) {
        fnScope.set(p.name, kwargs[p.name]);
      } else if (p.defaultExpr !== undefined) {
        fnScope.set(p.name, this.evalExpr(p.defaultExpr, fn.closure, line));
      } else {
        throw new PyRuntimeError('TypeError', `${fn.name}() missing required positional argument: '${p.name}'`, line);
      }
    }

    const res = this.execStmts(fn.body, fnScope);
    if (res instanceof ReturnSignal) return res.value;
    return null;
  }

  evalFString(content: string, scope: Scope, line: number): string {
    let result = '';
    let i = 0;
    while (i < content.length) {
      if (content[i] === '{') {
        if (content[i + 1] === '{') {
          result += '{';
          i += 2;
          continue;
        }
        let depth = 1;
        let j = i + 1;
        while (j < content.length && depth > 0) {
          if (content[j] === '{') depth++;
          else if (content[j] === '}') depth--;
          j++;
        }
        const inside = content.slice(i + 1, j - 1);
        const colonIdx = findTopLevelOp(inside, ':');
        const exprStr = colonIdx !== -1 ? inside.slice(0, colonIdx) : inside;
        const fmtSpec = colonIdx !== -1 ? inside.slice(colonIdx + 1) : '';
        const val = this.evalExpr(exprStr, scope, line);
        if (fmtSpec && /\.\d+f/.test(fmtSpec)) {
          const m = fmtSpec.match(/\.(\d+)f/);
          result += Number(val).toFixed(m ? Number(m[1]) : 2);
        } else {
          result += pyStr(val);
        }
        i = j;
      } else if (content[i] === '}' && content[i + 1] === '}') {
        result += '}';
        i += 2;
      } else if (content[i] === '\\' && i + 1 < content.length) {
        const next = content[i + 1];
        result += next === 'n' ? '\n' : next === 't' ? '\t' : next;
        i += 2;
      } else {
        result += content[i];
        i++;
      }
    }
    return result;
  }

  unescapeString(s: string): string {
    return s.replace(/\\(.)/g, (_m, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c === 'r' ? '\r' : c));
  }

  isSingleStringLiteral(s: string): boolean {
    const q = s[0];
    let escaped = false;
    for (let i = 1; i < s.length - 1; i++) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (s[i] === '\\') {
        escaped = true;
        continue;
      }
      if (s[i] === q) return false;
    }
    return true;
  }

  wrapsEntireExpr(s: string, open: string, close: string): boolean {
    let depth = 0;
    let inSingle = false;
    let inDouble = false;
    let escaped = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (!inSingle && !inDouble) {
        if (ch === open) depth++;
        else if (ch === close) {
          depth--;
          if (depth === 0 && i < s.length - 1) return false;
        }
      }
    }
    return depth === 0;
  }

  findTopLevelTernary(expr: string): { ifTrue: string; cond: string; ifFalse: string } | null {
    let depth = 0;
    let inSingle = false;
    let inDouble = false;
    let escaped = false;
    let ifIdx = -1;
    let elseIdx = -1;

    for (let i = 0; i < expr.length; i++) {
      const ch = expr[i];
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (!inSingle && !inDouble) {
        if (ch === '(' || ch === '[' || ch === '{') depth++;
        else if (ch === ')' || ch === ']' || ch === '}') depth--;
        else if (depth === 0) {
          if (ifIdx === -1 && isKeywordAt(expr, i, 'if')) ifIdx = i;
          else if (ifIdx !== -1 && isKeywordAt(expr, i, 'else')) {
            elseIdx = i;
            break;
          }
        }
      }
    }
    if (ifIdx > 0 && elseIdx > ifIdx) {
      return {
        ifTrue: expr.slice(0, ifIdx).trim(),
        cond: expr.slice(ifIdx + 2, elseIdx).trim(),
        ifFalse: expr.slice(elseIdx + 4).trim(),
      };
    }
    return null;
  }

  splitTopLevelKeyword(expr: string, kw: string): string[] {
    const parts: string[] = [];
    let last = 0;
    let depth = 0;
    let inSingle = false;
    let inDouble = false;
    let escaped = false;

    for (let i = 0; i < expr.length; i++) {
      const ch = expr[i];
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (!inSingle && !inDouble) {
        if (ch === '(' || ch === '[' || ch === '{') depth++;
        else if (ch === ')' || ch === ']' || ch === '}') depth--;
        else if (depth === 0 && isKeywordAt(expr, i, kw)) {
          parts.push(expr.slice(last, i));
          i += kw.length - 1;
          last = i + 1;
        }
      }
    }
    parts.push(expr.slice(last));
    return parts;
  }

  findTopLevelBinaryOp(expr: string, op: string, avoidDoubleChar: boolean): number {
    let depth = 0;
    let inSingle = false;
    let inDouble = false;
    let escaped = false;

    for (let i = 0; i < expr.length; i++) {
      const ch = expr[i];
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (!inSingle && !inDouble) {
        if (ch === '(' || ch === '[' || ch === '{') depth++;
        else if (ch === ')' || ch === ']' || ch === '}') depth--;
        else if (depth === 0 && expr.slice(i, i + op.length) === op) {
          if (avoidDoubleChar && (op === '<' || op === '>') && expr[i + 1] === '=') continue;
          return i;
        }
      }
    }
    return -1;
  }

  findLastTopLevelAddSub(expr: string): number {
    let depth = 0;
    let inSingle = false;
    let inDouble = false;
    let escaped = false;
    let found = -1;

    for (let i = 0; i < expr.length; i++) {
      const ch = expr[i];
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (!inSingle && !inDouble) {
        if (ch === '(' || ch === '[' || ch === '{') depth++;
        else if (ch === ')' || ch === ']' || ch === '}') depth--;
        else if (depth === 0 && (ch === '+' || ch === '-') && i > 0) {
          const prev = expr.slice(0, i).trimEnd();
          const lastChar = prev[prev.length - 1];
          if (lastChar && !/[+\-*/%(,=:<>!]/.test(lastChar)) {
            found = i;
          }
        }
      }
    }
    return found;
  }

  findLastTopLevelMulDiv(expr: string): { idx: number; op: string } | null {
    let depth = 0;
    let inSingle = false;
    let inDouble = false;
    let escaped = false;
    let found: { idx: number; op: string } | null = null;

    for (let i = 0; i < expr.length; i++) {
      const ch = expr[i];
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (!inSingle && !inDouble) {
        if (ch === '(' || ch === '[' || ch === '{') depth++;
        else if (ch === ')' || ch === ']' || ch === '}') depth--;
        else if (depth === 0) {
          if (expr.slice(i, i + 2) === '**') {
            i++;
            continue;
          }
          if (expr.slice(i, i + 2) === '//') {
            found = { idx: i, op: '//' };
            i++;
          } else if (ch === '*' || ch === '/' || ch === '%') {
            found = { idx: i, op: ch };
          }
        }
      }
    }
    return found;
  }

  splitLastPostfix(expr: string): { kind: 'call' | 'sub' | 'attr'; base: string; inner: string } | null {
    // Call or subscript at the end
    const lastCh = expr[expr.length - 1];
    if (lastCh === ')' || lastCh === ']') {
      const openCh = lastCh === ')' ? '(' : '[';
      let depth = 0;
      let inSingle = false;
      let inDouble = false;
      for (let i = expr.length - 1; i >= 0; i--) {
        const ch = expr[i];
        if (ch === "'" && !inDouble && expr[i - 1] !== '\\') inSingle = !inSingle;
        else if (ch === '"' && !inSingle && expr[i - 1] !== '\\') inDouble = !inDouble;
        else if (!inSingle && !inDouble) {
          if (ch === lastCh) depth++;
          else if (ch === openCh) {
            depth--;
            if (depth === 0) {
              const base = expr.slice(0, i).trim();
              if (base !== '') {
                return {
                  kind: lastCh === ')' ? 'call' : 'sub',
                  base,
                  inner: expr.slice(i + 1, -1),
                };
              }
              return null;
            }
          }
        }
      }
    }

    // Trailing .attr
    let depth = 0;
    let inSingle = false;
    let inDouble = false;
    let escaped = false;
    let lastDot = -1;
    for (let i = 0; i < expr.length; i++) {
      const ch = expr[i];
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (!inSingle && !inDouble) {
        if (ch === '(' || ch === '[' || ch === '{') depth++;
        else if (ch === ')' || ch === ']' || ch === '}') depth--;
        else if (depth === 0 && ch === '.') lastDot = i;
      }
    }
    if (lastDot > 0) {
      const attr = expr.slice(lastDot + 1).trim();
      const base = expr.slice(0, lastDot).trim();
      if (/^[A-Za-z_]\w*$/.test(attr) && !/^\d+$/.test(base)) {
        return { kind: 'attr', base, inner: attr };
      }
    }
    return null;
  }
}

export function runMiniPython(source: string): MiniPythonResult {
  const interp = new Interpreter();
  try {
    const lines = tokenizeLines(source);
    if (lines.length === 0) {
      return { stdout: '', stderr: '' };
    }
    if (lines[0].indent > 0) {
      throw new PyRuntimeError(
        'IndentationError',
        'unexpected indent (is an enclosing class or def header missing from earlier snippets?)',
        lines[0].line
      );
    }
    const { stmts } = parseBlock(lines, 0, 0);
    const globalScope = interp.createGlobalScope();
    interp.execStmts(stmts, globalScope);
    return {
      stdout: interp.output.join(''),
      stderr: '',
    };
  } catch (err) {
    if (err instanceof PyRuntimeError) {
      return {
        stdout: interp.output.join(''),
        stderr: err.format(),
        error: err.format(),
      };
    }
    const msg = err instanceof Error ? err.message : String(err);
    return {
      stdout: interp.output.join(''),
      stderr: msg,
      error: msg,
    };
  }
}
