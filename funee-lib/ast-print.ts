import type {
  AssignmentExpression,
  BlockStatement,
  CatchClause,
  ClassBody,
  ClassDeclaration,
  ClassMember,
  Declaration,
  ExportDeclaration,
  ExportSpecifier,
  Expression,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  ImportSpecifier,
  ModuleItem,
  ObjectMember,
  Pattern,
  Program,
  Statement,
  SwitchCase,
  TemplateLiteral,
  VariableDeclaration,
  VariableDeclarator,
} from "./ast-types.ts";

const INDENT = "  ";

const precedence: Record<string, number> = {
  SequenceExpression: 1,
  AssignmentExpression: 2,
  ArrowFunctionExpression: 2,
  ConditionalExpression: 3,
  LogicalExpression: 4,
  BinaryExpression: 5,
  UnaryExpression: 14,
  AwaitExpression: 14,
  UpdateExpression: 15,
  CallExpression: 17,
  NewExpression: 17,
  MemberExpression: 18,
  TaggedTemplateExpression: 18,
  ParenthesizedExpression: 20,
};

const binaryPrecedence: Record<string, number> = {
  "||": 4,
  "??": 4,
  "&&": 5,
  "|": 6,
  "^": 7,
  "&": 8,
  "==": 9,
  "!=": 9,
  "===": 9,
  "!==": 9,
  "<": 10,
  "<=": 10,
  ">": 10,
  ">=": 10,
  in: 10,
  instanceof: 10,
  "<<": 11,
  ">>": 11,
  ">>>": 11,
  "+": 12,
  "-": 12,
  "*": 13,
  "/": 13,
  "%": 13,
  "**": 14,
};

const nodePrecedence = (expression: Expression): number => {
  if (expression.type === "BinaryExpression") {
    return binaryPrecedence[expression.operator] ?? precedence.BinaryExpression;
  }
  if (expression.type === "LogicalExpression") {
    return binaryPrecedence[expression.operator] ?? precedence.LogicalExpression;
  }
  return precedence[expression.type] ?? 19;
};

const paren = (code: string, needed: boolean) => needed ? `(${code})` : code;

const indent = (code: string, level = 1) =>
  code
    .split("\n")
    .map((line) => line ? `${INDENT.repeat(level)}${line}` : line)
    .join("\n");

const printKey = (key: Expression, computed?: boolean): string => {
  if (computed) return `[${printExpression(key)}]`;
  if (key.type === "Identifier") return key.value;
  if (key.type === "StringLiteral" && /^[A-Za-z_$][\w$]*$/.test(key.value)) {
    return key.value;
  }
  return printExpression(key);
};

const printList = (items: string[]) => items.join(", ");

