const REGEX_PREFIX =
  /[(,=:[!&|?{};+\-*%<>~^]$|^$|\b(return|typeof|case|do|else|in|of|void|yield|await)$/;
const USES_PIN = /^\s*-?\s*uses:\s*\S+@[0-9a-f]{40}\s+#\s*v\d[\w.-]*\s*$/;

function lineAt(code: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) if (code[i] === "\n") line++;
  return line;
}

function skipQuoted(code: string, i: number, quote: string): number {
  for (i++; i < code.length && code[i] !== quote; i++)
    if (code[i] === "\\") i++;
  return i + 1;
}

function skipRegex(code: string, i: number): number {
  let inClass = false;
  for (i++; i < code.length && code[i] !== "\n"; i++) {
    const c = code[i];
    if (c === "\\") i++;
    else if (c === "[") inClass = true;
    else if (c === "]") inClass = false;
    else if (c === "/" && !inClass) return i + 1;
  }
  return i;
}

export function findScriptComments(code: string): number[] {
  const lines: number[] = [];
  const stack: ("brace" | "template")[] = [];
  let inTemplate = false;
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (inTemplate) {
      if (c === "\\") i += 2;
      else if (c === "`") {
        inTemplate = false;
        i++;
      } else if (c === "$" && code[i + 1] === "{") {
        stack.push("template");
        inTemplate = false;
        i += 2;
      } else i++;
      continue;
    }
    if (c === "/" && code[i + 1] === "/") {
      lines.push(lineAt(code, i));
      const end = code.indexOf("\n", i);
      i = end === -1 ? code.length : end;
    } else if (c === "/" && code[i + 1] === "*") {
      lines.push(lineAt(code, i));
      const end = code.indexOf("*/", i + 2);
      i = end === -1 ? code.length : end + 2;
    } else if (c === "/" && REGEX_PREFIX.test(code.slice(0, i).trimEnd())) {
      i = skipRegex(code, i);
    } else if (c === '"' || c === "'") {
      i = skipQuoted(code, i, c);
    } else if (c === "`") {
      inTemplate = true;
      i++;
    } else if (c === "{") {
      stack.push("brace");
      i++;
    } else if (c === "}") {
      if (stack.pop() === "template") inTemplate = true;
      i++;
    } else i++;
  }
  return lines;
}

export function findYamlComments(code: string): number[] {
  const lines: number[] = [];
  code.split("\n").forEach((line, index) => {
    if (USES_PIN.test(line)) return;
    let quote: string | null = null;
    for (let j = 0; j < line.length; j++) {
      const c = line[j];
      const before = j === 0 ? " " : line[j - 1];
      if (quote) {
        if (c === quote && before !== "\\") quote = null;
      } else if ((c === '"' || c === "'") && /[\s:[{,-]/.test(before)) {
        quote = c;
      } else if (c === "#" && /\s/.test(before)) {
        lines.push(index + 1);
        return;
      }
    }
  });
  return lines;
}
