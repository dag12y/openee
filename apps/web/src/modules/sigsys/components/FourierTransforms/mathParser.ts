/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Safe AST Mathematical Expression Engine (No eval(), No Function())
// Supports continuous variable 't', discrete variable 'n', math functions, conditionals, and constants.

export type TokenType =
  | 'NUMBER'
  | 'IDENT'
  | 'OPERATOR'
  | 'LPAREN'
  | 'RPAREN'
  | 'COMMA'
  | 'QUESTION'
  | 'COLON'
  | 'EOF';

export interface Token {
  type: TokenType;
  value: string;
  pos: number;
}

export interface ASTNode {
  type:
    | 'Number'
    | 'Variable'
    | 'UnaryOp'
    | 'BinaryOp'
    | 'FunctionCall'
    | 'Conditional';
  value?: number | string;
  operator?: string;
  left?: ASTNode;
  right?: ASTNode;
  args?: ASTNode[];
  test?: ASTNode;
  consequent?: ASTNode;
  alternate?: ASTNode;
}

export class MathParseError extends Error {
  constructor(message: string, public pos: number) {
    super(message);
    this.name = 'MathParseError';
  }
}

// Tokenize mathematical expression
export function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i]!;

    // Skip whitespace
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Number literal (supports integers, decimals, and scientific notation e.g. 1e-3)
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < len && /[0-9]/.test(input[i + 1]!))) {
      const start = i;
      let hasDot = ch === '.';
      i++;
      while (i < len && /[0-9]/.test(input[i]!)) {
        i++;
      }
      if (!hasDot && i < len && input[i]! === '.') {
        hasDot = true;
        i++;
        while (i < len && /[0-9]/.test(input[i]!)) {
          i++;
        }
      }
      if (i < len && (input[i]! === 'e' || input[i]! === 'E')) {
        const ePos = i;
        i++;
        if (i < len && (input[i] === '+' || input[i] === '-')) {
          i++;
        }
        if (i < len && /[0-9]/.test(input[i]!)) {
          while (i < len && /[0-9]/.test(input[i]!)) {
            i++;
          }
        } else {
          i = ePos; // rollback if invalid exp
        }
      }
      tokens.push({ type: 'NUMBER', value: input.slice(start, i), pos: start });
      continue;
    }

    // Identifiers (functions, constants, variables)
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < len && /[a-zA-Z0-9_]/.test(input[i]!)) {
        i++;
      }
      tokens.push({ type: 'IDENT', value: input.slice(start, i), pos: start });
      continue;
    }

    // Parentheses
    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(', pos: i++ });
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')', pos: i++ });
      continue;
    }

    // Separators & Conditionals
    if (ch === ',') {
      tokens.push({ type: 'COMMA', value: ',', pos: i++ });
      continue;
    }
    if (ch === '?') {
      tokens.push({ type: 'QUESTION', value: '?', pos: i++ });
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'COLON', value: ':', pos: i++ });
      continue;
    }

    // Multi-character operators: >=, <=, ==, !=, **, &&, ||
    if (ch === '*' && i + 1 < len && input[i + 1] === '*') {
      tokens.push({ type: 'OPERATOR', value: '^', pos: i });
      i += 2;
      continue;
    }
    if (
      (ch === '>' || ch === '<' || ch === '=' || ch === '!') &&
      i + 1 < len &&
      input[i + 1] === '='
    ) {
      tokens.push({ type: 'OPERATOR', value: input.slice(i, i + 2), pos: i });
      i += 2;
      continue;
    }
    if (ch === '&' && i + 1 < len && input[i + 1] === '&') {
      tokens.push({ type: 'OPERATOR', value: '&&', pos: i });
      i += 2;
      continue;
    }
    if (ch === '|' && i + 1 < len && input[i + 1] === '|') {
      tokens.push({ type: 'OPERATOR', value: '||', pos: i });
      i += 2;
      continue;
    }

    // Single-char operators: +, -, *, /, ^, %, <, >
    if (['+', '-', '*', '/', '^', '%', '<', '>'].includes(ch)) {
      tokens.push({ type: 'OPERATOR', value: ch!, pos: i++ });
      continue;
    }

    throw new MathParseError(`Unexpected character '${ch}'`, i);
  }

  tokens.push({ type: 'EOF', value: '', pos: len });
  return tokens;
}

