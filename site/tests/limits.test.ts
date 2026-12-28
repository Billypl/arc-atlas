// Pilnuje rozmiaru kodu z CLAUDE.md: długość pliku, szerokość linii i jedna instrukcja w linii.
// Starsze pliki ponad limitem są w limits.json, a ich liczby mogą tylko maleć: `npm run limits` je obniża.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseSync } from "vite";
import { describe, expect, it } from "vitest";

const SITE = fileURLToPath(new URL("..", import.meta.url));
const LIST = fileURLToPath(new URL("limits.json", import.meta.url));
const MAX_WIDTH = 140;
/** Ile wolno: linii w pliku, linii szerszych niż MAX_WIDTH, instrukcji dopisanych w tej samej linii. */
const LIMIT = { lines: 300, wide: 0, packed: 0 };

type Metric = keyof typeof LIMIT;
type Counts = Record<Metric, number>;
type Listed = Record<string, Partial<Counts>>;
type Node = { type: string; start: number; end: number } & Record<string, unknown>;

const METRICS = Object.keys(LIMIT) as Metric[];
const isNode = (value: unknown): value is Node => typeof (value as Node | null)?.type === "string";

function children(node: Node): Node[] {
  return Object.values(node).flat().filter(isNode);
}

/** Instrukcje albo pola klasy, które stoją jedno po drugim. Krótki interfejs w jednej linii jest w porządku. */
function siblings(node: Node): Node[] {
  if (node.type === "TSInterfaceBody") return [];
  const list = node.type === "SwitchCase" ? node.consequent : node.body;
  return Array.isArray(list) ? list.filter(isNode) : [];
}

/** Liczy instrukcje zaczynające się w linii, w której skończyła się poprzednia, oraz wyrażenia sklejone przecinkiem. */
export function countPacked(name: string, code: string): number {
  const { program, errors } = parseSync(name, code);
  if (errors.length) throw new Error(`${name}: ${errors[0].message}`);

  const sameLine = (a: Node, b: Node): boolean => !code.slice(a.end, b.start).includes("\n");
  let packed = 0;
  const visit = (node: Node, parent: Node | null): void => {
    const list = siblings(node);
    packed += list.filter((next, i) => i > 0 && sameLine(list[i - 1], next)).length;
    if (node.type === "SequenceExpression" && parent?.type !== "ForStatement") {
      packed += (node.expressions as Node[]).length - 1;
    }
    for (const child of children(node)) visit(child, node);
  };
  visit(program as unknown as Node, null);
  return packed;
}

function measure(name: string, code: string): Counts {
  const lines = code.replace(/\n$/, "").split("\n");
  return {
    lines: lines.length,
    wide: lines.filter(line => [...line].length > MAX_WIDTH).length,
    packed: countPacked(name, code),
  };
}

/** Kod strony, także jeszcze niedodany do gita. Bez testów i tekstów interfejsu. */
function codeFiles(): string[] {
  const args = ["ls-files", "--cached", "--others", "--exclude-standard", "--deduplicate", "--", "*.ts", "*.js", "*.mjs"];
  const all = execFileSync("git", args, { cwd: SITE, encoding: "utf8" }).split("\n").filter(Boolean);
  const deleted = execFileSync("git", ["ls-files", "--deleted"], { cwd: SITE, encoding: "utf8" }).split("\n");
  const isExempt = (name: string): boolean => /^tests\/|\.test\.ts$|(^|\/)(en|pl)\.ts$/.test(name);
  return all.filter(name => !deleted.includes(name) && !isExempt(name));
}

function current(): Record<string, Counts> {
  return Object.fromEntries(codeFiles().map(name => [name, measure(name, readFileSync(SITE + name, "utf8"))]));
}

/** Zostawia na liście tylko to, co nadal jest ponad limitem, i nigdy nie podnosi liczby. */
function lowered(listed: Listed, now: Record<string, Counts>): Listed {
  const result: Listed = {};
  for (const [name, old] of Object.entries(listed)) {
    const over = METRICS.filter(m => old[m] !== undefined && now[name]?.[m] > LIMIT[m]);
    if (over.length) result[name] = Object.fromEntries(over.map(m => [m, Math.min(old[m]!, now[name][m])]));
  }
  return result;
}

function problems(listed: Listed, now: Record<string, Counts>): string[] {
  const found: string[] = [];
  for (const [name, counts] of Object.entries(now)) {
    for (const metric of METRICS) {
      const allowed = listed[name]?.[metric] ?? LIMIT[metric];
      if (counts[metric] > allowed) found.push(`${name}: ${metric} ${counts[metric]}, allowed ${allowed}. Extract, don't squeeze.`);
    }
  }
  return found;
}

describe("size limits", () => {
  it("counts packed statements", () => {
    const packed = (code: string): number => countPacked("x.ts", code);
    expect(packed("a();\nb();")).toBe(0);
    expect(packed("if (a) return1();\nfor (let i = 0, j = 1; i < j; i++, j--) a();")).toBe(0);
    expect(packed("const f = (x: number) => { a(x); };")).toBe(0);
    expect(packed("a(); b(); c();")).toBe(2);
    expect(packed("const f = () => { a(); b(); };")).toBe(1);
    expect(packed("switch (a) {\n  case 1: b(); break;\n}")).toBe(1);
    expect(packed("if (a) b(), c();")).toBe(1);
    expect(packed("class A { x = 1; y = 2 }")).toBe(1);
    expect(packed("interface A { x: number; y: number }")).toBe(0);
    expect(packed("const s = 'a; b; c'; // d; e")).toBe(0);
  });

  it("holds in every file, and the list only shrinks", () => {
    const now = current();
    const listed = JSON.parse(readFileSync(LIST, "utf8")) as Listed;
    expect(problems(listed, now)).toEqual([]);

    const tight = lowered(listed, now);
    if (process.env.LOWER_LIMITS) writeFileSync(LIST, JSON.stringify(tight, null, 2) + "\n");
    else expect(listed, "the code got smaller: run `npm run limits`").toEqual(tight);
  });
});
