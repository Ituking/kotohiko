import { describe, expect, test } from "vitest";
import { findScriptComments, findYamlComments } from "../scripts/comments.ts";

describe("findScriptComments", () => {
  test("finds line and block comments", () => {
    expect(findScriptComments("a();\n// x\nb(); /* y */")).toEqual([2, 3]);
  });

  test("ignores comment markers in strings, templates, and regexes", () => {
    const code = [
      "const a = \"http://x\" + '/* y */';",
      "const b = `//${c ? '//' : `/*`}//`;",
      "const d = /\\/\\//.test(e);",
      "const f = g / h / i;",
    ].join("\n");
    expect(findScriptComments(code)).toEqual([]);
  });

  test("finds a comment after division and after a template", () => {
    expect(findScriptComments("a / b // c\nconst d = `${e}` // f")).toEqual([
      1, 2,
    ]);
  });
});

describe("findYamlComments", () => {
  test("finds full-line and trailing comments", () => {
    expect(findYamlComments("# a\nb: c # d\ne: f")).toEqual([1, 2]);
  });

  test("allows version pins on SHA-pinned actions", () => {
    const pin = `      - uses: actions/checkout@${"a".repeat(40)} # v7.0.1`;
    expect(findYamlComments(pin)).toEqual([]);
  });

  test("ignores # inside quotes and words", () => {
    expect(findYamlComments('a: "#b"\nrun: echo "${latest#v}" c#d')).toEqual(
      [],
    );
  });
});
