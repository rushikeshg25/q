import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import type { ColumnMeta, Format, QueryResult } from "./types.js";
import { readerFor } from "./format.js";
import { discoverAndRewrite, quoteIdent, type BareResolver } from "./sources.js";

/**
 * Thin wrapper around an in-memory DuckDB connection. Owns source registration
 * (turning discovered files into views) and result materialization.
 */
export class Engine {
  private constructor(
    private readonly instance: DuckDBInstance,
    private readonly connection: DuckDBConnection,
  ) {}

  static async create(): Promise<Engine> {
    const instance = await DuckDBInstance.create(":memory:");
    const connection = await instance.connect();
    return new Engine(instance, connection);
  }

  /** Register a file/glob as a named view so SQL can reference `alias`. */
  async registerView(alias: string, format: Format, path: string): Promise<void> {
    const ddl = `CREATE OR REPLACE VIEW ${quoteIdent(alias)} AS SELECT * FROM ${readerFor(format, path)}`;
    await this.connection.run(ddl);
  }

  /**
   * Rewrite bare file references to view aliases, register those views, then
   * run the query and materialize the full result set.
   */
  async run(sql: string, resolveBare?: BareResolver): Promise<QueryResult> {
    const { sql: rewritten, sources } = discoverAndRewrite(sql, resolveBare);
    for (const source of sources) {
      await this.registerView(source.alias, source.format, source.path);
    }
    return this.materialize(rewritten);
  }

  /** Return the inferred schema (column name + type) of a single source. */
  async describe(format: Format, path: string): Promise<QueryResult> {
    return this.materialize(`DESCRIBE SELECT * FROM ${readerFor(format, path)}`);
  }

  private async materialize(sql: string): Promise<QueryResult> {
    const reader = await this.connection.runAndReadAll(sql);
    const names = reader.columnNames();
    const types = reader.columnTypes().map((t) => String(t));
    const columns: ColumnMeta[] = names.map((name, i) => ({
      name,
      type: types[i] ?? "",
    }));
    const rows = reader.getRows().map((row) => row.map(normalizeValue));
    return { columns, rows };
  }

  close(): void {
    this.connection.closeSync();
    this.instance.closeSync();
  }
}

/**
 * Convert DuckDB's returned values into plain, output-friendly JS values.
 * BigInts that fit safely become numbers; everything else is passed through
 * (renderers and the JSON encoder handle the remaining shapes).
 */
function normalizeValue(value: unknown): unknown {
  if (typeof value === "bigint") {
    return Number.isSafeInteger(Number(value)) ? Number(value) : value.toString();
  }
  return value;
}
