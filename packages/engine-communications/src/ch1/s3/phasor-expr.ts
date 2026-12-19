import type { Complex } from "./calculus.js";

export type ParsedPhasorStatement =
  | Readonly<{
      kind: "assignment";
      name: string;
      referencedVars: readonly string[];
      evaluateScalar: (vars: Readonly<Record<string, number>>) => number;
    }>
  | Readonly<{
      kind: "expression";
      referencedVars: readonly string[];
      evaluate: (t: number, vars: Readonly<Record<string, number>>) => Complex;
    }>;

const RESERVED_CONSTANTS = new Set(["pi", "π", "tau", "τ", "e", "i", "j", "t", "deg"]);

const KNOWN_FUNCTIONS = new Map<string, number>([
  ["exp", 1],
  ["sin", 1],
  ["cos", 1],
  ["tan", 1],
  ["sinh", 1],
  ["cosh", 1],
  ["tanh", 1],
  ["sqrt", 1],
  ["ln", 1],
  ["log", 1],
  ["abs", 1],
  ["arg", 1],
  ["angle", 1],
  ["re", 1],
  ["real", 1],
  ["im", 1],
  ["imag", 1],
  ["conj", 1],
  ["polar", 2],
  ["phasor", 2],
]);

type Token =
  | { type: "num"; value: number; raw: string }
  | { type: "ident"; value: string }
  | { type: "op"; value: "+" | "-" | "*" | "/" | "^" | "∠" }
  | { type: "deg" }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" }
  | { type: "eof" };

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let idx = 0;
  while (idx < input.length) {
    const ch = input[idx]!;
    if (/\s/.test(ch)) {
      idx++;
      continue;
    }
    if (ch === "°") {
      tokens.push({ type: "deg" });
      idx++;
      continue;
    }
    if (ch === "∠" || ch === "@") {
      tokens.push({ type: "op", value: "∠" });
      idx++;
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "^") {
      tokens.push({ type: "op", value: ch });
      idx++;
      continue;
    }
    if (ch === "·" || ch === "×") {
      tokens.push({ type: "op", value: "*" });
      idx++;
      continue;
    }
    if (ch === "−") {
      tokens.push({ type: "op", value: "-" });
      idx++;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen" });
      idx++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      idx++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      idx++;
      continue;
    }
    if (ch === "π" || ch === "τ") {
      tokens.push({ type: "ident", value: ch });
      idx++;
      continue;
    }

    const numMatch = input.slice(idx).match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
    if (numMatch) {
      const value = Number(numMatch[0]);
      if (!Number.isFinite(value)) throw new SyntaxError(`Invalid number "${numMatch[0]}"`);
      tokens.push({ type: "num", value, raw: numMatch[0] });
      idx += numMatch[0].length;
      continue;
    }

    const idMatch = input.slice(idx).match(/^[A-Za-z_][A-Za-z0-9_]*/);
    if (idMatch) {
      tokens.push({ type: "ident", value: idMatch[0] });
      idx += idMatch[0].length;
      continue;
    }

    throw new SyntaxError(`Unexpected character "${ch}"`);
  }
  tokens.push({ type: "eof" });
  return tokens;
}

type EvalNode = (t: number, vars: Readonly<Record<string, number>>) => Complex;

const cAdd = (a: Complex, b: Complex): Complex => ({ re: a.re + b.re, im: a.im + b.im });
const cSub = (a: Complex, b: Complex): Complex => ({ re: a.re - b.re, im: a.im - b.im });
const cMul = (a: Complex, b: Complex): Complex => ({
  re: a.re * b.re - a.im * b.im,
  im: a.re * b.im + a.im * b.re,
});
const cDiv = (a: Complex, b: Complex): Complex => {
  const denom = b.re * b.re + b.im * b.im;
  if (denom === 0) return { re: Number.NaN, im: Number.NaN };
  return {
    re: (a.re * b.re + a.im * b.im) / denom,
    im: (a.im * b.re - a.re * b.im) / denom,
  };
};
const cExp = (z: Complex): Complex => {
  const mag = Math.exp(z.re);
  return { re: mag * Math.cos(z.im), im: mag * Math.sin(z.im) };
};
const cPow = (a: Complex, b: Complex): Complex => {
  if (Math.abs(b.im) < 1e-14 && Number.isInteger(b.re) && b.re >= 0 && b.re <= 16) {
    let res: Complex = { re: 1, im: 0 };
    let base = a;
    let exp = b.re;
    while (exp > 0) {
      if (exp & 1) res = cMul(res, base);
      exp >>= 1;
      if (exp > 0) base = cMul(base, base);
    }
    return res;
  }
  if (a.re === 0 && a.im === 0) {
    return b.re > 0 && Math.abs(b.im) < 1e-14 ? { re: 0, im: 0 } : { re: Number.NaN, im: Number.NaN };
  }
  const r = Math.hypot(a.re, a.im);
  const theta = Math.atan2(a.im, a.re);
  return cExp(cMul(b, { re: Math.log(r), im: theta }));
};

