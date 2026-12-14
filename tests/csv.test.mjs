import assert from "node:assert/strict";
import test from "node:test";
import { toCsv } from "../lib/csv.ts";

test("cells that a spreadsheet would run as formulas are neutralised", () => {
  const [, row] = toCsv([{ a: "=HYPERLINK(\"x\")", b: "+1", c: "-cmd", d: "@SUM(A1)", e: "\tx" }]).split("\n");
  for (const cell of row.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)) assert.match(cell.replace(/^"/, ""), /^'/);
});

test("separators, quotes and line breaks stay inside one quoted cell", () => {
  assert.equal(toCsv([{ a: "x,y", b: "say \"hi\"", c: "line\nbreak", d: "lone\rreturn" }]).split("\n")[1].startsWith("\"x,y\",\"say \"\"hi\"\"\""), true);
  assert.equal(toCsv([{ d: "lone\rreturn" }]), "d\n\"lone\rreturn\"");
});

test("negative numbers stay numeric", () => {
  assert.equal(toCsv([{ mrr: -1500, text: "-1500", delta: "-2.5" }]), "mrr,text,delta\n-1500,-1500,-2.5");
});

test("plain values and empty cells are written as is", () => {
  assert.equal(toCsv([{ name: "Merkez", count: 12, empty: null }]), "name,count,empty\nMerkez,12,");
});