export const printExpression = (expression: Expression, parentPrecedence = 0): string => {
  let code: string;

  switch (expression.type) {
    case "RawExpression":
      code = expression.code;
      break;
    case "Identifier":
      code = expression.value;
      break;
    case "StringLiteral":
      code = expression.raw ?? JSON.stringify(expression.value);
      break;
    case "NumericLiteral":
      code = expression.raw ?? String(expression.value);
      break;
    case "BooleanLiteral":
      code = expression.value ? "true" : "false";
      break;
    case "NullLiteral":
      code = "null";
      break;
    case "BigIntLiteral":
      code = expression.raw ?? `${expression.value}n`;
      break;
    case "RegExpLiteral":
      code = `/${expression.pattern}/${expression.flags}`;
      break;
    case "ThisExpression":
      code = "this";
      break;
    case "ArrayExpression":
      code = `[${printList(expression.elements.map((element) => element ? printExpression(element) : ""))}]`;
      break;
    case "ObjectExpression":
      code = printObjectExpression(expression.properties);
      break;
    case "SpreadElement":
      code = `...${printExpression((expression as any).argument ?? expression.arguments)}`;
      break;
    case "FunctionExpression":
      code = printFunctionExpression(expression);
      break;
    case "ArrowFunctionExpression": {
      const params = printParams(expression.params);
      const body = expression.body.type === "BlockStatement"
        ? printBlock(expression.body)
        : printExpression(expression.body, precedence.ArrowFunctionExpression);
      code = `${expression.async ? "async " : ""}${params} => ${body}`;
      break;
    }
    case "UnaryExpression":
      code = `${expression.operator}${/[a-z]/i.test(expression.operator) ? " " : ""}${printExpression(expression.argument, nodePrecedence(expression))}`;
      break;
    case "UpdateExpression":
      code = expression.prefix
        ? `${expression.operator}${printExpression(expression.argument, nodePrecedence(expression))}`
        : `${printExpression(expression.argument, nodePrecedence(expression))}${expression.operator}`;
      break;
    case "BinaryExpression":
    case "LogicalExpression": {
      const prec = nodePrecedence(expression);
      const rightPrec = expression.operator === "**" ? prec - 1 : prec + 0.1;
      code = `${printExpression(expression.left, prec)} ${expression.operator} ${printExpression(expression.right, rightPrec)}`;
      break;
    }
    case "AssignmentExpression":
      code = `${printAssignmentLeft(expression)} ${expression.operator} ${printExpression(expression.right, precedence.AssignmentExpression)}`;
      break;
    case "MemberExpression":
      code = expression.computed
        ? `${printExpression(expression.object, nodePrecedence(expression))}${expression.optional ? "?." : ""}[${printExpression(expression.property)}]`
        : `${printExpression(expression.object, nodePrecedence(expression))}${expression.optional ? "?." : "."}${printKey(expression.property)}`;
      break;
    case "CallExpression":
      code = `${printExpression(expression.callee, nodePrecedence(expression))}${expression.optional ? "?." : ""}(${printList(expression.arguments.map((arg) => printExpression(arg)))})`;
      break;
    case "NewExpression":
      code = `new ${printExpression(expression.callee, nodePrecedence(expression))}(${printList(expression.arguments.map((arg) => printExpression(arg)))})`;
      break;
    case "ConditionalExpression":
      code = `${printExpression(expression.test, precedence.ConditionalExpression)} ? ${printExpression(expression.consequent)} : ${printExpression(expression.alternate, precedence.ConditionalExpression)}`;
      break;
    case "SequenceExpression":
      code = expression.expressions.map((item) => printExpression(item)).join(", ");
      break;
    case "TemplateLiteral":
      code = printTemplateLiteral(expression);
      break;
    case "TaggedTemplateExpression":
      code = `${printExpression(expression.tag, nodePrecedence(expression))}${printTemplateLiteral(expression.quasi)}`;
      break;
    case "YieldExpression":
      code = expression.argument
        ? `yield${expression.delegate ? "*" : ""} ${printExpression(expression.argument)}`
        : "yield";
      break;
    case "AwaitExpression":
      code = `await ${printExpression(expression.argument, nodePrecedence(expression))}`;
      break;
    case "ParenthesizedExpression":
      code = `(${printExpression(expression.expression)})`;
      break;
    default:
      throw new Error(`Cannot print expression AST node: ${(expression as { type: string }).type}`);
  }

  return paren(code, nodePrecedence(expression) < parentPrecedence);
};

const printAssignmentLeft = (expression: AssignmentExpression) =>
  "value" in expression.left || expression.left.type.endsWith("Pattern") || expression.left.type === "RestElement"
    ? printPattern(expression.left as Pattern)
    : printExpression(expression.left as Expression);

const printObjectExpression = (properties: ObjectMember[]) => {
  if (properties.length === 0) return "{}";
  return `{ ${properties.map(printObjectMember).join(", ")} }`;
};

const printObjectMember = (member: ObjectMember): string => {
  if (member.type === "SpreadElement") {
    return `...${printExpression((member as any).argument ?? member.arguments)}`;
  }
  if (member.type === "KeyValueProperty" || member.type === "Property") {
    if (member.shorthand && member.key.type === "Identifier") return member.key.value;
    return `${printKey(member.key, member.computed)}: ${printExpression(member.value)}`;
  }
  const prefix = `${member.async ? "async " : ""}${member.generator ? "*" : ""}`;
  return `${prefix}${printKey(member.key, member.computed)}(${printList(member.params.map(printPattern))}) ${printBlock(member.body)}`;
};

