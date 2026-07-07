/** Supported input data formats. */
export type Format = "csv" | "tsv" | "json" | "ndjson" | "parquet";

/** Output rendering formats for query results. */
export type OutputFormat = "table" | "json" | "ndjson" | "csv" | "md";

/** A single column's name and DuckDB logical type (e.g. "VARCHAR", "BIGINT"). */
export interface ColumnMeta {
  name: string;
  type: string;
}

/** The materialized result of running a query. */
export interface QueryResult {
  columns: ColumnMeta[];
  /** Rows as arrays aligned to `columns`. Values are already JS-native. */
  rows: unknown[][];
}

/** A data source discovered in a query and registered with the engine. */
export interface Source {
  /** The alias exposed to SQL (e.g. `users` and `users.csv`). */
  alias: string;
  /** Absolute or relative path / glob passed to DuckDB. */
  path: string;
  format: Format;
}

/** Runtime options resolved from CLI flags. */
export interface RunOptions {
  format?: OutputFormat;
  /** Truncate wide cells to this many characters in table output. */
  maxColWidth: number;
  /** Force color on/off; undefined = auto-detect from TTY. */
  color?: boolean;
}
