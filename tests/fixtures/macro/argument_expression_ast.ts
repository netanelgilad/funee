import { log } from "funee";

const createMacro = (fn: any) => fn;

const inspectExpression = createMacro((arg: any) => {
  return {
    expression: `"${typeof arg.expression}:${arg.expression.type}"`,
    references: new Map(),
  };
});

const result = inspectExpression(5 + 3);

export default () => {
  log(`argument-expression:${result}`);
};