const printFunctionExpression = (fn: FunctionExpression): string =>
  `${fn.async ? "async " : ""}function${fn.generator ? "*" : ""}${fn.identifier ? ` ${printIdentifier(fn.identifier)}` : ""}(${printList(fn.params.map(printPattern))}) ${printBlock(fn.body)}`;

const printParams = (params: Pattern[]) => {
  if (params.length === 1 && params[0].type === "Identifier") return printPattern(params[0]);
  return `(${printList(params.map(printPattern))})`;
};

const printTemplateLiteral = (template: TemplateLiteral): string => {
  let result = "`";
  for (let i = 0; i < template.quasis.length; i++) {
    result += template.quasis[i].raw;
    if (i < template.expressions.length) {
      result += "${" + printExpression(template.expressions[i]) + "}";
    }
  }
  return result + "`";
};

const printIdentifier = (identifier: Identifier) => identifier.value;

export const printPattern = (pattern: Pattern): string => {
  switch (pattern.type) {
    case "Identifier":
      return pattern.value;
    case "ArrayPattern":
      return `[${pattern.elements.map((element) => element ? printPattern(element) : "").join(", ")}]`;
    case "ObjectPattern":
      return `{ ${pattern.properties.map((prop) => {
        if (prop.type === "RestElement") return printPattern(prop);
        if (prop.shorthand && prop.key.type === "Identifier") return prop.key.value;
        return `${printKey(prop.key, prop.computed)}: ${printPattern(prop.value)}`;
      }).join(", ")} }`;
    case "RestElement":
      return `...${printPattern(pattern.argument)}`;
    case "AssignmentPattern":
      return `${printPattern(pattern.left)} = ${printExpression(pattern.right)}`;
    default:
      throw new Error(`Cannot print pattern AST node: ${(pattern as { type: string }).type}`);
  }
};

export const printStatement = (statement: Statement): string => {
  switch (statement.type) {
    case "ExpressionStatement":
      return `${printExpression(statement.expression)};`;
    case "BlockStatement":
      return printBlock(statement);
    case "EmptyStatement":
      return ";";
    case "DebuggerStatement":
      return "debugger;";
    case "ReturnStatement":
      return statement.argument ? `return ${printExpression(statement.argument)};` : "return;";
    case "BreakStatement":
      return statement.label ? `break ${printIdentifier(statement.label)};` : "break;";
    case "ContinueStatement":
      return statement.label ? `continue ${printIdentifier(statement.label)};` : "continue;";
    case "IfStatement":
      return `if (${printExpression(statement.test)}) ${printStatementBody(statement.consequent)}${statement.alternate ? ` else ${printStatementBody(statement.alternate)}` : ""}`;
    case "SwitchStatement":
      return `switch (${printExpression(statement.discriminant)}) {\n${indent(statement.cases.map(printSwitchCase).join("\n"))}\n}`;
    case "ThrowStatement":
      return `throw ${printExpression(statement.argument)};`;
    case "TryStatement":
      return `try ${printBlock(statement.block)}${statement.handler ? ` ${printCatch(statement.handler)}` : ""}${statement.finalizer ? ` finally ${printBlock(statement.finalizer)}` : ""}`;
    case "WhileStatement":
      return `while (${printExpression(statement.test)}) ${printStatementBody(statement.body)}`;
    case "DoWhileStatement":
      return `do ${printStatementBody(statement.body)} while (${printExpression(statement.test)});`;
    case "ForStatement":
      return `for (${printForInit(statement.init)}; ${statement.test ? printExpression(statement.test) : ""}; ${statement.update ? printExpression(statement.update) : ""}) ${printStatementBody(statement.body)}`;
    case "ForInStatement":
      return `for (${printForLeft(statement.left)} in ${printExpression(statement.right)}) ${printStatementBody(statement.body)}`;
    case "ForOfStatement":
      return `for ${statement.await ? "await " : ""}(${printForLeft(statement.left)} of ${printExpression(statement.right)}) ${printStatementBody(statement.body)}`;
    case "LabeledStatement":
      return `${printIdentifier(statement.label)}: ${printStatement(statement.body)}`;
    case "WithStatement":
      return `with (${printExpression(statement.object)}) ${printStatementBody(statement.body)}`;
    case "VariableDeclaration":
    case "FunctionDeclaration":
    case "ClassDeclaration":
      return printDeclaration(statement);
    default:
      throw new Error(`Cannot print statement AST node: ${(statement as { type: string }).type}`);
  }
};

