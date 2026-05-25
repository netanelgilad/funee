/**
 * closure macro - Capture an expression as Closure<Closure<T>>
 * 
 * This is the core macro that enables runtime access to AST.
 * It captures an expression and returns code that constructs
 * a Closure object at runtime containing the expression's AST.
 */

import type { Closure, CanonicalName } from "../core.ts";
import { createMacro } from "../core.ts";

/**
 * The closure macro captures an expression and returns its AST at runtime.
 * 
 * At bundle time:
 *   closure(x => x + 1)
 * 
 * Becomes:
 *   Closure({
 *     expression: { type: "ArrowFunctionExpression", code: "(x) => x + 1" },
 *     references: new Map([...])
 *   })
 */
export const closure = createMacro(<T>(nodeClosure: Closure<T>): Closure<Closure<T>> => {
  // nodeClosure.expression is a CODE STRING like "(a, b) => a + b"
  // We need to determine the AST type from the code
  const capturedExpression = nodeClosure.expression;
  const code = String(capturedExpression).trim();

  const identifier = (value: string) => ({ type: "Identifier", value });
  const stringLiteral = (value: string) => ({ type: "StringLiteral", value });
  const rawExpression = (value: string) => ({ type: "RawExpression", code: value });
  const property = (key: string, value: unknown) => ({
    type: "KeyValueProperty",
    key: identifier(key),
    value,
  });
  const objectExpression = (properties: unknown[]) => ({
    type: "ObjectExpression",
    properties,
  });
  const arrayExpression = (elements: unknown[]) => ({
    type: "ArrayExpression",
    elements,
  });
  const newExpression = (callee: unknown, args: unknown[]) => ({
    type: "NewExpression",
    callee,
    arguments: args,
  });
  const toAST = (value: unknown): unknown => {
    if (value === null) {
      return { type: "NullLiteral" };
    }
    if (Array.isArray(value)) {
      return arrayExpression(value.map(toAST));
    }
    if (typeof value === "object") {
      return objectExpression(
        Object.entries(value as Record<string, unknown>)
          .filter(([, entryValue]) => typeof entryValue !== "function" && entryValue !== undefined)
          .map(([key, entryValue]) => property(key, toAST(entryValue))),
      );
    }
    if (typeof value === "string") {
      return stringLiteral(value);
    }
    if (typeof value === "number") {
      return { type: "NumericLiteral", value };
    }
    if (typeof value === "boolean") {
      return { type: "BooleanLiteral", value };
    }
    throw new Error(`Cannot convert ${typeof value} to AST literal`);
  };
  
  // Build the references array entries as AST
  const refsEntries = Array.from(nodeClosure.references.entries()).map(
    ([localName, canonicalName]) =>
      arrayExpression([
        stringLiteral(localName),
        objectExpression([
          property("uri", stringLiteral(canonicalName.uri)),
          property("name", stringLiteral(canonicalName.name)),
        ]),
      ]),
  );

  const refsExpression = newExpression(identifier("Map"), [arrayExpression(refsEntries)]);

  let escapedCode = "";
  let quote: string | undefined;
  let escaped = false;
  for (const ch of code) {
    if (escaped) {
      escapedCode += ch;
      escaped = false;
    } else if (ch === "\\") {
      escapedCode += ch;
      escaped = true;
    } else if (quote) {
      if (ch === quote) {
        quote = undefined;
        escapedCode += ch;
      } else if (ch === "\n") {
        escapedCode += "\\n";
      } else if (ch === "\r") {
        escapedCode += "\\r";
      } else {
        escapedCode += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      escapedCode += ch;
    } else {
      escapedCode += ch;
    }
  }

  const isFunctionExpression = code.includes("=>") || code.startsWith("function") ||
      code.startsWith("async function");
  const expressionAst = typeof capturedExpression === "object"
    ? toAST(capturedExpression)
    : rawExpression(escapedCode);

  const resultProperties = [
    property("expression", expressionAst),
    property("code", stringLiteral(code)),
    property("references", refsExpression),
  ];

  if (isFunctionExpression) {
    resultProperties.splice(2, 0, property("value", rawExpression(escapedCode)));
  }

  // Build the AST for the runtime Closure object.
  const resultExpression = objectExpression(resultProperties);

  return {
    expression: resultExpression,
    references: new Map<string, CanonicalName>(),
  };
});
