import pc from "picocolors";
import type { ColumnMeta, QueryResult } from "../types.js";

const NUMERIC_TYPE_RE =
  /^(TINYINT|SMALLINT|INTEGER|BIGINT|HUGEINT|UTINYINT|USMALLINT|UINTEGER|UBIGINT|FLOAT|DOUBLE|DECIMAL|REAL)/i;

export interface TableOptions {
  maxColWidth: number;
  color: boolean;
}

/** Render a query result as a box-drawing table for terminal display. */
export function renderTable(result: QueryResult, opts: TableOptions): string {
  const { columns, rows } = result;
  const c = colorizer(opts.color);

  if (columns.length === 0) return c.dim("(no columns)");

  const numeric = columns.map((col) => NUMERIC_TYPE_RE.test(col.type));
  const cells = rows.map((row) => row.map((v) => formatCell(v)));

  const widths = columns.map((col, i) => {
    let w = displayWidth(col.name);
    for (const row of cells) w = Math.max(w, displayWidth(row[i] ?? ""));
    return Math.min(w, opts.maxColWidth);
  });

  const top = borderRow("┌", "┬", "┐", widths, c);
  const sep = borderRow("├", "┼", "┤", widths, c);
  const bottom = borderRow("└", "┴", "┘", widths, c);

  const header = dataRow(
    columns.map((col) => col.name),
    widths,
    numeric,
    c,
    (s) => c.bold(c.cyan(s)),
  );

  const body = cells.map((row) =>
    dataRow(row, widths, numeric, c, (s, isNull) =>
      isNull ? c.dim(s) : s,
    ),
  );

  const lines = [top, header, sep, ...body, bottom];
  const footer = c.dim(
    `${rows.length} row${rows.length === 1 ? "" : "s"} × ${columns.length} col${columns.length === 1 ? "" : "s"}`,
  );
  return [...lines, footer].join("\n");
}

/** NULL sentinel used so renderers can distinguish it from the string "NULL". */
const NULL = "\0NULL\0";

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return NULL;
  if (typeof value === "object") return JSON.stringify(value, jsonReplacer);
  return String(value);
}

function dataRow(
  values: string[],
  widths: number[],
  numeric: boolean[],
  c: Colorizer,
  style: (s: string, isNull: boolean) => string,
): string {
  const cells = values.map((raw, i) => {
    const isNull = raw === NULL;
    const text = isNull ? "NULL" : raw;
    const truncated = truncate(text, widths[i] ?? 0);
    const padded = (numeric[i] ?? false)
      ? truncated.padStart(widths[i] ?? 0)
      : truncated.padEnd(widths[i] ?? 0);
    return ` ${style(padded, isNull)} `;
  });
  return c.dim("│") + cells.join(c.dim("│")) + c.dim("│");
}

function borderRow(
  left: string,
  mid: string,
  right: string,
  widths: number[],
  c: Colorizer,
): string {
  const segments = widths.map((w) => "─".repeat(w + 2));
  return c.dim(left + segments.join(mid) + right);
}

function truncate(text: string, width: number): string {
  if (displayWidth(text) <= width) return text;
  if (width <= 1) return "…".slice(0, width);
  return text.slice(0, width - 1) + "…";
}

/** Approximate printed width, treating most CJK/wide chars as 2 columns. */
function displayWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    w += code >= 0x1100 && isWide(code) ? 2 : 1;
  }
  return w;
}

function isWide(code: number): boolean {
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0x1f300 && code <= 0x1faff)
  );
}

export function jsonReplacer(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? value.toString() : value;
}

interface Colorizer {
  dim: (s: string) => string;
  bold: (s: string) => string;
  cyan: (s: string) => string;
}

function colorizer(enabled: boolean): Colorizer {
  if (enabled) return { dim: pc.dim, bold: pc.bold, cyan: pc.cyan };
  const id = (s: string) => s;
  return { dim: id, bold: id, cyan: id };
}