// Recursive-descent parser for safe AST creation
export class MathParser {
  private tokens: Token[] = [];
  private current = 0;

  constructor(private input: string) {
    this.tokens = tokenize(input);
  }

  private peek(): Token {
    return this.tokens[this.current] || { type: 'EOF', value: '', pos: this.input.length };
  }

  private previous(): Token {
    return this.tokens[this.current - 1]!;
  }

  private isAtEnd(): boolean {
    return this.peek().type === 'EOF';
  }

  private advance(): Token {
    if (!this.isAtEnd()) this.current++;
    return this.previous();
  }

  private check(type: TokenType, val?: string): boolean {
    if (this.isAtEnd()) return false;
    const token = this.peek();
    if (token.type !== type) return false;
    if (val !== undefined && token.value !== val) return false;
    return true;
  }

  private match(...expected: string[]): boolean {
    for (const exp of expected) {
      if (this.check('OPERATOR', exp)) {
        this.advance();
        return true;
      }
    }
    return false;
  }

  public parse(): ASTNode {
    if (this.isAtEnd()) {
      throw new MathParseError('Empty expression', 0);
    }
    const expr = this.conditional();
    if (!this.isAtEnd()) {
      const tok = this.peek();
      throw new MathParseError(`Unexpected token '${tok.value}'`, tok.pos);
    }
    return expr;
  }

  // Ternary: expr ? consequent : alternate
  private conditional(): ASTNode {
    let expr = this.logicalOr();

    if (this.check('QUESTION')) {
      this.advance();
      const consequent = this.conditional();
      if (!this.check('COLON')) {
        throw new MathParseError("Expected ':' in ternary expression", this.peek().pos);
      }
      this.advance();
      const alternate = this.conditional();
      expr = {
        type: 'Conditional',
        test: expr,
        consequent,
        alternate,
      };
    }

    return expr;
  }

  private logicalOr(): ASTNode {
    let expr = this.logicalAnd();
    while (this.match('||')) {
      const operator = this.previous().value;
      const right = this.logicalAnd();
      expr = { type: 'BinaryOp', operator, left: expr, right };
    }
    return expr;
  }

  private logicalAnd(): ASTNode {
    let expr = this.comparison();
    while (this.match('&&')) {
      const operator = this.previous().value;
      const right = this.comparison();
      expr = { type: 'BinaryOp', operator, left: expr, right };
    }
    return expr;
  }

  private comparison(): ASTNode {
    let expr = this.term();
    while (this.match('<', '<=', '>', '>=', '==', '!=')) {
      const operator = this.previous().value;
      const right = this.term();
      expr = { type: 'BinaryOp', operator, left: expr, right };
    }
    return expr;
  }

  private term(): ASTNode {
    let expr = this.factor();
    while (this.match('+', '-')) {
      const operator = this.previous().value;
      const right = this.factor();
      expr = { type: 'BinaryOp', operator, left: expr, right };
    }
    return expr;
  }

  private factor(): ASTNode {
    let expr = this.exponent();

    // Support implicit multiplication e.g. "2t", "2sin(t)", "(t+1)(t-1)"
    while (true) {
      if (this.match('*', '/', '%')) {
        const operator = this.previous().value;
        const right = this.exponent();
        expr = { type: 'BinaryOp', operator, left: expr, right };
      } else if (
        this.check('LPAREN') ||
        this.check('IDENT') ||
        (this.check('NUMBER') && this.previous().type !== 'NUMBER')
      ) {
        // Implicit multiplication
        const right = this.exponent();
        expr = { type: 'BinaryOp', operator: '*', left: expr, right };
      } else {
        break;
      }
    }

    return expr;
  }

