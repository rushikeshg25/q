import { describe, it, expect } from "vitest";
import {
  detectFormatFromPath,
  sniffFormat,
  readerFor,
  escapeSqlLiteral,
} from "../src/format.js";

describe("detectFormatFromPath", () => {
  it("maps common extensions", () => {
    expect(detectFormatFromPath("users.csv")).toBe("csv");
    expect(detectFormatFromPath("data.tsv")).toBe("tsv");
    expect(detectFormatFromPath("a.json")).toBe("json");
    expect(detectFormatFromPath("a.ndjson")).toBe("ndjson");
    expect(detectFormatFromPath("a.jsonl")).toBe("ndjson");
    expect(detectFormatFromPath("a.parquet")).toBe("parquet");
  });

  it("looks past a compression suffix", () => {
    expect(detectFormatFromPath("access.json.gz")).toBe("json");
    expect(detectFormatFromPath("big.csv.zst")).toBe("csv");
  });

  it("returns undefined for unknown or extensionless paths", () => {
    expect(detectFormatFromPath("README")).toBeUndefined();
    expect(detectFormatFromPath("notes.txt")).toBeUndefined();
  });

  it("handles nested paths", () => {
    expect(detectFormatFromPath("logs/2026/day.csv")).toBe("csv");
  });
});

describe("sniffFormat", () => {
  it("detects a json array", () => {
    expect(sniffFormat('  [ {"a":1} ]')).toBe("json");
  });

  it("distinguishes ndjson from a single json object", () => {
    expect(sniffFormat('{"a":1}\n{"a":2}\n')).toBe("ndjson");
    expect(sniffFormat('{\n  "a": 1\n}')).toBe("json");
  });

  it("falls back to delimiter frequency", () => {
    expect(sniffFormat("a,b,c\n1,2,3")).toBe("csv");
    expect(sniffFormat("a\tb\tc\n1\t2\t3")).toBe("tsv");
  });
});

describe("readerFor", () => {
  it("builds the right table function", () => {
    expect(readerFor("csv", "u.csv")).toBe("read_csv_auto('u.csv')");
    expect(readerFor("tsv", "u.tsv")).toContain("delim='\\t'");
    expect(readerFor("json", "u.json")).toBe("read_json_auto('u.json')");
    expect(readerFor("ndjson", "u.ndjson")).toContain("newline_delimited");
    expect(readerFor("parquet", "u.parquet")).toBe("read_parquet('u.parquet')");
  });

  it("escapes quotes in the path", () => {
    expect(readerFor("csv", "o'brien.csv")).toBe("read_csv_auto('o''brien.csv')");
  });
});

describe("escapeSqlLiteral", () => {
  it("doubles single quotes", () => {
    expect(escapeSqlLiteral("it's")).toBe("it''s");
  });
});
