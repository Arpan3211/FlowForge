import { FUNCTIONS } from "./functions";
import { BLOCKED_NAMES, ExpressionError, MAX_DEPTH } from "./limits";
import { readToken, type Token } from "./tokenizer";

export type Expr = { depth: number } & (
  | { type: "literal"; value: string | number | boolean | null }
  /** `nodes.<key>`. The key is always literal, so references can be listed. */
  | { type: "node"; key: string; keyStart: number; keyEnd: number; quoted: boolean }
  | { type: "item" }
  | { type: "member"; object: Expr; property: Expr }
  | { type: "call"; name: string; args: Expr[] }
  | { type: "unary"; operator: "!" | "-"; operand: Expr }
  | { type: "binary"; operator: string; left: Expr; right: Expr }
);

const PRECEDENCE: Record<string, number> = {
  "||": 1,
  "&&": 2,
  "==": 3,
  "!=": 3,
  "<": 4,
  ">": 4,
  "<=": 4,
  ">=": 4,
  "+": 5,
  "-": 5,
  "*": 6,
  "/": 6,
  "%": 6,
};

/**
 * Parses the inside of `{{ … }}` starting at `from`, and returns where the
 * closing braces end. A small precedence-climbing parser.
 */
export function parseExpression(source: string, from: number): { expr: Expr; end: number } {
  let token: Token = readToken(source, from);
  let nesting = 0;

  const advance = () => {
    const current = token;
    token = readToken(source, current.end);
    return current;
  };
  const fail = (message: string, at = token.start): never => {
    throw new ExpressionError(message, at);
  };
  const is = (symbol: string) => token.type === "symbol" && token.value === symbol;
  const expect = (symbol: string) => (is(symbol) ? advance() : fail(`Expected "${symbol}"`));

  /** Records the height of a tree node and refuses very deep ones. */
  function node<T extends object>(value: T, ...children: Expr[]): T & { depth: number } {
    const depth = 1 + Math.max(0, ...children.map((child) => child.depth));
    if (depth > MAX_DEPTH) fail("The expression is too deeply nested");
    return { ...value, depth };
  }

  function binary(minimum: number): Expr {
    if (++nesting > MAX_DEPTH) fail("The expression is too deeply nested");
    let left = unary();
    for (;;) {
      const precedence = token.type === "symbol" ? PRECEDENCE[token.value] : undefined;
      if (precedence === undefined || precedence < minimum) break;
      const operator = advance().value;
      const right = binary(precedence + 1);
      left = node({ type: "binary", operator, left, right }, left, right);
    }
    nesting--;
    return left;
  }

  function unary(): Expr {
    if (!is("!") && !is("-")) return postfix();
    const operator = advance().value as "!" | "-";
    if (++nesting > MAX_DEPTH) fail("The expression is too deeply nested");
    const operand = unary();
    nesting--;
    return node({ type: "unary", operator, operand }, operand);
  }

  function postfix(): Expr {
    let expr = primary();
    for (;;) {
      let property: Expr;
      if (is(".")) {
        advance();
        if (token.type !== "name") fail("Expected a property name after the dot");
        if (BLOCKED_NAMES.has(token.value)) fail(`"${token.value}" cannot be used`);
        property = node({ type: "literal", value: advance().value });
      } else if (is("[")) {
        advance();
        property = binary(1);
        if (property.type === "literal" && BLOCKED_NAMES.has(String(property.value))) {
          fail(`"${property.value}" cannot be used`);
        }
        expect("]");
      } else return expr;
      expr = node({ type: "member", object: expr, property }, expr, property);
    }
  }

  function nodeReference(): Expr {
    const quoted = is("[");
    if (!quoted && !is(".")) fail("Write nodes.<key>");
    advance();
    if (token.type !== (quoted ? "string" : "name")) fail("Write nodes.<key>");
    if (BLOCKED_NAMES.has(token.value)) fail(`"${token.value}" cannot be used`);
    const key = advance();
    if (quoted) expect("]");
    return node({ type: "node", key: key.value, keyStart: key.start, keyEnd: key.end, quoted });
  }

  function call(name: Token): Expr {
    const fn = FUNCTIONS.get(name.value);
    if (!fn) fail(`Unknown function "${name.value}"`, name.start);
    expect("(");
    const args: Expr[] = [];
    while (!is(")")) {
      args.push(binary(1));
      if (!is(")")) expect(",");
    }
    advance();
    const [min, max] = fn!.arity;
    if (args.length < min || args.length > max) fail(`Use ${fn!.signature}`, name.start);
    return node({ type: "call", name: name.value, args }, ...args);
  }

  function primary(): Expr {
    if (token.type === "number") return node({ type: "literal", value: Number(advance().value) });
    if (token.type === "string") return node({ type: "literal", value: advance().value });
    if (is("(")) {
      advance();
      const inner = binary(1);
      expect(")");
      return inner;
    }
    if (token.type !== "name") {
      return fail(token.type === "end" ? "The expression is incomplete" : "Expected a value");
    }
    const name = advance();
    if (name.value === "true") return node({ type: "literal", value: true });
    if (name.value === "false") return node({ type: "literal", value: false });
    if (name.value === "null") return node({ type: "literal", value: null });
    if (name.value === "nodes") return nodeReference();
    if (name.value === "item") return node({ type: "item" });
    if (is("(")) return call(name);
    return fail(`Unknown name "${name.value}"`, name.start);
  }

  const expr = binary(1);
  if (!is("}}")) fail(token.type === "end" ? "Missing closing }}" : `Unexpected "${token.value}"`);
  return { expr, end: token.end };
}