  private exponent(): ASTNode {
    let expr = this.unary();
    if (this.match('^')) {
      const operator = this.previous().value;
      const right = this.exponent(); // right-associative
      expr = { type: 'BinaryOp', operator, left: expr, right };
    }
    return expr;
  }

  private unary(): ASTNode {
    if (this.match('+', '-')) {
      const operator = this.previous().value;
      const right = this.unary();
      return { type: 'UnaryOp', operator, right };
    }
    return this.primary();
  }

  private primary(): ASTNode {
    if (this.check('NUMBER')) {
      const tok = this.advance();
      return { type: 'Number', value: parseFloat(tok.value) };
    }

    if (this.check('IDENT')) {
      const tok = this.advance();
      const ident = tok.value;

      // Check if function call
      if (this.check('LPAREN')) {
        this.advance(); // consume '('
        const args: ASTNode[] = [];
        if (!this.check('RPAREN')) {
          do {
            args.push(this.conditional());
            if (this.check('COMMA')) {
              this.advance();
            } else {
              break;
            }
          } while (!this.isAtEnd());
        }
        if (!this.check('RPAREN')) {
          throw new MathParseError(`Expected ')' after arguments for function '${ident}'`, this.peek().pos);
        }
        this.advance(); // consume ')'
        return { type: 'FunctionCall', value: ident.toLowerCase(), args };
      }

      // Variable or Named Constant
      const lower = ident.toLowerCase();
      if (lower === 'pi') return { type: 'Number', value: Math.PI };
      if (lower === 'e') return { type: 'Number', value: Math.E };

      return { type: 'Variable', value: lower };
    }

    if (this.check('LPAREN')) {
      this.advance();
      const expr = this.conditional();
      if (!this.check('RPAREN')) {
        throw new MathParseError("Expected closing ')'", this.peek().pos);
      }
      this.advance();
      return expr;
    }

    const tok = this.peek();
    throw new MathParseError(`Unexpected syntax at '${tok.value || 'end of line'}'`, tok.pos);
  }
}

// Built-in safe function implementations
const BUILTIN_FUNCS: Record<string, (...args: number[]) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sech: (x: number) => 1 / Math.cosh(x),
  csch: (x: number) => (Math.abs(x) < 1e-12 ? 0 : 1 / Math.sinh(x)),
  coth: (x: number) => (Math.abs(x) < 1e-12 ? 0 : 1 / Math.tanh(x)),
  exp: Math.exp,
  log: Math.log,
  ln: Math.log,
  log10: Math.log10,
  log2: Math.log2,
  sqrt: (x: number) => (x < 0 ? 0 : Math.sqrt(x)),
  abs: Math.abs,
  sign: Math.sign,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  min: Math.min,
  max: Math.max,

  // Signals and systems primitives
  sinc: (x: number) => {
    if (Math.abs(x) < 1e-12) return 1.0;
    const px = Math.PI * x;
    return Math.sin(px) / px;
  },
  step: (x: number) => (x >= 0 ? 1 : 0),
  u: (x: number) => (x >= 0 ? 1 : 0),
  heaviside: (x: number) => (x >= 0 ? 1 : 0),
  rect: (x: number) => (Math.abs(x) <= 0.5 ? 1 : 0),
  tri: (x: number) => (Math.abs(x) <= 1 ? 1 - Math.abs(x) : 0),
  triangle: (x: number) => (Math.abs(x) <= 1 ? 1 - Math.abs(x) : 0),
  saw: (t: number) => 2 * (t - Math.floor(t + 0.5)),
  sawtooth: (t: number) => 2 * (t - Math.floor(t + 0.5)),
  square: (t: number) => (Math.sin(2 * Math.PI * t) >= 0 ? 1 : -1),
  ramp: (t: number) => (t >= 0 ? t : 0),
  sgn: (x: number) => (x > 0 ? 1 : x < 0 ? -1 : 0),
  gaussian: (t: number) => Math.exp(-t * t),
  impulse: (x: number) => (Math.abs(x) < 0.04 ? 25 : 0), // normalized narrow pulse
  delta: (x: number) => (Math.abs(x) < 0.04 ? 25 : 0),
};

