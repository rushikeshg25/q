import { describe, it, expect } from "vitest";
import { formatResult, defaultFormat } from "../src/render/output.js";
import type { QueryResult } from "../src/types.js";

const result: QueryResult = {
  columns: [
    { name: "name", type: "VARCHAR" },
    { name: "age", type: "BIGINT" },
    { name: "note", type: "VARCHAR" },
  ],
  rows: [
    ["Ada", 36, null],
    ["O'Brien", 41, "has, comma"],
  ],
};

const opts = { color: false, maxColWidth: 40 };

describe("defaultFormat", () => {
  it("is a table for a TTY and csv otherwise", () => {
    expect(defaultFormat(true)).toBe("table");
    expect(defaultFormat(false)).toBe("csv");
  });
});

describe("formatResult", () => {
  it("renders a table with a box border and footer", () => {
    const out = formatResult(result, { ...opts, format: "table" });
    expect(out).toContain("┌");
    expect(out).toContain("│ name");
    expect(out).toContain("NULL");
    expect(out).toContain("2 rows × 3 cols");
  });

  it("emits valid json", () => {
    const out = formatResult(result, { ...opts, format: "json" });
    expect(JSON.parse(out)).toEqual([
      { name: "Ada", age: 36, note: null },
      { name: "O'Brien", age: 41, note: "has, comma" },
    ]);
  });

  it("emits one json object per line for ndjson", () => {
    const out = formatResult(result, { ...opts, format: "ndjson" });
    const lines = out.split("\n");
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0]!)).toMatchObject({ name: "Ada" });
  });

  it("quotes csv fields containing the delimiter", () => {
    const out = formatResult(result, { ...opts, format: "csv" });
    const lines = out.split("\n");
    expect(lines[0]).toBe("name,age,note");
    expect(lines[2]).toContain('"has, comma"');
  });

  it("escapes pipes in markdown", () => {
    const withPipe: QueryResult = {
      columns: [{ name: "x", type: "VARCHAR" }],
      rows: [["a|b"]],
    };
    const out = formatResult(withPipe, { ...opts, format: "md" });
    expect(out).toContain("a\\|b");
    expect(out.split("\n")[1]).toBe("| --- |");
  });
});