const printStatementBody = (statement: Statement) =>
  statement.type === "BlockStatement" ? printBlock(statement) : `\n${indent(printStatement(statement))}`;

const printBlock = (block: BlockStatement): string => {
  if (block.stmts.length === 0) return "{}";
  return `{\n${indent(block.stmts.map(printStatement).join("\n"))}\n}`;
};

const printSwitchCase = (switchCase: SwitchCase): string => {
  const head = switchCase.test ? `case ${printExpression(switchCase.test)}:` : "default:";
  if (switchCase.consequent.length === 0) return head;
  return `${head}\n${indent(switchCase.consequent.map(printStatement).join("\n"))}`;
};

const printCatch = (clause: CatchClause) =>
  `catch${clause.param ? ` (${printPattern(clause.param)})` : ""} ${printBlock(clause.body)}`;

const printForInit = (init: VariableDeclaration | Expression | null | undefined) => {
  if (!init) return "";
  return init.type === "VariableDeclaration" ? printVariableDeclaration(init, false) : printExpression(init);
};

const printForLeft = (left: VariableDeclaration | Pattern) =>
  left.type === "VariableDeclaration" ? printVariableDeclaration(left, false) : printPattern(left);

export const printDeclaration = (declaration: Declaration): string => {
  switch (declaration.type) {
    case "VariableDeclaration":
      return `${printVariableDeclaration(declaration, false)};`;
    case "FunctionDeclaration":
      return `${declaration.async ? "async " : ""}function${declaration.generator ? "*" : ""} ${printIdentifier(declaration.identifier)}(${printList(declaration.params.map(printPattern))}) ${printBlock(declaration.body)}`;
    case "ClassDeclaration":
      return printClassDeclaration(declaration);
    default:
      throw new Error(`Cannot print declaration AST node: ${(declaration as { type: string }).type}`);
  }
};

const printVariableDeclaration = (declaration: VariableDeclaration, semicolon = true): string =>
  `${declaration.kind} ${printList(declaration.declarations.map(printVariableDeclarator))}${semicolon ? ";" : ""}`;

const printVariableDeclarator = (declarator: VariableDeclarator): string =>
  `${printPattern(declarator.id)}${declarator.init ? ` = ${printExpression(declarator.init)}` : ""}`;

const printClassDeclaration = (declaration: ClassDeclaration): string =>
  `class ${printIdentifier(declaration.identifier)}${declaration.superClass ? ` extends ${printExpression(declaration.superClass)}` : ""} ${printClassBody(declaration.body)}`;

const printClassBody = (body: ClassBody): string => {
  if (body.body.length === 0) return "{}";
  return `{\n${indent(body.body.map(printClassMember).join("\n"))}\n}`;
};