// Safe AST Evaluator
export function evaluateAST(
  node: ASTNode,
  vars: Record<string, number>,
  depth = 0
): number {
  if (depth > 80) {
    throw new Error('Call stack depth limit exceeded during expression evaluation');
  }

  switch (node.type) {
    case 'Number':
      return Number(node.value) || 0;

    case 'Variable': {
      const varName = String(node.value);
      if (varName in vars) {
        return vars[varName]!;
      }
      // Common aliases
      if (varName === 't' && 'time' in vars) return vars.time;
      if (varName === 'n' && 'k' in vars) return vars.k;
      if (varName === 'w' || varName === 'omega') return vars.w || 0;
      return 0; // default undefined variable to 0
    }

    case 'UnaryOp': {
      const r = evaluateAST(node.right!, vars, depth + 1);
      if (node.operator === '-') return -r;
      if (node.operator === '+') return +r;
      return r;
    }

    case 'BinaryOp': {
      const l = evaluateAST(node.left!, vars, depth + 1);
      const r = evaluateAST(node.right!, vars, depth + 1);
      switch (node.operator) {
        case '+':
          return l + r;
        case '-':
          return l - r;
        case '*':
          return l * r;
        case '/':
          return Math.abs(r) < 1e-14 ? (l >= 0 ? 1e6 : -1e6) : l / r;
        case '^':
          return Math.pow(l, r);
        case '%':
          return l % r;
        case '<':
          return l < r ? 1 : 0;
        case '<=':
          return l <= r ? 1 : 0;
        case '>':
          return l > r ? 1 : 0;
        case '>=':
          return l >= r ? 1 : 0;
        case '==':
          return Math.abs(l - r) < 1e-9 ? 1 : 0;
        case '!=':
          return Math.abs(l - r) >= 1e-9 ? 1 : 0;
        case '&&':
          return l !== 0 && r !== 0 ? 1 : 0;
        case '||':
          return l !== 0 || r !== 0 ? 1 : 0;
        default:
          return 0;
      }
    }

    case 'FunctionCall': {
      const fnName = String(node.value);
      const fn = BUILTIN_FUNCS[fnName];
      if (!fn) {
        throw new Error(`Unknown mathematical function '${fnName}'`);
      }
      const evalArgs = (node.args || []).map((arg) =>
        evaluateAST(arg, vars, depth + 1)
      );
      const res = fn(...evalArgs);
      return Number.isFinite(res) ? res : 0;
    }

    case 'Conditional': {
      const test = evaluateAST(node.test!, vars, depth + 1);
      if (test !== 0) {
        return evaluateAST(node.consequent!, vars, depth + 1);
      } else {
        return evaluateAST(node.alternate!, vars, depth + 1);
      }
    }

    default:
      return 0;
  }
}

export interface CompiledFunction {
  valid: boolean;
  error?: string;
  evalAt: (vars: Record<string, number>) => number;
  ast?: ASTNode;
}

export function convertPiecewiseBracesToTernary(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return raw;
  const inner = trimmed.slice(1, -1).trim();
  if (!inner) return '0';
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]!;
    if (ch === '(' || ch === '{') depth++;
    else if (ch === ')' || ch === '}') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());

  let result = '0';
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i]!;
    const colonIdx = part.indexOf(':');
    if (colonIdx < 0) {
      result = part.trim() || result;
    } else {
      const cond = part.slice(0, colonIdx).trim();
      const expr = part.slice(colonIdx + 1).trim();
      const mDouble = cond.match(/^(-?\d+(?:\.\d+)?)\s*(<=?)\s*([a-zA-Z])\s*(<=?)\s*(-?\d+(?:\.\d+)?)$/);
      if (mDouble) {
        const [, a, op1, v, op2, b] = mDouble;
        const test = `(${v} ${op1 === '<=' ? '>=' : '>'} ${a} && ${v} ${op2} ${b})`;
        result = `(${test} ? (${expr}) : (${result}))`;
      } else {
        result = `((${cond}) ? (${expr}) : (${result}))`;
      }
    }
  }
  return result;
}