function evalUnaryFn(name: string, z: Complex): Complex {
  switch (name) {
    case "exp":
      return cExp(z);
    case "sin":
      return { re: Math.sin(z.re) * Math.cosh(z.im), im: Math.cos(z.re) * Math.sinh(z.im) };
    case "cos":
      return { re: Math.cos(z.re) * Math.cosh(z.im), im: -Math.sin(z.re) * Math.sinh(z.im) };
    case "tan":
      return cDiv(evalUnaryFn("sin", z), evalUnaryFn("cos", z));
    case "sinh":
      return { re: Math.sinh(z.re) * Math.cos(z.im), im: Math.cosh(z.re) * Math.sin(z.im) };
    case "cosh":
      return { re: Math.cosh(z.re) * Math.cos(z.im), im: Math.sinh(z.re) * Math.sin(z.im) };
    case "tanh":
      return cDiv(evalUnaryFn("sinh", z), evalUnaryFn("cosh", z));
    case "sqrt": {
      const r = Math.hypot(z.re, z.im);
      const re = Math.sqrt((r + z.re) / 2);
      const imMag = Math.sqrt(Math.max(0, (r - z.re) / 2));
      return { re, im: z.im < 0 ? -imMag : imMag };
    }
    case "ln":
      return { re: Math.log(Math.hypot(z.re, z.im)), im: Math.atan2(z.im, z.re) };
    case "log":
      return { re: Math.log(Math.hypot(z.re, z.im)) / Math.LN10, im: Math.atan2(z.im, z.re) / Math.LN10 };
    case "abs":
      return { re: Math.hypot(z.re, z.im), im: 0 };
    case "arg":
    case "angle":
      return { re: Math.atan2(z.im, z.re), im: 0 };
    case "re":
    case "real":
      return { re: z.re, im: 0 };
    case "im":
    case "imag":
      return { re: z.im, im: 0 };
    case "conj":
      return { re: z.re, im: -z.im };
    default:
      throw new SyntaxError(`Unsupported function "${name}"`);
  }
}

type ExprAst =
  | { kind: "num"; value: number; raw: string }
  | { kind: "ident"; name: string }
  | { kind: "unary"; op: "+" | "-"; arg: ExprAst }
  | { kind: "deg"; arg: ExprAst }
  | { kind: "paren"; inner: ExprAst }
  | { kind: "call"; name: string; args: readonly ExprAst[] }
  | {
      kind: "binary";
      op: "+" | "-" | "*" | "/" | "^" | "∠";
      implicit: boolean;
      left: ExprAst;
      right: ExprAst;
    };