const printClassMember = (member: ClassMember): string => {
  switch (member.type) {
    case "EmptyStatement":
      return ";";
    case "ClassProperty":
      return `${member.static ? "static " : ""}${printKey(member.key, member.computed)}${member.value ? ` = ${printExpression(member.value)}` : ""};`;
    case "ClassMethod": {
      const kind = member.kind === "method" ? "" : `${member.kind} `;
      return `${member.static ? "static " : ""}${member.async ? "async " : ""}${kind}${member.generator ? "*" : ""}${printKey(member.key, member.computed)}(${printList(member.params.map(printPattern))}) ${printBlock(member.body)}`;
    }
    case "PrivateProperty":
      return `${member.static ? "static " : ""}#${printIdentifier(member.key.id)}${member.value ? ` = ${printExpression(member.value)}` : ""};`;
    case "PrivateMethod":
      return `${member.static ? "static " : ""}${member.kind === "method" ? "" : `${member.kind} `}#${printIdentifier(member.key.id)}(${printList(member.params.map(printPattern))}) ${printBlock(member.body)}`;
    case "StaticBlock":
      return `static ${printBlock({ type: "BlockStatement", stmts: member.body })}`;
    default:
      throw new Error(`Cannot print class member AST node: ${(member as { type: string }).type}`);
  }
};

export const printModuleItem = (item: ModuleItem): string => {
  switch (item.type) {
    case "ImportDeclaration":
      return printImportDeclaration(item);
    case "ExportNamedDeclaration":
    case "ExportDefaultDeclaration":
    case "ExportDefaultExpression":
    case "ExportAllDeclaration":
      return printExportDeclaration(item);
    default:
      return printStatement(item);
  }
};

const printImportDeclaration = (declaration: Extract<ModuleItem, { type: "ImportDeclaration" }>): string => {
  if (declaration.specifiers.length === 0) return `import ${printExpression(declaration.source)};`;
  const defaults = declaration.specifiers.filter((item) => item.type === "ImportDefaultSpecifier");
  const namespaces = declaration.specifiers.filter((item) => item.type === "ImportNamespaceSpecifier");
  const named = declaration.specifiers.filter((item) => item.type === "ImportSpecifier");
  const parts = [
    ...defaults.map((item) => printIdentifier(item.local)),
    ...namespaces.map((item) => `* as ${printIdentifier(item.local)}`),
  ];
  if (named.length > 0) {
    parts.push(`{ ${named.map(printImportSpecifier).join(", ")} }`);
  }
  return `import ${parts.join(", ")} from ${printExpression(declaration.source)};`;
};

const printImportSpecifier = (specifier: ImportSpecifier): string => {
  if (specifier.type === "ImportDefaultSpecifier" || specifier.type === "ImportNamespaceSpecifier") {
    return printIdentifier(specifier.local);
  }
  const imported = specifier.imported ? printKey(specifier.imported) : printIdentifier(specifier.local);
  return imported === printIdentifier(specifier.local)
    ? printIdentifier(specifier.local)
    : `${imported} as ${printIdentifier(specifier.local)}`;
};

export const printExportDeclaration = (declaration: ExportDeclaration): string => {
  switch (declaration.type) {
    case "ExportNamedDeclaration":
      if (declaration.declaration) return `export ${printDeclaration(declaration.declaration)}`;
      return `export { ${declaration.specifiers.map(printExportSpecifier).join(", ")} }${declaration.source ? ` from ${printExpression(declaration.source)}` : ""};`;
    case "ExportDefaultDeclaration":
      return `export default ${declaration.decl.type === "FunctionExpression" ? printFunctionExpression(declaration.decl) : printDeclaration(declaration.decl)}`;
    case "ExportDefaultExpression":
      return `export default ${printExpression(declaration.expression)};`;
    case "ExportAllDeclaration":
      return declaration.exported
        ? `export * as ${printIdentifier(declaration.exported)} from ${printExpression(declaration.source)};`
        : `export * from ${printExpression(declaration.source)};`;
    default:
      throw new Error(`Cannot print export AST node: ${(declaration as { type: string }).type}`);
  }
};

const printExportSpecifier = (specifier: ExportSpecifier): string => {
  const local = printKey(specifier.local);
  const exported = specifier.exported ? printKey(specifier.exported) : local;
  return local === exported ? local : `${local} as ${exported}`;
};

export const printProgram = (program: Program): string =>
  `${program.interpreter ? `#!${program.interpreter}\n` : ""}${program.body.map(printModuleItem).join("\n")}`;
