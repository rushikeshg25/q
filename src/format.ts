import type { Format } from "./types.js";

/** Map of lowercased file extension -> data format. */
const EXT_MAP: Record<string, Format> = {
  csv: "csv",
  tsv: "tsv",
  tab: "tsv",
  json: "json",
  ndjson: "ndjson",
  jsonl: "ndjson",
  parquet: "parquet",
  pq: "parquet",
};

/**
 * Detect the data format of a path from its extension. Handles a trailing
 * compression suffix (e.g. `access.json.gz` -> json). Returns `undefined`
 * when the extension is unknown so callers can fall back to sniffing.
 */
export function detectFormatFromPath(path: string): Format | undefined {
  const base = path.split(/[\\/]/).pop() ?? path;
  const parts = base.toLowerCase().split(".");
  if (parts.length < 2) return undefined;

  let ext = parts.pop()!;
  // Peek past a compression suffix: foo.csv.gz -> use "csv".
  if (ext === "gz" || ext === "zst" || ext === "bz2") {
    ext = parts.pop() ?? ext;
  }
  return EXT_MAP[ext];
}

/**
 * Sniff a format from a leading chunk of raw content. Used for stdin and for
 * files with no useful extension.
 *   - `{` or `[` as the first non-space char -> JSON family.
 *     Multiple top-level objects / one-per-line -> ndjson, else json.
 *   - Otherwise delimiter frequency decides csv vs tsv.
 */
export function sniffFormat(sample: string): Format {
  const trimmed = sample.replace(/^﻿/, "").trimStart();
  const first = trimmed[0];

  if (first === "[") return "json";
  if (first === "{") {
    // Newline-delimited objects are ndjson; a single/pretty object is json.
    const lines = trimmed.split("\n").filter((l) => l.trim().length > 0);
    const objectLines = lines.filter((l) => l.trimStart().startsWith("{"));
    return objectLines.length > 1 ? "ndjson" : "json";
  }

  const firstLine = trimmed.split("\n", 1)[0] ?? "";
  const tabs = (firstLine.match(/\t/g) ?? []).length;
  const commas = (firstLine.match(/,/g) ?? []).length;
  return tabs > commas ? "tsv" : "csv";
}

/**
 * Build the DuckDB table function call that reads a given path in the given
 * format. Relies on DuckDB's `*_auto` readers for schema inference.
 */
export function readerFor(format: Format, path: string): string {
  const p = escapeSqlLiteral(path);
  switch (format) {
    case "csv":
      return `read_csv_auto('${p}')`;
    case "tsv":
      return `read_csv_auto('${p}', delim='\\t')`;
    case "json":
      return `read_json_auto('${p}')`;
    case "ndjson":
      return `read_json_auto('${p}', format='newline_delimited')`;
    case "parquet":
      return `read_parquet('${p}')`;
  }
}

/** Escape a string for safe interpolation inside a single-quoted SQL literal. */
export function escapeSqlLiteral(value: string): string {
  return value.replace(/'/g, "''");
}
