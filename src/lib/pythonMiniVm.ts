/**
 * Pure-TypeScript Python Compiler & Sandboxed VM for ROBOLUTION Playground.
 * Zero external runtime dependencies: works identically in the browser (live 60 FPS sim)
 * and on the server (authoritative scoring verification).
 */

export type PyValue =
  | number
  | string
  | boolean
  | null
  | PyValue[]
  | { [key: string]: PyValue }
  | PyCallable;

export interface PyCallable {
  __pyCallable: true;
  name: string;
  call: (args: PyValue[], kwargs: Record<string, PyValue>) => PyValue;
}

function isPyDict(v: PyValue): v is Record<string, PyValue> {
  return (
    typeof v === 'object' &&
    v !== null &&
    !Array.isArray(v) &&
    !('__pyCallable' in v)
  );
}

function isPyCallable(v: PyValue): v is PyCallable {
  return typeof v === 'object' && v !== null && '__pyCallable' in v;
}

function pyTruthy(v: PyValue): boolean {
  if (v === null || v === false || v === 0 || v === '') return false;
  if (Array.isArray(v)) return v.length > 0;
  if (isPyDict(v)) return Object.keys(v).length > 0;
  return true;
}

function pyRepr(v: PyValue): string {
  if (v === null) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return `[${v.map((item) => pyRepr(item)).join(', ')}]`;
  if (isPyCallable(v)) return `<function ${v.name}>`;
  if (isPyDict(v)) {
    const entries = Object.entries(v).map(([k, val]) => `'${k}': ${pyRepr(val)}`);
    return `{${entries.join(', ')}}`;
  }
  return String(v);
}

function pyEqual(a: PyValue, b: PyValue): boolean {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return a === b;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => pyEqual(x, b[i]));
  }
  return false;
}

// ============================================================================
// 1. LEXER (WITH PYTHON INDENT / DEDENT & BRACKET CONTINUATION)
// ============================================================================
type TokType =
  | 'IDENT'
  | 'NUMBER'
  | 'STRING'
  | 'FSTRING'
  | 'OP'
  | 'NEWLINE'
  | 'INDENT'
  | 'DEDENT'
  | 'EOF';

interface Token {
  type: TokType;
  val: string;
  line: number;
}

const TWO_CHAR_OPS = new Set(['==', '!=', '<=', '>=', '//', '**', '+=', '-=', '*=', '/=', '%=']);
const THREE_CHAR_OPS = new Set(['//=', '**=']);
const SINGLE_DELIMS = new Set([
  '+',
  '-',
  '*',
  '/',
  '%',
  '<',
  '>',
  '=',
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  ',',
  ':',
  '.',
]);

function readStringToken(src: string, startIdx: number, quote: string, line: number): { val: string; nextIdx: number; linesAdded: number } {
  const isTriple = src.slice(startIdx, startIdx + 3) === quote.repeat(3);
  let i = startIdx + (isTriple ? 3 : 1);
  let out = '';
  let linesAdded = 0;

  while (i < src.length) {
    if (isTriple) {
      if (src.slice(i, i + 3) === quote.repeat(3)) {
        return { val: out, nextIdx: i + 3, linesAdded };
      }
      if (src[i] === '\n') linesAdded += 1;
      if (src[i] === '\\' && i + 1 < src.length) {
        const nxt = src[i + 1];
        out += nxt === 'n' ? '\n' : nxt === 't' ? '\t' : nxt;
        i += 2;
        continue;
      }
      out += src[i++];
    } else {
      if (src[i] === quote) {
        return { val: out, nextIdx: i + 1, linesAdded };
      }
      if (src[i] === '\n') {
        throw new Error(`SyntaxError at line ${line}: unterminated string literal`);
      }
      if (src[i] === '\\' && i + 1 < src.length) {
        const nxt = src[i + 1];
        out += nxt === 'n' ? '\n' : nxt === 't' ? '\t' : nxt === '\\' ? '\\' : nxt === quote ? quote : `\\${nxt}`;
        i += 2;
        continue;
      }
      out += src[i++];
    }
  }
  throw new Error(`SyntaxError at line ${line}: unterminated string literal`);
}

