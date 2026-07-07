import type { OutputFormat, QueryResult } from "../types.js";
import { renderTable, jsonReplacer } from "./table.js";

export interface OutputOptions {
  format: OutputFormat;
  color: boolean;
  maxColWidth: number;
}

/** Serialize a query result in the requested output format. */
export function formatResult(result: QueryResult, opts: OutputOptions): string {
  switch (opts.format) {
    case "table":
      return renderTable(result, { maxColWidth: opts.maxColWidth, color: opts.color });
    case "json":
      return toJson(result);
    case "ndjson":
      return toNdjson(result);
    case "csv":
      return toDelimited(result, ",");
    case "md":
      return toMarkdown(result);
  }
}

/**
 * Choose a sensible default output format: pretty tables when writing to an
 * interactive terminal, machine-readable CSV when piped or redirected.
 */
export function defaultFormat(isTTY: boolean): OutputFormat {
  return isTTY ? "table" : "csv";
}

function toObjects(result: QueryResult): Record<string, unknown>[] {
  return result.rows.map((row) => {
    const obj: Record<string, unknown> = {};
    result.columns.forEach((col, i) => {
      obj[col.name] = row[i] ?? null;
    });
    return obj;
  });
}

function toJson(result: QueryResult): string {
  return JSON.stringify(toObjects(result), jsonReplacer, 2);
}

function toNdjson(result: QueryResult): string {
  return toObjects(result)
    .map((obj) => JSON.stringify(obj, jsonReplacer))
    .join("\n");
}

function toDelimited(result: QueryResult, delim: string): string {
  const header = result.columns.map((c) => csvField(c.name, delim)).join(delim);
  const lines = result.rows.map((row) =>
    row.map((v) => csvField(stringify(v), delim)).join(delim),
  );
  return [header, ...lines].join("\n");
}

function toMarkdown(result: QueryResult): string {
  const header = `| ${result.columns.map((c) => mdEscape(c.name)).join(" | ")} |`;
  const rule = `| ${result.columns.map(() => "---").join(" | ")} |`;
  const body = result.rows.map(
    (row) => `| ${row.map((v) => mdEscape(stringify(v))).join(" | ")} |`,
  );
  return [header, rule, ...body].join("\n");
}

function stringify(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "object") return JSON.stringify(value, jsonReplacer);
  return String(value);
}

function csvField(value: string, delim: string): string {
  if (value.includes(delim) || value.includes("\n") || value.includes('"')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function mdEscape(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n/g, "<br>");
}