function parseComplexAst(raw: string): {
  ast: ExprAst;
  referencedVars: readonly string[];
} {
  const tokens = tokenize(raw);
  let pos = 0;
  const varsFound = new Set<string>();

  const peek = () => tokens[pos]!;
  const consume = () => tokens[pos++]!;

  function startsImplicitFactor(tok: Token): boolean {
    return tok.type === "num" || tok.type === "ident" || tok.type === "lparen";
  }

  function parseAdd(): ExprAst {
    let left = parseAngle();
    while (true) {
      const tok = peek();
      if (tok.type === "op" && (tok.value === "+" || tok.value === "-")) {
        consume();
        const right = parseAngle();
        left = { kind: "binary", op: tok.value, implicit: false, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  function parseAngle(): ExprAst {
    let left = parseMul();
    while (true) {
      const tok = peek();
      if (tok.type === "op" && tok.value === "∠") {
        consume();
        const right = parseMul();
        left = { kind: "binary", op: "∠", implicit: false, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  function parseMul(): ExprAst {
    let left = parseUnary();
    while (true) {
      const tok = peek();
      if (tok.type === "op" && (tok.value === "*" || tok.value === "/")) {
        consume();
        const right = parseUnary();
        left = { kind: "binary", op: tok.value, implicit: false, left, right };
      } else if (startsImplicitFactor(tok)) {
        const right = parsePow();
        left = { kind: "binary", op: "*", implicit: true, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary(): ExprAst {
    const tok = peek();
    if (tok.type === "op" && (tok.value === "+" || tok.value === "-")) {
      consume();
      return { kind: "unary", op: tok.value, arg: parseUnary() };
    }
    return parsePow();
  }

  function parsePow(): ExprAst {
    const base = parsePostfix();
    const tok = peek();
    if (tok.type === "op" && tok.value === "^") {
      consume();
      const exp = parseUnary();
      return { kind: "binary", op: "^", implicit: false, left: base, right: exp };
    }
    return base;
  }

  function parsePostfix(): ExprAst {
    let node = parsePrimary();
    while (peek().type === "deg") {
      consume();
      node = { kind: "deg", arg: node };
    }
    return node;
  }

  function parsePrimary(): ExprAst {
    const tok = consume();
    if (tok.type === "num") {
      return { kind: "num", value: tok.value, raw: tok.raw };
    }
    if (tok.type === "lparen") {
      const inner = parseAdd();
      const close = consume();
      if (close.type !== "rparen") throw new SyntaxError("Missing closing parenthesis");
      return { kind: "paren", inner };
    }
    if (tok.type === "ident") {
      const id = tok.value;
      const lower = id.toLowerCase();
      if (KNOWN_FUNCTIONS.has(lower) && peek().type === "lparen") {
        const expectedArity = KNOWN_FUNCTIONS.get(lower)!;
        consume(); // '('
        const args: ExprAst[] = [parseAdd()];
        while (peek().type === "comma") {
          consume();
          args.push(parseAdd());
        }
        const close = consume();
        if (close.type !== "rparen") throw new SyntaxError(`Missing ')' after ${id}(...)`);
        if (args.length !== expectedArity) {
          throw new SyntaxError(`${id}() expects ${expectedArity} argument(s)`);
        }
        return { kind: "call", name: id, args };
      }

      if (!RESERVED_CONSTANTS.has(lower)) {
        varsFound.add(id);
      }
      return { kind: "ident", name: id };
    }

    throw new SyntaxError("Expected a number, variable, or expression");
  }

  const ast = parseAdd();
  if (peek().type !== "eof") {
    throw new SyntaxError("Unexpected trailing tokens in expression");
  }

  return {
    ast,
    referencedVars: Array.from(varsFound),
  };
}

function compileAstNode(node: ExprAst): EvalNode {
  switch (node.kind) {
    case "num": {
      const val = node.value;
      return () => ({ re: val, im: 0 });
    }
    case "paren":
      return compileAstNode(node.inner);
    case "deg": {
      const inner = compileAstNode(node.arg);
      const scale = Math.PI / 180;
      return (t, v) => {
        const z = inner(t, v);
        return { re: z.re * scale, im: z.im * scale };
      };
    }
    case "unary": {
      const inner = compileAstNode(node.arg);
      if (node.op === "+") return inner;
      return (t, v) => {
        const z = inner(t, v);
        return { re: -z.re, im: -z.im };
      };
    }
    case "ident": {
      const id = node.name;
      const lower = id.toLowerCase();
      if (lower === "pi" || id === "π") return () => ({ re: Math.PI, im: 0 });
      if (lower === "tau" || id === "τ") return () => ({ re: 2 * Math.PI, im: 0 });
      if (lower === "e") return () => ({ re: Math.E, im: 0 });
      if (lower === "j" || lower === "i") return () => ({ re: 0, im: 1 });
      if (lower === "t") return t => ({ re: t, im: 0 });
      if (lower === "deg") return () => ({ re: Math.PI / 180, im: 0 });
      return (_t, v) => {
        const val = v[id];
        return val === undefined ? { re: Number.NaN, im: Number.NaN } : { re: val, im: 0 };
      };
    }
    case "call": {
      const lower = node.name.toLowerCase();
      if (lower === "polar" || lower === "phasor") {
        const magNode = compileAstNode(node.args[0]!);
        const angNode = compileAstNode(node.args[1]!);
        return (t, v) => {
          const mag = magNode(t, v);
          const ang = angNode(t, v);
          return cMul(mag, cExp({ re: -ang.im, im: ang.re }));
        };
      }
      const argNode = compileAstNode(node.args[0]!);
      return (t, v) => evalUnaryFn(lower, argNode(t, v));
    }
    case "binary": {
      const left = compileAstNode(node.left);
      const right = compileAstNode(node.right);
      switch (node.op) {
        case "+":
          return (t, v) => cAdd(left(t, v), right(t, v));
        case "-":
          return (t, v) => cSub(left(t, v), right(t, v));
        case "*":
          return (t, v) => cMul(left(t, v), right(t, v));
        case "/":
          return (t, v) => cDiv(left(t, v), right(t, v));
        case "^":
          return (t, v) => cPow(left(t, v), right(t, v));
        case "∠":
          return (t, v) => {
            const mag = left(t, v);
            const ang = right(t, v);
            const factor = cExp({ re: -ang.im, im: ang.re });
            return cMul(mag, factor);
          };
      }
    }
  }
}

function compileComplexExpr(raw: string): {
  evaluate: EvalNode;
  referencedVars: readonly string[];
} {
  const { ast, referencedVars } = parseComplexAst(raw);
  return {
    evaluate: compileAstNode(ast),
    referencedVars,
  };
}

export function parsePhasorStatement(raw: string): ParsedPhasorStatement {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new SyntaxError("Enter a phasor expression or variable assignment");
  }

  const eqIdx = trimmed.indexOf("=");
  if (eqIdx >= 0) {
    const lhs = trimmed.slice(0, eqIdx).trim();
    const rhs = trimmed.slice(eqIdx + 1).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(lhs)) {
      throw new SyntaxError("Left side of '=' must be a valid parameter name");
    }
    if (RESERVED_CONSTANTS.has(lhs.toLowerCase())) {
      throw new SyntaxError(`"${lhs}" is a reserved symbol`);
    }
    if (!rhs) {
      throw new SyntaxError(`Enter a value after "${lhs} ="`);
    }
    const compiled = compileComplexExpr(rhs);
    return {
      kind: "assignment",
      name: lhs,
      referencedVars: compiled.referencedVars,
      evaluateScalar: vars => {
        const res = compiled.evaluate(0, vars);
        if (!Number.isFinite(res.re) || Math.abs(res.im) > 1e-9) {
          return Number.NaN;
        }
        return res.re;
      },
    };
  }

  const compiled = compileComplexExpr(trimmed);
  return {
    kind: "expression",
    referencedVars: compiled.referencedVars,
    evaluate: compiled.evaluate,
  };
}

function unwrapOneParen(node: ExprAst): ExprAst {
  return node.kind === "paren" ? node.inner : node;
}

function formatIdentLatex(name: string): string {
  const lower = name.toLowerCase();
  if (lower === "pi" || name === "π") return "\\pi";
  if (lower === "tau" || name === "τ") return "\\tau";
  const underIdx = name.indexOf("_");
  if (underIdx > 0 && underIdx < name.length - 1) {
    return `${name.slice(0, underIdx)}_{${name.slice(underIdx + 1)}}`;
  }
  return name.replace(/_/g, "\\_");
}

function formatNumLatex(raw: string): string {
  const sci = raw.match(/^([^eE]+)[eE]([+-]?\d+)$/);
  if (sci) {
    const exp = sci[2]!.startsWith("+") ? sci[2]!.slice(1) : sci[2]!;
    return `${sci[1]!} \\times 10^{${exp}}`;
  }
  return raw;
}

function isGreekIdent(node: ExprAst): boolean {
  if (node.kind !== "ident") return false;
  const lower = node.name.toLowerCase();
  return lower === "pi" || node.name === "π" || lower === "tau" || node.name === "τ";
}

function startsWithNumberOrFrac(node: ExprAst): boolean {
  switch (node.kind) {
    case "num":
      return true;
    case "deg":
      return startsWithNumberOrFrac(node.arg);
    case "binary":
      if (node.op === "/") return true;
      return startsWithNumberOrFrac(node.left);
    default:
      return false;
  }
}

function startsWithLatinIdent(node: ExprAst): boolean {
  switch (node.kind) {
    case "ident":
      return !isGreekIdent(node);
    case "deg":
      return startsWithLatinIdent(node.arg);
    case "binary":
      if (node.op === "/") return false;
      return startsWithLatinIdent(node.left);
    default:
      return false;
  }
}

function endsWithLatinOrExp(node: ExprAst): boolean {
  switch (node.kind) {
    case "ident":
      return !isGreekIdent(node);
    case "binary":
      if (node.op === "/") return false;
      if (node.op === "^") return true;
      return endsWithLatinOrExp(node.right);
    default:
      return false;
  }
}

function endsWithGreekCommand(node: ExprAst): boolean {
  switch (node.kind) {
    case "ident":
      return isGreekIdent(node);
    case "binary":
      if (node.op === "*" || node.op === "∠" || node.op === "+" || node.op === "-") {
        return endsWithGreekCommand(node.right);
      }
      return false;
    default:
      return false;
  }
}

function needsMulDot(left: ExprAst, right: ExprAst): boolean {
  if (right.kind === "unary") return true;
  if (right.kind === "paren" && right.inner.kind === "unary") return true;
  if (startsWithNumberOrFrac(right)) return true;
  if (endsWithLatinOrExp(left) && startsWithLatinIdent(right)) return true;
  return false;
}

function astToLatex(node: ExprAst): string {
  switch (node.kind) {
    case "num":
      return formatNumLatex(node.raw);
    case "ident":
      return formatIdentLatex(node.name);
    case "paren": {
      const inner = astToLatex(node.inner);
      return inner.includes("\\frac") || inner.includes("\\left|")
        ? `\\left(${inner}\\right)`
        : `(${inner})`;
    }
    case "deg": {
      const argTex =
        node.arg.kind === "binary" || node.arg.kind === "unary"
          ? `(${astToLatex(node.arg)})`
          : astToLatex(node.arg);
      return `${argTex}^{\\circ}`;
    }
    case "unary":
      return `${node.op}${astToLatex(node.arg)}`;
    case "call": {
      const lower = node.name.toLowerCase();
      if (lower === "sqrt") return `\\sqrt{${astToLatex(node.args[0]!)}}`;
      if (lower === "abs") return `\\left|${astToLatex(node.args[0]!)}\\right|`;
      if (lower === "re" || lower === "real") return `\\operatorname{Re}\\left(${astToLatex(node.args[0]!)}\\right)`;
      if (lower === "im" || lower === "imag") return `\\operatorname{Im}\\left(${astToLatex(node.args[0]!)}\\right)`;
      if (lower === "arg" || lower === "angle" || lower === "conj" || lower === "polar" || lower === "phasor") {
        const renderedArgs = node.args.map(arg => astToLatex(arg)).join(", ");
        return `\\operatorname{${lower}}\\left(${renderedArgs}\\right)`;
      }
      return `\\${lower}\\left(${astToLatex(node.args[0]!)}\\right)`;
    }
    case "binary": {
      if (node.op === "+" || node.op === "-") {
        return `${astToLatex(node.left)} ${node.op} ${astToLatex(node.right)}`;
      }
      if (node.op === "∠") {
        return `${astToLatex(node.left)} \\angle ${astToLatex(node.right)}`;
      }
      if (node.op === "/") {
        return `\\frac{${astToLatex(unwrapOneParen(node.left))}}{${astToLatex(unwrapOneParen(node.right))}}`;
      }
      if (node.op === "^") {
        const baseTex =
          node.left.kind === "deg" || node.left.kind === "binary" || node.left.kind === "unary"
            ? `{${astToLatex(node.left)}}`
            : astToLatex(node.left);
        const expTex = astToLatex(unwrapOneParen(node.right));
        return `${baseTex}^{${expTex}}`;
      }
      // Multiplication (explicit '*' or implicit juxtaposition)
      const leftTex = astToLatex(node.left);
      const wrapUnaryRight = node.right.kind === "unary";
      const rightTex = wrapUnaryRight ? `(${astToLatex(node.right)})` : astToLatex(node.right);
      if (!node.implicit && needsMulDot(node.left, node.right)) {
        return `${leftTex} \\cdot ${rightTex}`;
      }
      const needsSpace =
        endsWithGreekCommand(node.left) && /^[A-Za-z]/.test(rightTex);
      return needsSpace ? `${leftTex} ${rightTex}` : `${leftTex}${rightTex}`;
    }
  }
}

export function formatPhasorPreview(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const eqIdx = trimmed.indexOf("=");
  if (eqIdx >= 0) {
    const lhs = trimmed.slice(0, eqIdx).trim();
    const rhs = trimmed.slice(eqIdx + 1).trim();
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(lhs) && rhs) {
      try {
        const { ast } = parseComplexAst(rhs);
        return `${formatIdentLatex(lhs)} = ${astToLatex(ast)}`;
      } catch {
        // fall through to safe fallback
      }
    }
  } else {
    try {
      const { ast } = parseComplexAst(trimmed);
      return astToLatex(ast);
    } catch {
      // fall through to safe fallback
    }
  }

  return trimmed
    .replace(/\*\s*/g, " \\cdot ")
    .replace(/\bpi\b/gi, "\\pi ")
    .replace(/\btau\b/gi, "\\tau ")
    .replace(/π/g, "\\pi ")
    .replace(/τ/g, "\\tau ")
    .replace(/∠/g, "\\angle ")
    .replace(/°/g, "^{\\circ}");
}