function tokenizePython(source: string): Token[] {
  const normalized = source.replace(/\r\n?/g, '\n');
  const tokens: Token[] = [];
  const indentStack: number[] = [0];
  let bracketDepth = 0;
  let i = 0;
  let line = 1;
  let atLineStart = true;

  while (i < normalized.length) {
    if (atLineStart && bracketDepth === 0) {
      let spaces = 0;
      let j = i;
      while (j < normalized.length && (normalized[j] === ' ' || normalized[j] === '\t')) {
        spaces += normalized[j] === '\t' ? 4 : 1;
        j += 1;
      }
      if (j < normalized.length && normalized[j] === '\n') {
        i = j + 1;
        line += 1;
        continue;
      }
      if (j < normalized.length && normalized[j] === '#') {
        while (j < normalized.length && normalized[j] !== '\n') j += 1;
        i = j < normalized.length ? j + 1 : j;
        line += 1;
        continue;
      }
      if (j >= normalized.length) {
        i = j;
        break;
      }

      const top = indentStack[indentStack.length - 1];
      if (spaces > top) {
        indentStack.push(spaces);
        tokens.push({ type: 'INDENT', val: '', line });
      } else if (spaces < top) {
        while (indentStack.length > 1 && indentStack[indentStack.length - 1] > spaces) {
          indentStack.pop();
          tokens.push({ type: 'DEDENT', val: '', line });
        }
        if (indentStack[indentStack.length - 1] !== spaces) {
          throw new Error(`IndentationError at line ${line}: inconsistent indentation`);
        }
      }
      i = j;
      atLineStart = false;
      continue;
    }

    const ch = normalized[i];
    if (ch === ' ' || ch === '\t') {
      i += 1;
      continue;
    }
    if (ch === '#') {
      while (i < normalized.length && normalized[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '\\' && normalized[i + 1] === '\n') {
      i += 2;
      line += 1;
      continue;
    }
    if (ch === '\n') {
      if (bracketDepth === 0 && tokens.length > 0 && tokens[tokens.length - 1].type !== 'NEWLINE') {
        tokens.push({ type: 'NEWLINE', val: '\n', line });
      }
      i += 1;
      line += 1;
      atLineStart = bracketDepth === 0;
      continue;
    }

    // f-string or plain string
    if ((ch === 'f' || ch === 'F') && (normalized[i + 1] === '"' || normalized[i + 1] === "'")) {
      const res = readStringToken(normalized, i + 1, normalized[i + 1], line);
      tokens.push({ type: 'FSTRING', val: res.val, line });
      i = res.nextIdx;
      line += res.linesAdded;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const res = readStringToken(normalized, i, ch, line);
      tokens.push({ type: 'STRING', val: res.val, line });
      i = res.nextIdx;
      line += res.linesAdded;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(normalized[i + 1] ?? ''))) {
      const m = /^(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?/.exec(normalized.slice(i));
      if (!m) throw new Error(`SyntaxError at line ${line}: invalid number`);
      tokens.push({ type: 'NUMBER', val: m[0], line });
      i += m[0].length;
      continue;
    }

    // Identifiers / keywords
    if (/[a-zA-Z_]/.test(ch)) {
      const m = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(normalized.slice(i));
      const ident = m![0];
      tokens.push({ type: 'IDENT', val: ident, line });
      i += ident.length;
      continue;
    }

    // 3-char / 2-char / 1-char ops
    const three = normalized.slice(i, i + 3);
    if (THREE_CHAR_OPS.has(three)) {
      tokens.push({ type: 'OP', val: three, line });
      i += 3;
      continue;
    }
    const two = normalized.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      tokens.push({ type: 'OP', val: two, line });
      i += 2;
      continue;
    }
    if (SINGLE_DELIMS.has(ch)) {
      if (ch === '(' || ch === '[' || ch === '{') bracketDepth += 1;
      if (ch === ')' || ch === ']' || ch === '}') bracketDepth = Math.max(0, bracketDepth - 1);
      tokens.push({ type: 'OP', val: ch, line });
      i += 1;
      continue;
    }

    throw new Error(`SyntaxError at line ${line}: unexpected character "${ch}"`);
  }

  if (tokens.length > 0 && tokens[tokens.length - 1].type !== 'NEWLINE') {
    tokens.push({ type: 'NEWLINE', val: '\n', line });
  }
  while (indentStack.length > 1) {
    indentStack.pop();
    tokens.push({ type: 'DEDENT', val: '', line });
  }
  tokens.push({ type: 'EOF', val: '', line });
  return tokens;
}

// ============================================================================
// 2. AST & RECURSIVE-DESCENT PARSER
// ============================================================================
type Expr =
  | { kind: 'num'; val: number; line: number }
  | { kind: 'str'; val: string; line: number }
  | { kind: 'bool'; val: boolean; line: number }
  | { kind: 'none'; line: number }
  | { kind: 'var'; name: string; line: number }
  | { kind: 'fstr'; raw: string; line: number }
  | { kind: 'list'; items: Expr[]; line: number }
  | { kind: 'tuple'; items: Expr[]; line: number }
  | { kind: 'dict'; entries: Array<{ k: Expr; v: Expr }>; line: number }
  | { kind: 'unary'; op: string; expr: Expr; line: number }
  | { kind: 'bin'; op: string; left: Expr; right: Expr; line: number }
  | { kind: 'cmp'; ops: string[]; exprs: Expr[]; line: number }
  | { kind: 'ternary'; cond: Expr; ifTrue: Expr; ifFalse: Expr; line: number }
  | { kind: 'call'; fn: Expr; args: Expr[]; kwargs: Array<{ name: string; val: Expr }>; line: number }
  | { kind: 'attr'; obj: Expr; attr: string; line: number }
  | { kind: 'index'; obj: Expr; idx: Expr; line: number }
  | { kind: 'slice'; obj: Expr; start: Expr | null; stop: Expr | null; step: Expr | null; line: number };

type Target =
  | { kind: 'var'; name: string }
  | { kind: 'index'; obj: Expr; idx: Expr }
  | { kind: 'tuple'; items: Target[] };

type Stmt =
  | { kind: 'expr'; expr: Expr; line: number }
  | { kind: 'assign'; target: Target; val: Expr; line: number }
  | { kind: 'augassign'; target: Target; op: string; val: Expr; line: number }
  | { kind: 'return'; val: Expr | null; line: number }
  | { kind: 'pass'; line: number }
  | { kind: 'break'; line: number }
  | { kind: 'continue'; line: number }
  | { kind: 'import'; module: string; alias: string; items?: string[]; line: number }
  | { kind: 'if'; branches: Array<{ cond: Expr; body: Stmt[] }>; elseBody: Stmt[]; line: number }
  | { kind: 'for'; target: Target; iter: Expr; body: Stmt[]; line: number }
  | { kind: 'while'; cond: Expr; body: Stmt[]; line: number }
  | { kind: 'def'; name: string; params: Array<{ name: string; defVal: Expr | null }>; body: Stmt[]; line: number };

class Parser {
  private pos = 0;
  constructor(private readonly toks: Token[]) {}

  private peek(offset = 0): Token {
    return this.toks[Math.min(this.pos + offset, this.toks.length - 1)];
  }

  private next(): Token {
    const t = this.peek();
    if (t.type !== 'EOF') this.pos += 1;
    return t;
  }

  private match(type: TokType, val?: string): boolean {
    const t = this.peek();
    if (t.type !== type) return false;
    if (val !== undefined && t.val !== val) return false;
    this.pos += 1;
    return true;
  }

  private expect(type: TokType, val?: string): Token {
    const t = this.peek();
    if (t.type !== type || (val !== undefined && t.val !== val)) {
      throw new Error(`SyntaxError at line ${t.line}: expected "${val ?? type}", got "${t.val || t.type}"`);
    }
    this.pos += 1;
    return t;
  }

  private skipNewlines() {
    while (this.peek().type === 'NEWLINE') this.pos += 1;
  }

  parseProgram(): Stmt[] {
    const stmts: Stmt[] = [];
    this.skipNewlines();
    while (this.peek().type !== 'EOF') {
      stmts.push(this.parseStmt());
      this.skipNewlines();
    }
    return stmts;
  }

  private parseBlock(): Stmt[] {
    this.expect('OP', ':');
    this.expect('NEWLINE');
    this.skipNewlines();
    this.expect('INDENT');
    const body: Stmt[] = [];
    this.skipNewlines();
    while (this.peek().type !== 'DEDENT' && this.peek().type !== 'EOF') {
      body.push(this.parseStmt());
      this.skipNewlines();
    }
    this.expect('DEDENT');
    return body;
  }

  private parseStmt(): Stmt {
    const t = this.peek();
    if (t.type === 'IDENT') {
      if (t.val === 'def') return this.parseDef();
      if (t.val === 'if') return this.parseIf();
      if (t.val === 'for') return this.parseFor();
      if (t.val === 'while') return this.parseWhile();
      if (t.val === 'return') {
        this.next();
        if (this.peek().type === 'NEWLINE' || this.peek().type === 'EOF') {
          this.match('NEWLINE');
          return { kind: 'return', val: null, line: t.line };
        }
        const val = this.parseTupleOrExpr();
        this.match('NEWLINE');
        return { kind: 'return', val, line: t.line };
      }
      if (t.val === 'pass') {
        this.next();
        this.match('NEWLINE');
        return { kind: 'pass', line: t.line };
      }
      if (t.val === 'break') {
        this.next();
        this.match('NEWLINE');
        return { kind: 'break', line: t.line };
      }
      if (t.val === 'continue') {
        this.next();
        this.match('NEWLINE');
        return { kind: 'continue', line: t.line };
      }
      if (t.val === 'import') {
        this.next();
        const mod = this.expect('IDENT').val;
        let alias = mod;
        if (this.peek().type === 'IDENT' && this.peek().val === 'as') {
          this.next();
          alias = this.expect('IDENT').val;
        }
        this.match('NEWLINE');
        return { kind: 'import', module: mod, alias, line: t.line };
      }
      if (t.val === 'from') {
        this.next();
        const mod = this.expect('IDENT').val;
        this.expect('IDENT', 'import');
        const items: string[] = [];
        do {
          items.push(this.expect('IDENT').val);
        } while (this.match('OP', ','));
        this.match('NEWLINE');
        return { kind: 'import', module: mod, alias: mod, items, line: t.line };
      }
    }

    const lhs = this.parseTupleOrExpr();
    const opTok = this.peek();
    if (opTok.type === 'OP' && opTok.val === '=') {
      this.next();
      const rhs = this.parseTupleOrExpr();
      this.match('NEWLINE');
      return { kind: 'assign', target: exprToTarget(lhs), val: rhs, line: t.line };
    }
    if (
      opTok.type === 'OP' &&
      ['+=', '-=', '*=', '/=', '%=', '//=', '**='].includes(opTok.val)
    ) {
      this.next();
      const rhs = this.parseTupleOrExpr();
      this.match('NEWLINE');
      return {
        kind: 'augassign',
        target: exprToTarget(lhs),
        op: opTok.val.slice(0, -1),
        val: rhs,
        line: t.line,
      };
    }

    this.match('NEWLINE');
    return { kind: 'expr', expr: lhs, line: t.line };
  }

  private parseDef(): Stmt {
    const t = this.expect('IDENT', 'def');
    const name = this.expect('IDENT').val;
    this.expect('OP', '(');
    const params: Array<{ name: string; defVal: Expr | null }> = [];
    if (!this.match('OP', ')')) {
      do {
        if (this.peek().type === 'OP' && this.peek().val === ')') break;
        const pName = this.expect('IDENT').val;
        let defVal: Expr | null = null;
        if (this.match('OP', '=')) {
          defVal = this.parseExpr();
        }
        params.push({ name: pName, defVal });
      } while (this.match('OP', ','));
      this.expect('OP', ')');
    }
    const body = this.parseBlock();
    return { kind: 'def', name, params, body, line: t.line };
  }

  private parseIf(): Stmt {
    const t = this.expect('IDENT', 'if');
    const branches: Array<{ cond: Expr; body: Stmt[] }> = [];
    const cond = this.parseExpr();
    branches.push({ cond, body: this.parseBlock() });

    this.skipNewlines();
    while (this.peek().type === 'IDENT' && this.peek().val === 'elif') {
      this.next();
      const ec = this.parseExpr();
      branches.push({ cond: ec, body: this.parseBlock() });
      this.skipNewlines();
    }
    let elseBody: Stmt[] = [];
    if (this.peek().type === 'IDENT' && this.peek().val === 'else') {
      this.next();
      elseBody = this.parseBlock();
    }
    return { kind: 'if', branches, elseBody, line: t.line };
  }

  private parseFor(): Stmt {
    const t = this.expect('IDENT', 'for');
    const target = exprToTarget(this.parseTargetList());
    this.expect('IDENT', 'in');
    const iter = this.parseTupleOrExpr();
    const body = this.parseBlock();
    return { kind: 'for', target, iter, body, line: t.line };
  }

  private parseWhile(): Stmt {
    const t = this.expect('IDENT', 'while');
    const cond = this.parseExpr();
    const body = this.parseBlock();
    return { kind: 'while', cond, body, line: t.line };
  }

  private parseTargetList(): Expr {
    const first = this.parsePostfix();
    if (!this.match('OP', ',')) return first;
    const items = [first];
    while (this.peek().type !== 'IDENT' || this.peek().val !== 'in') {
      items.push(this.parsePostfix());
      if (!this.match('OP', ',')) break;
    }
    return { kind: 'tuple', items, line: first.line };
  }

  private parseTupleOrExpr(): Expr {
    const first = this.parseExpr();
    if (!this.match('OP', ',')) return first;
    const items = [first];
    while (
      this.peek().type !== 'NEWLINE' &&
      this.peek().type !== 'EOF' &&
      !(this.peek().type === 'OP' && (this.peek().val === '=' || this.peek().val === ':'))
    ) {
      items.push(this.parseExpr());
      if (!this.match('OP', ',')) break;
    }
    return { kind: 'tuple', items, line: first.line };
  }

  parseExpr(): Expr {
    const expr = this.parseOr();
    if (this.peek().type === 'IDENT' && this.peek().val === 'if') {
      const line = this.peek().line;
      this.next();
      const cond = this.parseOr();
      this.expect('IDENT', 'else');
      const ifFalse = this.parseExpr();
      return { kind: 'ternary', cond, ifTrue: expr, ifFalse, line };
    }
    return expr;
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.peek().type === 'IDENT' && this.peek().val === 'or') {
      const line = this.next().line;
      left = { kind: 'bin', op: 'or', left, right: this.parseAnd(), line };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseNot();
    while (this.peek().type === 'IDENT' && this.peek().val === 'and') {
      const line = this.next().line;
      left = { kind: 'bin', op: 'and', left, right: this.parseNot(), line };
    }
    return left;
  }

  private parseNot(): Expr {
    if (this.peek().type === 'IDENT' && this.peek().val === 'not') {
      const line = this.next().line;
      return { kind: 'unary', op: 'not', expr: this.parseNot(), line };
    }
    return this.parseCmp();
  }

  private parseCmp(): Expr {
    const first = this.parseAdd();
    const ops: string[] = [];
    const exprs: Expr[] = [first];

    while (true) {
      const t = this.peek();
      let op: string | null = null;
      if (t.type === 'OP' && ['==', '!=', '<', '<=', '>', '>='].includes(t.val)) {
        op = this.next().val;
      } else if (t.type === 'IDENT' && t.val === 'in') {
        op = 'in';
        this.next();
      } else if (t.type === 'IDENT' && t.val === 'not' && this.peek(1).val === 'in') {
        op = 'not in';
        this.next();
        this.next();
      } else if (t.type === 'IDENT' && t.val === 'is') {
        this.next();
        if (this.peek().type === 'IDENT' && this.peek().val === 'not') {
          this.next();
          op = 'is not';
        } else {
          op = 'is';
        }
      }
      if (!op) break;
      ops.push(op);
      exprs.push(this.parseAdd());
    }

    if (ops.length === 0) return first;
    return { kind: 'cmp', ops, exprs, line: first.line };
  }

  private parseAdd(): Expr {
    let left = this.parseMul();
    while (this.peek().type === 'OP' && (this.peek().val === '+' || this.peek().val === '-')) {
      const tok = this.next();
      left = { kind: 'bin', op: tok.val, left, right: this.parseMul(), line: tok.line };
    }
    return left;
  }

  private parseMul(): Expr {
    let left = this.parseUnary();
    while (
      this.peek().type === 'OP' &&
      ['*', '/', '//', '%'].includes(this.peek().val)
    ) {
      const tok = this.next();
      left = { kind: 'bin', op: tok.val, left, right: this.parseUnary(), line: tok.line };
    }
    return left;
  }

  private parseUnary(): Expr {
    const t = this.peek();
    if (t.type === 'OP' && (t.val === '-' || t.val === '+')) {
      this.next();
      return { kind: 'unary', op: t.val, expr: this.parseUnary(), line: t.line };
    }
    return this.parsePow();
  }

  private parsePow(): Expr {
    const base = this.parsePostfix();
    if (this.peek().type === 'OP' && this.peek().val === '**') {
      const line = this.next().line;
      return { kind: 'bin', op: '**', left: base, right: this.parseUnary(), line };
    }
    return base;
  }

  private parsePostfix(): Expr {
    let expr = this.parseAtom();
    while (true) {
      const t = this.peek();
      if (t.type === 'OP' && t.val === '(') {
        this.next();
        const args: Expr[] = [];
        const kwargs: Array<{ name: string; val: Expr }> = [];
        if (!this.match('OP', ')')) {
          do {
            if (this.peek().type === 'OP' && this.peek().val === ')') break;
            if (
              this.peek().type === 'IDENT' &&
              this.peek(1).type === 'OP' &&
              this.peek(1).val === '='
            ) {
              const name = this.next().val;
              this.next();
              kwargs.push({ name, val: this.parseExpr() });
            } else {
              args.push(this.parseExpr());
            }
          } while (this.match('OP', ','));
          this.expect('OP', ')');
        }
        expr = { kind: 'call', fn: expr, args, kwargs, line: t.line };
        continue;
      }
      if (t.type === 'OP' && t.val === '.') {
        this.next();
        const attr = this.expect('IDENT').val;
        expr = { kind: 'attr', obj: expr, attr, line: t.line };
        continue;
      }
      if (t.type === 'OP' && t.val === '[') {
        this.next();
        // Check slice vs index
        let start: Expr | null = null;
        if (!(this.peek().type === 'OP' && this.peek().val === ':')) {
          start = this.parseExpr();
        }
        if (this.match('OP', ':')) {
          let stop: Expr | null = null;
          let step: Expr | null = null;
          if (
            !(
              this.peek().type === 'OP' &&
              (this.peek().val === ':' || this.peek().val === ']')
            )
          ) {
            stop = this.parseExpr();
          }
          if (this.match('OP', ':')) {
            if (!(this.peek().type === 'OP' && this.peek().val === ']')) {
              step = this.parseExpr();
            }
          }
          this.expect('OP', ']');
          expr = { kind: 'slice', obj: expr, start, stop, step, line: t.line };
        } else {
          this.expect('OP', ']');
          expr = { kind: 'index', obj: expr, idx: start!, line: t.line };
        }
        continue;
      }
      break;
    }
    return expr;
  }

  private parseAtom(): Expr {
    const t = this.next();
    if (t.type === 'NUMBER') return { kind: 'num', val: Number(t.val), line: t.line };
    if (t.type === 'STRING') return { kind: 'str', val: t.val, line: t.line };
    if (t.type === 'FSTRING') return { kind: 'fstr', raw: t.val, line: t.line };
    if (t.type === 'IDENT') {
      if (t.val === 'True') return { kind: 'bool', val: true, line: t.line };
      if (t.val === 'False') return { kind: 'bool', val: false, line: t.line };
      if (t.val === 'None') return { kind: 'none', line: t.line };
      return { kind: 'var', name: t.val, line: t.line };
    }
    if (t.type === 'OP' && t.val === '(') {
      if (this.match('OP', ')')) return { kind: 'tuple', items: [], line: t.line };
      const first = this.parseExpr();
      if (this.match('OP', ',')) {
        const items = [first];
        while (!(this.peek().type === 'OP' && this.peek().val === ')')) {
          items.push(this.parseExpr());
          if (!this.match('OP', ',')) break;
        }
        this.expect('OP', ')');
        return { kind: 'tuple', items, line: t.line };
      }
      this.expect('OP', ')');
      return first;
    }
    if (t.type === 'OP' && t.val === '[') {
      const items: Expr[] = [];
      if (!this.match('OP', ']')) {
        do {
          if (this.peek().type === 'OP' && this.peek().val === ']') break;
          items.push(this.parseExpr());
        } while (this.match('OP', ','));
        this.expect('OP', ']');
      }
      return { kind: 'list', items, line: t.line };
    }
    if (t.type === 'OP' && t.val === '{') {
      const entries: Array<{ k: Expr; v: Expr }> = [];
      if (!this.match('OP', '}')) {
        do {
          if (this.peek().type === 'OP' && this.peek().val === '}') break;
          const k = this.parseExpr();
          this.expect('OP', ':');
          const v = this.parseExpr();
          entries.push({ k, v });
        } while (this.match('OP', ','));
        this.expect('OP', '}');
      }
      return { kind: 'dict', entries, line: t.line };
    }
    throw new Error(`SyntaxError at line ${t.line}: unexpected token "${t.val || t.type}"`);
  }
}

function exprToTarget(expr: Expr): Target {
  if (expr.kind === 'var') return { kind: 'var', name: expr.name };
  if (expr.kind === 'index') return { kind: 'index', obj: expr.obj, idx: expr.idx };
  if (expr.kind === 'tuple' || expr.kind === 'list') {
    return { kind: 'tuple', items: expr.items.map(exprToTarget) };
  }
  throw new Error(`SyntaxError at line ${expr.line}: cannot assign to expression`);
}

// ============================================================================
// 3. SANDBOXED INTERPRETER & RUNTIME BUILTINS
// ============================================================================
class ReturnSignal {
  constructor(public readonly value: PyValue) {}
}
class BreakSignal {}
class ContinueSignal {}

type Env = Map<string, PyValue>;

function makeMathModule(): Record<string, PyValue> {
  const fn1 = (name: string, f: (x: number) => number): PyCallable => ({
    __pyCallable: true,
    name: `math.${name}`,
    call: (args) => {
      if (args.length < 1 || typeof args[0] !== 'number') {
        throw new Error(`TypeError: math.${name}() expects a number`);
      }
      return f(args[0]);
    },
  });
  const fn2 = (name: string, f: (a: number, b: number) => number): PyCallable => ({
    __pyCallable: true,
    name: `math.${name}`,
    call: (args) => {
      if (args.length < 2 || typeof args[0] !== 'number' || typeof args[1] !== 'number') {
        throw new Error(`TypeError: math.${name}() expects two numbers`);
      }
      return f(args[0], args[1]);
    },
  });
  return {
    pi: Math.PI,
    e: Math.E,
    tau: Math.PI * 2,
    inf: Infinity,
    sqrt: fn1('sqrt', Math.sqrt),
    fabs: fn1('fabs', Math.abs),
    sin: fn1('sin', Math.sin),
    cos: fn1('cos', Math.cos),
    tan: fn1('tan', Math.tan),
    asin: fn1('asin', Math.asin),
    acos: fn1('acos', Math.acos),
    atan: fn1('atan', Math.atan),
    floor: fn1('floor', Math.floor),
    ceil: fn1('ceil', Math.ceil),
    exp: fn1('exp', Math.exp),
    log: fn1('log', Math.log),
    log10: fn1('log10', Math.log10),
    radians: fn1('radians', (d) => (d * Math.PI) / 180),
    degrees: fn1('degrees', (r) => (r * 180) / Math.PI),
    isnan: fn1('isnan', Number.isNaN as unknown as (x: number) => number),
    isinf: fn1('isinf', ((x: number) => !Number.isFinite(x) && !Number.isNaN(x)) as unknown as (x: number) => number),
    atan2: fn2('atan2', Math.atan2),
    hypot: fn2('hypot', Math.hypot),
    pow: fn2('pow', Math.pow),
    copysign: fn2('copysign', (x, y) => (y < 0 ? -Math.abs(x) : Math.abs(x))),
  };
}

const MATH_MODULE = makeMathModule();

function createBuiltins(logs: string[], onPrint?: (line: string) => void): Env {
  const env = new Map<string, PyValue>();
  const wrap = (name: string, call: (args: PyValue[], kwargs: Record<string, PyValue>) => PyValue): PyCallable => ({
    __pyCallable: true,
    name,
    call,
  });

  env.set('abs', wrap('abs', ([a]) => (typeof a === 'number' ? Math.abs(a) : 0)));
  env.set('int', wrap('int', ([a]) => (typeof a === 'number' ? Math.trunc(a) : typeof a === 'boolean' ? (a ? 1 : 0) : parseInt(String(a), 10) || 0)));
  env.set('float', wrap('float', ([a]) => (typeof a === 'number' ? a : typeof a === 'boolean' ? (a ? 1 : 0) : parseFloat(String(a)))));
  env.set('str', wrap('str', ([a = '']) => pyRepr(a)));
  env.set('bool', wrap('bool', ([a]) => pyTruthy(a ?? false)));
  env.set('len', wrap('len', ([a]) => (Array.isArray(a) || typeof a === 'string' ? a.length : isPyDict(a) ? Object.keys(a).length : 0)));
  env.set('min', wrap('min', (args) => {
    const arr = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    return Math.min(...(arr as number[]));
  }));
  env.set('max', wrap('max', (args) => {
    const arr = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    return Math.max(...(arr as number[]));
  }));
  env.set('sum', wrap('sum', ([arr, start = 0]) => {
    if (!Array.isArray(arr)) throw new Error('TypeError: sum() expects a list/tuple');
    return arr.reduce<number>((acc, x) => acc + Number(x ?? 0), Number(start));
  }));
  env.set('round', wrap('round', ([val, digits = 0]) => {
    const factor = 10 ** Number(digits || 0);
    return Math.round(Number(val) * factor) / factor;
  }));
  env.set('range', wrap('range', (args) => {
    let start = 0, stop = 0, step = 1;
    if (args.length === 1) stop = Number(args[0]);
    else if (args.length >= 2) {
      start = Number(args[0]);
      stop = Number(args[1]);
      if (args.length >= 3) step = Number(args[2]);
    }
    if (step === 0) throw new Error('ValueError: range() arg 3 must not be zero');
    const out: number[] = [];
    for (let i = start; step > 0 ? i < stop : i > stop; i += step) {
      out.push(i);
      if (out.length > 5000) throw new Error('RuntimeError: range() exceeded max length (5000)');
    }
    return out;
  }));
  env.set('enumerate', wrap('enumerate', ([iter, start = 0]) => {
    if (!Array.isArray(iter)) throw new Error('TypeError: enumerate() expects a sequence');
    return iter.map((v, idx) => [Number(start) + idx, v]);
  }));
  env.set('zip', wrap('zip', (args) => {
    if (args.length === 0) return [];
    const arrays = args.map((a) => (Array.isArray(a) ? a : []));
    const minLen = Math.min(...arrays.map((a) => a.length));
    const out: PyValue[] = [];
    for (let i = 0; i < minLen; i++) out.push(arrays.map((a) => a[i]));
    return out;
  }));
  env.set('any', wrap('any', ([iter]) => (Array.isArray(iter) ? iter.some(pyTruthy) : false)));
  env.set('all', wrap('all', ([iter]) => (Array.isArray(iter) ? iter.every(pyTruthy) : true)));
  env.set('sorted', wrap('sorted', ([iter], kwargs) => {
    if (!Array.isArray(iter)) throw new Error('TypeError: sorted() expects a list');
    const rev = Boolean(kwargs.reverse);
    return [...iter].sort((a, b) => (rev ? Number(b) - Number(a) : Number(a) - Number(b)));
  }));
  env.set('list', wrap('list', ([iter]) => (Array.isArray(iter) ? [...iter] : typeof iter === 'string' ? iter.split('') : [])));
  env.set('dict', wrap('dict', () => ({})));
  env.set('print', wrap('print', (args) => {
    const line = args.map((a) => pyRepr(a)).join(' ');
    if (logs.length < 120) logs.push(line);
    onPrint?.(line);
    return null;
  }));
  env.set('math', MATH_MODULE);
  return env;
}

export interface CompiledProgram {
  ast: Stmt[];
}

export interface PythonVmContext {
  globalEnv: Env;
  robotStateDict: Record<string, PyValue>;
  logs: string[];
  computeFn: PyCallable;
  resetSteps: () => void;
}

export function compilePythonProgram(source: string): {
  program: CompiledProgram | null;
  error: string | null;
} {
  try {
    const toks = tokenizePython(source);
    const ast = new Parser(toks).parseProgram();
    return { program: { ast }, error: null };
  } catch (err) {
    return {
      program: null,
      error: err instanceof Error ? err.message : 'Syntax error in Python code.',
    };
  }
}

class Interpreter {
  private steps = 0;
  private readonly maxStepsPerCall = 12000;

  constructor(private readonly globalEnv: Env) {}

  resetSteps() {
    this.steps = 0;
  }

  private tick(line: number) {
    this.steps += 1;
    if (this.steps > this.maxStepsPerCall) {
      throw new Error(`TimeoutError near line ${line}: loop exceeded step budget (${this.maxStepsPerCall} ops/frame)`);
    }
  }

  private lookup(name: string, env: Env, line: number): PyValue {
    if (env.has(name)) return env.get(name)!;
    if (this.globalEnv.has(name)) return this.globalEnv.get(name)!;
    throw new Error(`NameError at line ${line}: name '${name}' is not defined`);
  }

  private assignTarget(target: Target, val: PyValue, env: Env, line: number) {
    if (target.kind === 'var') {
      env.set(target.name, val);
      return;
    }
    if (target.kind === 'index') {
      const container = this.evalExpr(target.obj, env);
      const idx = this.evalExpr(target.idx, env);
      if (Array.isArray(container) && typeof idx === 'number') {
        const i = idx < 0 ? container.length + idx : idx;
        if (i < 0 || i >= container.length) throw new Error(`IndexError at line ${line}`);
        container[i] = val;
        return;
      }
      if (isPyDict(container)) {
        container[String(idx)] = val;
        return;
      }
      throw new Error(`TypeError at line ${line}: target does not support item assignment`);
    }
    if (target.kind === 'tuple') {
      if (!Array.isArray(val) || val.length !== target.items.length) {
        throw new Error(`ValueError at line ${line}: cannot unpack into ${target.items.length} variables`);
      }
      target.items.forEach((sub, idx) => this.assignTarget(sub, val[idx], env, line));
    }
  }

  private evalFString(raw: string, env: Env, line: number): string {
    return raw.replace(/\{([^}]+)\}/g, (_, inner: string) => {
      const colonIdx = inner.indexOf(':');
      const exprText = (colonIdx >= 0 ? inner.slice(0, colonIdx) : inner).trim();
      const fmtSpec = colonIdx >= 0 ? inner.slice(colonIdx + 1).trim() : '';
      const toks = tokenizePython(exprText);
      const expr = new Parser(toks).parseExpr();
      const val = this.evalExpr(expr, env);
      if (fmtSpec && typeof val === 'number') {
        const m = /^\.?(\d+)f$/.exec(fmtSpec);
        if (m) return val.toFixed(Number(m[1]));
      }
      if (typeof val === 'number' && Number.isNaN(val)) return 'nan';
      return pyRepr(val ?? `line ${line}`);
    });
  }

  execBlock(stmts: Stmt[], env: Env): void {
    for (const stmt of stmts) {
      this.execStmt(stmt, env);
    }
  }

  execStmt(stmt: Stmt, env: Env): void {
    this.tick(stmt.line);
    switch (stmt.kind) {
      case 'pass':
        return;
      case 'break':
        throw new BreakSignal();
      case 'continue':
        throw new ContinueSignal();
      case 'return':
        throw new ReturnSignal(stmt.val ? this.evalExpr(stmt.val, env) : null);
      case 'expr':
        this.evalExpr(stmt.expr, env);
        return;
      case 'import': {
        if (stmt.module !== 'math') {
          throw new Error(`ImportError at line ${stmt.line}: module '${stmt.module}' is not available (use math or built-in Python)`);
        }
        if (stmt.items) {
          for (const item of stmt.items) {
            if (!(item in MATH_MODULE)) {
              throw new Error(`ImportError at line ${stmt.line}: cannot import '${item}' from math`);
            }
            env.set(item, MATH_MODULE[item]);
          }
        } else {
          env.set(stmt.alias, MATH_MODULE);
        }
        return;
      }
      case 'assign': {
        const val = this.evalExpr(stmt.val, env);
        this.assignTarget(stmt.target, val, env, stmt.line);
        return;
      }
      case 'augassign': {
        const rhs = this.evalExpr(stmt.val, env);
        let cur: PyValue = null;
        if (stmt.target.kind === 'var') {
          cur = this.lookup(stmt.target.name, env, stmt.line);
        } else if (stmt.target.kind === 'index') {
          cur = this.evalIndex(this.evalExpr(stmt.target.obj, env), this.evalExpr(stmt.target.idx, env), stmt.line);
        }
        const nextVal = this.applyBinOp(stmt.op, cur, rhs, stmt.line);
        this.assignTarget(stmt.target, nextVal, env, stmt.line);
        return;
      }
      case 'if': {
        for (const br of stmt.branches) {
          if (pyTruthy(this.evalExpr(br.cond, env))) {
            this.execBlock(br.body, env);
            return;
          }
        }
        if (stmt.elseBody.length > 0) this.execBlock(stmt.elseBody, env);
        return;
      }
      case 'for': {
        const seq = this.evalExpr(stmt.iter, env);
        if (!Array.isArray(seq) && typeof seq !== 'string') {
          throw new Error(`TypeError at line ${stmt.line}: object is not iterable`);
        }
        const items: PyValue[] = Array.isArray(seq) ? seq : seq.split('');
        for (const item of items) {
          this.tick(stmt.line);
          this.assignTarget(stmt.target, item, env, stmt.line);
          try {
            this.execBlock(stmt.body, env);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }
      case 'while': {
        while (pyTruthy(this.evalExpr(stmt.cond, env))) {
          this.tick(stmt.line);
          try {
            this.execBlock(stmt.body, env);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }
      case 'def': {
        const defDefaults = stmt.params.map((p) => (p.defVal ? this.evalExpr(p.defVal, env) : undefined));
        const fn: PyCallable = {
          __pyCallable: true,
          name: stmt.name,
          call: (args, kwargs) => {
            const localEnv: Env = new Map();
            // Copy local outer closure vars softly while falling back to globalEnv on lookup
            for (let idx = 0; idx < stmt.params.length; idx++) {
              const p = stmt.params[idx];
              if (idx < args.length) {
                localEnv.set(p.name, args[idx]);
              } else if (p.name in kwargs) {
                localEnv.set(p.name, kwargs[p.name]);
              } else if (defDefaults[idx] !== undefined) {
                localEnv.set(p.name, defDefaults[idx]!);
              } else {
                throw new Error(`TypeError: ${stmt.name}() missing argument '${p.name}'`);
              }
            }
            try {
              this.execBlock(stmt.body, localEnv);
            } catch (sig) {
              if (sig instanceof ReturnSignal) return sig.value;
              throw sig;
            }
            return null;
          },
        };
        env.set(stmt.name, fn);
      }
    }
  }

  private evalIndex(container: PyValue, idx: PyValue, line: number): PyValue {
    if (Array.isArray(container) || typeof container === 'string') {
      if (typeof idx !== 'number') throw new Error(`TypeError at line ${line}: index must be integer`);
      const i = idx < 0 ? container.length + idx : Math.trunc(idx);
      if (i < 0 || i >= container.length) throw new Error(`IndexError at line ${line}`);
      return container[i];
    }
    if (isPyDict(container)) {
      const k = String(idx);
      if (!(k in container)) throw new Error(`KeyError at line ${line}: '${k}'`);
      return container[k];
    }
    throw new Error(`TypeError at line ${line}: object is not subscriptable`);
  }

  private applyBinOp(op: string, a: PyValue, b: PyValue, line: number): PyValue {
    if (op === '+') {
      if (typeof a === 'number' && typeof b === 'number') return a + b;
      if (typeof a === 'string' && typeof b === 'string') return a + b;
      if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
    }
    if (op === '*') {
      if (typeof a === 'number' && typeof b === 'number') return a * b;
      if (Array.isArray(a) && typeof b === 'number') {
        const out: PyValue[] = [];
        for (let i = 0; i < Math.min(500, b); i++) out.push(...a);
        return out;
      }
      if (typeof a === 'string' && typeof b === 'number') return a.repeat(Math.max(0, Math.min(500, b)));
    }
    if (typeof a === 'number' && typeof b === 'number') {
      if (op === '-') return a - b;
      if (op === '**') return a ** b;
      if (op === '/' || op === '//' || op === '%') {
        if (b === 0) throw new Error(`ZeroDivisionError at line ${line}: division by zero`);
        if (op === '/') return a / b;
        if (op === '//') return Math.floor(a / b);
        return ((a % b) + b) % b;
      }
    }
    throw new Error(`TypeError at line ${line}: unsupported operand types for "${op}"`);
  }

  evalExpr(expr: Expr, env: Env): PyValue {
    this.tick(expr.line);
    switch (expr.kind) {
      case 'num':
      case 'str':
      case 'bool':
        return expr.val;
      case 'none':
        return null;
      case 'var':
        return this.lookup(expr.name, env, expr.line);
      case 'fstr':
        return this.evalFString(expr.raw, env, expr.line);
      case 'list':
      case 'tuple':
        return expr.items.map((it) => this.evalExpr(it, env));
      case 'dict': {
        const out: Record<string, PyValue> = {};
        for (const e of expr.entries) {
          out[String(this.evalExpr(e.k, env))] = this.evalExpr(e.v, env);
        }
        return out;
      }
      case 'unary': {
        const v = this.evalExpr(expr.expr, env);
        if (expr.op === 'not') return !pyTruthy(v);
        if (expr.op === '-') return -Number(v);
        return +Number(v);
      }
      case 'ternary':
        return pyTruthy(this.evalExpr(expr.cond, env))
          ? this.evalExpr(expr.ifTrue, env)
          : this.evalExpr(expr.ifFalse, env);
      case 'bin': {
        if (expr.op === 'and') {
          const l = this.evalExpr(expr.left, env);
          return pyTruthy(l) ? this.evalExpr(expr.right, env) : l;
        }
        if (expr.op === 'or') {
          const l = this.evalExpr(expr.left, env);
          return pyTruthy(l) ? l : this.evalExpr(expr.right, env);
        }
        return this.applyBinOp(expr.op, this.evalExpr(expr.left, env), this.evalExpr(expr.right, env), expr.line);
      }
      case 'cmp': {
        let left = this.evalExpr(expr.exprs[0], env);
        for (let i = 0; i < expr.ops.length; i++) {
          const right = this.evalExpr(expr.exprs[i + 1], env);
          const op = expr.ops[i];
          let ok = false;
          if (op === '==') ok = pyEqual(left, right);
          else if (op === '!=') ok = !pyEqual(left, right);
          else if (op === '<') ok = Number(left) < Number(right);
          else if (op === '<=') ok = Number(left) <= Number(right);
          else if (op === '>') ok = Number(left) > Number(right);
          else if (op === '>=') ok = Number(left) >= Number(right);
          else if (op === 'is') ok = left === right;
          else if (op === 'is not') ok = left !== right;
          else if (op === 'in' || op === 'not in') {
            const found = Array.isArray(right)
              ? right.some((item) => pyEqual(left, item))
              : isPyDict(right)
                ? String(left) in right
                : typeof right === 'string'
                  ? right.includes(String(left))
                  : false;
            ok = op === 'in' ? found : !found;
          }
          if (!ok) return false;
          left = right;
        }
        return true;
      }
      case 'index':
        return this.evalIndex(this.evalExpr(expr.obj, env), this.evalExpr(expr.idx, env), expr.line);
      case 'slice': {
        const seq = this.evalExpr(expr.obj, env);
        if (!Array.isArray(seq) && typeof seq !== 'string') {
          throw new Error(`TypeError at line ${expr.line}: object is not sliceable`);
        }
        const len = seq.length;
        const step = expr.step ? Number(this.evalExpr(expr.step, env)) : 1;
        if (step === 0) throw new Error(`ValueError at line ${expr.line}: slice step cannot be zero`);
        const norm = (val: number, def: number) => {
          const v = Number.isFinite(val) ? val : def;
          return v < 0 ? Math.max(0, len + v) : Math.min(len, v);
        };
        const start = expr.start
          ? norm(Number(this.evalExpr(expr.start, env)), 0)
          : step > 0
            ? 0
            : len - 1;
        const stop = expr.stop
          ? norm(Number(this.evalExpr(expr.stop, env)), len)
          : step > 0
            ? len
            : -1;
        if (Array.isArray(seq)) {
          const out: PyValue[] = [];
          for (let i = start; step > 0 ? i < stop : i > stop; i += step) out.push(seq[i]);
          return out;
        }
        let out = '';
        for (let i = start; step > 0 ? i < stop : i > stop; i += step) out += seq[i];
        return out;
      }
      case 'attr': {
        const obj = this.evalExpr(expr.obj, env);
        if (isPyDict(obj)) {
          if (expr.attr === 'get') {
            return {
              __pyCallable: true,
              name: 'dict.get',
              call: ([k, defVal = null]) => {
                const key = String(k);
                return key in obj ? obj[key] : defVal;
              },
            };
          }
          if (expr.attr === 'keys') {
            return { __pyCallable: true, name: 'dict.keys', call: () => Object.keys(obj) };
          }
          if (expr.attr in obj) return obj[expr.attr];
          throw new Error(`AttributeError at line ${expr.line}: object has no attribute '${expr.attr}'`);
        }
        if (Array.isArray(obj)) {
          if (expr.attr === 'append') {
            return {
              __pyCallable: true,
              name: 'list.append',
              call: ([item]) => {
                obj.push(item ?? null);
                return null;
              },
            };
          }
          if (expr.attr === 'pop') {
            return {
              __pyCallable: true,
              name: 'list.pop',
              call: () => (obj.length > 0 ? obj.pop()! : null),
            };
          }
          if (expr.attr === 'clear') {
            return {
              __pyCallable: true,
              name: 'list.clear',
              call: () => {
                obj.length = 0;
                return null;
              },
            };
          }
        }
        throw new Error(`AttributeError at line ${expr.line}: object has no attribute '${expr.attr}'`);
      }
      case 'call': {
        const fn = this.evalExpr(expr.fn, env);
        if (!isPyCallable(fn)) {
          throw new Error(`TypeError at line ${expr.line}: object is not callable`);
        }
        const args = expr.args.map((a) => this.evalExpr(a, env));
        const kwargs: Record<string, PyValue> = {};
        for (const kw of expr.kwargs) kwargs[kw.name] = this.evalExpr(kw.val, env);
        return fn.call(args, kwargs);
      }
    }
  }
}

export function createPythonVmState(
  program: CompiledProgram,
  onPrint?: (line: string) => void
): { ctx: PythonVmContext | null; error: string | null } {
  const logs: string[] = [];
  const globalEnv = createBuiltins(logs, onPrint);
  const interp = new Interpreter(globalEnv);
  try {
    interp.execBlock(program.ast, globalEnv);
  } catch (err) {
    return {
      ctx: null,
      error: err instanceof Error ? err.message : 'Runtime error initializing Python code.',
    };
  }

  const fn = globalEnv.get('compute_wheels');
  if (!fn || !isPyCallable(fn)) {
    return {
      ctx: null,
      error: 'Missing required function: def compute_wheels(sensors, dt, state):',
    };
  }

  return {
    ctx: {
      globalEnv,
      robotStateDict: {},
      logs,
      computeFn: fn,
      resetSteps: () => interp.resetSteps(),
    },
    error: null,
  };
}

export function callComputeWheels(
  ctx: PythonVmContext,
  sensors: number[],
  dt: number
): { left: number; right: number; error: string | null } {
  ctx.resetSteps();
  try {
    const res = ctx.computeFn.call([sensors, dt, ctx.robotStateDict], {});
    if (!Array.isArray(res) || res.length < 2) {
      return {
        left: 0,
        right: 0,
        error: 'compute_wheels() must return a tuple/list of 2 numbers: (left_speed, right_speed)',
      };
    }
    const left = Number(res[0]);
    const right = Number(res[1]);
    if (!Number.isFinite(left) || !Number.isFinite(right)) {
      return {
        left: 0,
        right: 0,
        error: 'compute_wheels() returned NaN or Infinity wheel speeds.',
      };
    }
    return { left, right, error: null };
  } catch (err) {
    return {
      left: 0,
      right: 0,
      error: err instanceof Error ? err.message : 'Runtime error in compute_wheels().',
    };
  }
}
