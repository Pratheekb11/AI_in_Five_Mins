import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Next's SWC drops the leading space of a JSX text run that spans lines and
 * contains an HTML entity: `<strong>Why:</strong> on chapter 1&rsquo;s` on one
 * line, more text on the next, ships as "Why:on chapter 1's". Such a run must
 * start with an explicit `{" "}` instead.
 */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

export function lostSpaces(path: string): string[] {
  const text = readFileSync(path, "utf8");
  const src = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const hits: string[] = [];
  const walk = (n: ts.Node) => {
    if (ts.isJsxText(n)) {
      const raw = text.slice(n.pos, n.end);
      const first = raw.split("\n")[0];
      if (raw.includes("\n") && /&[#\w]+;/.test(raw) && /^[ \t]+\S/.test(first)) {
        const { line } = src.getLineAndCharacterOfPosition(n.pos);
        hits.push(`${path}:${line + 1}: ${first.trim().slice(0, 40)}`);
      }
    }
    n.forEachChild(walk);
  };
  walk(src);
  return hits;
}

describe("JSX text keeps its leading space", () => {
  it("no multi-line text run with an entity starts with a bare space", () => {
    expect(files("src").flatMap(lostSpaces)).toEqual([]);
  });
});
