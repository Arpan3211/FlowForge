import { ExpressionError } from "./limits";

export interface Token {
  type: "number" | "string" | "name" | "symbol" | "end";
  /** The symbol, name or decoded string. */
  value: string;
  start: number;
  end: number;
}

// Longest first, so "<=" is not read as "<".
const SYMBOLS = [
  "}}", "==", "!=", "<=", ">=", "&&", "||",
  "(", ")", "[", "]", ".", ",", "+", "-", "*", "/", "%", "<", ">", "!",
];
const ESCAPES: Record<string, string> = { n: "\n", t: "\t", "\\": "\\", "'": "'", '"': '"' };

const NAME = /[A-Za-z_][A-Za-z0-9_]*/y;
const NUMBER = /\d+(\.\d+)?/y;
const SPACE = /\s*/y;

const matchAt = (pattern: RegExp, source: string, index: number) => {
  pattern.lastIndex = index;
  return pattern.exec(source)?.[0];
};

/** Reads the token at or after `from`. */
export function readToken(source: string, from: number): Token {
  const start = from + (matchAt(SPACE, source, from)?.length ?? 0);
  const token = (type: Token["type"], value: string, length = value.length): Token => ({
    type,
    value,
    start,
    end: start + length,
  });
  const first = source[start];
  if (first === undefined) return token("end", "");

  const number = matchAt(NUMBER, source, start);
  if (number) return token("number", number);
  const name = matchAt(NAME, source, start);
  if (name) return token("name", name);

  if (first === '"' || first === "'") {
    let value = "";
    for (let i = start + 1; i < source.length; i++) {
      const char = source[i]!;
      if (char === first) return token("string", value, i + 1 - start);
      if (char === "\\") {
        const escaped = ESCAPES[source[++i] ?? ""];
        if (escaped === undefined) throw new ExpressionError("Unknown escape in text", i);
        value += escaped;
      } else value += char;
    }
    throw new ExpressionError("Text is missing its closing quote", start);
  }

  const symbol = SYMBOLS.find((candidate) => source.startsWith(candidate, start));
  if (symbol) return token("symbol", symbol);
  throw new ExpressionError(`Unexpected character "${first}"`, start);
}