// Compile a user string into a fast safe evaluator
export function compileMathExpression(exprStr: string): CompiledFunction {
  const normalized = convertPiecewiseBracesToTernary(exprStr);
  const trimmed = normalized.trim();
  if (!trimmed) {
    return {
      valid: false,
      error: 'Please enter a mathematical expression',
      evalAt: () => 0,
    };
  }

  try {
    const parser = new MathParser(trimmed);
    const ast = parser.parse();

    // Quick test evaluation with default variables
    evaluateAST(ast, { t: 0, n: 0, w: 0 });

    return {
      valid: true,
      ast,
      evalAt: (vars: Record<string, number>) => {
        try {
          const val = evaluateAST(ast, vars);
          return Number.isFinite(val) ? val : 0;
        } catch {
          return 0;
        }
      },
    };
  } catch (err: unknown) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid mathematical expression',
      evalAt: () => 0,
    };
  }
}

// Converts plain math string into clean formatted LaTeX for real-time visualization
export function expressionToLatex(expr: string, variable: string = 't'): string {
  if (!expr || !expr.trim()) return `x(${variable})`;

  let s = expr.trim();

  // Handle common piecewise/ternary expressions
  if (s.includes('?') && s.includes(':')) {
    const parts = s.split('?');
    const condition = parts[0]!.trim();
    const rest = parts[1]!.split(':');
    const branch1 = rest[0]!.trim();
    const branch2 = rest.slice(1).join(':').trim();
    return `\\begin{cases} ${expressionToLatex(branch1, variable)} & \\text{if } ${condition.replace(/<=/g, '\\le ').replace(/>=/g, '\\ge ').replace(/!=/g, '\\ne ').replace(/pi/gi, '\\pi')} \\\\ ${expressionToLatex(branch2, variable)} & \\text{otherwise} \\end{cases}`;
  }

  // Pre-clean standard multiplications
  s = s.replace(/\s+/g, ' ');

  // Exp / power
  s = s.replace(/exp\(([^()]+)\)/g, 'e^{$1}');

  // Trig and special functions
  s = s.replace(/\bsin\b/g, '\\sin');
  s = s.replace(/\bcos\b/g, '\\cos');
  s = s.replace(/\btan\b/g, '\\tan');
  s = s.replace(/\bsinc\b/g, '\\operatorname{sinc}');
  s = s.replace(/\brect\b/g, '\\operatorname{rect}');
  s = s.replace(/\btri\b/g, '\\operatorname{tri}');
  s = s.replace(/\btriangle\b/g, '\\operatorname{tri}');
  s = s.replace(/\bsawtooth\b/g, '\\operatorname{saw}');
  s = s.replace(/\bsaw\b/g, '\\operatorname{saw}');
  s = s.replace(/\bsquare\b/g, '\\operatorname{square}');
  s = s.replace(/\bheaviside\b/g, 'u');
  s = s.replace(/\bstep\b/g, 'u');
  s = s.replace(/\bsgn\b/g, '\\operatorname{sgn}');
  s = s.replace(/\bsign\b/g, '\\operatorname{sgn}');
  s = s.replace(/\bsqrt\(([^()]+)\)/g, '\\sqrt{$1}');
  s = s.replace(/\babs\(([^()]+)\)/g, '|$1|');

  // Constants
  s = s.replace(/\bpi\b/gi, '\\pi');

  // Powers: x^y or x^(y)
  s = s.replace(/\^([0-9a-zA-Z]+)/g, '^{$1}');
  s = s.replace(/\^\(([^()]+)\)/g, '^{$1}');

  // Clean multiplication operators
  s = s.replace(/\s*\*\s*/g, ' \\cdot ');

  return s;
}
