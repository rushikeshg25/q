import { existsSync } from "node:fs";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { Command } from "commander";
import pc from "picocolors";
import { Engine } from "./engine.js";
import { detectFormatFromPath, sniffFormat, escapeSqlLiteral } from "./format.js";
import { formatResult, defaultFormat } from "./render/output.js";
import type { BareResolver } from "./sources.js";
import type { Format, OutputFormat } from "./types.js";

/** Extensions tried, in priority order, when resolving a bare `from users`. */
const BARE_EXT: [string, Format][] = [
  ["csv", "csv"],
  ["tsv", "tsv"],
  ["ndjson", "ndjson"],
  ["jsonl", "ndjson"],
  ["json", "json"],
  ["parquet", "parquet"],
];

/** Resolve a plain identifier to a matching file in the cwd, if one exists. */
const resolveBareFromCwd: BareResolver = (identifier) => {
  for (const [ext, format] of BARE_EXT) {
    const path = `${identifier}.${ext}`;
    if (existsSync(path)) return { path, format };
  }
  return null;
};

interface CliOptions {
  format?: string;
  schema?: string;
  head?: string;
  limit: string;
  color: boolean;
  maxColWidth: string;
}

const OUTPUT_FORMATS: OutputFormat[] = ["table", "json", "ndjson", "csv", "md"];

const program = new Command();

program
  .name("q")
  .description("Run SQL directly against CSV, JSON, NDJSON, TSV and Parquet files.")
  .argument("[sql]", "SQL query to run (reference files by name, e.g. users.csv)")
  .option("-f, --format <fmt>", `output format: ${OUTPUT_FORMATS.join("|")}`)
  .option("--schema <file>", "print the inferred column schema of a file")
  .option("--head <file>", "preview the first rows of a file")
  .option("-n, --limit <n>", "row limit for --head", "10")
  .option("-w, --max-col-width <n>", "max column width in table output", "40")
  .option("--no-color", "disable colored output")
  .addHelpText(
    "after",
    `
Examples:
  q "select * from users.csv where age > 30 order by age desc"
  q "select city, count(*) n from users.csv group by 1 order by n desc"
  cat events.ndjson | q "select status, count(*) from data group by status"
  q "select count(*) from 'logs/*.csv'"
  q --schema events.ndjson
  q --head sales.tsv -n 20
`,
  )
  .action((sql: string | undefined, options: CliOptions) => {
    run(sql, options).catch((err) => {
      fail(err);
    });
  });

program.parseAsync(process.argv);

async function run(sql: string | undefined, options: CliOptions): Promise<void> {
  const outputFormat = resolveFormat(options.format);
  const useColor =
    options.color && process.stdout.isTTY === true && !process.env.NO_COLOR;
  const maxColWidth = clampWidth(options.maxColWidth);

  const engine = await Engine.create();
  const cleanup: string[] = [];
  try {
    if (options.schema) {
      const { format, path } = await resolveSource(options.schema);
      const result = await engine.describe(format, path);
      emit(result, outputFormat, useColor, maxColWidth);
      return;
    }

    if (options.head) {
      const n = clampLimit(options.limit);
      const result = await engine.run(
        `SELECT * FROM '${escapeSqlLiteral(options.head)}' LIMIT ${n}`,
      );
      emit(result, outputFormat, useColor, maxColWidth);
      return;
    }

    if (!sql || !sql.trim()) {
      program.help();
      return;
    }

    // Materialize piped input as a temp file exposed as `data` / `stdin`.
    if (needsStdin(sql)) {
      const stdin = await readStdin();
      if (stdin !== null) {
        const format = sniffFormat(stdin.slice(0, 4096));
        const path = join(tmpdir(), `q-stdin-${randomBytes(6).toString("hex")}.${format}`);
        await writeFile(path, stdin);
        cleanup.push(path);
        await engine.registerView("data", format, path);
        await engine.registerView("stdin", format, path);
      }
    }

    const result = await engine.run(sql, resolveBareFromCwd);
    emit(result, outputFormat, useColor, maxColWidth);
  } finally {
    engine.close();
    for (const path of cleanup) {
      await unlink(path).catch(() => {});
    }
  }
}

function emit(
  result: Parameters<typeof formatResult>[0],
  format: OutputFormat,
  color: boolean,
  maxColWidth: number,
): void {
  const out = formatResult(result, { format, color, maxColWidth });
  process.stdout.write(out + "\n");
}

function resolveFormat(requested: string | undefined): OutputFormat {
  if (!requested) return defaultFormat(process.stdout.isTTY === true);
  const normalized = requested.toLowerCase();
  if ((OUTPUT_FORMATS as string[]).includes(normalized)) {
    return normalized as OutputFormat;
  }
  throw new Error(
    `unknown --format '${requested}'. Expected one of: ${OUTPUT_FORMATS.join(", ")}`,
  );
}

/** Resolve a source path to a concrete format, sniffing when the extension is unknown. */
async function resolveSource(
  path: string,
): Promise<{ format: import("./types.js").Format; path: string }> {
  const byExt = detectFormatFromPath(path);
  if (byExt) return { format: byExt, path };
  const head = await readFile(path, "utf8").then((c) => c.slice(0, 4096));
  return { format: sniffFormat(head), path };
}

function needsStdin(sql: string): boolean {
  return /\b(data|stdin)\b/i.test(sql);
}

async function readStdin(): Promise<string | null> {
  if (process.stdin.isTTY) return null;
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer);
  }
  const buf = Buffer.concat(chunks);
  return buf.length ? buf.toString("utf8") : null;
}

function clampWidth(raw: string): number {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 4 ? n : 40;
}

function clampLimit(raw: string): number {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : 10;
}

function fail(err: unknown): never {
  const message = err instanceof Error ? err.message : String(err);
  const prefix = process.stderr.isTTY ? pc.red("error:") : "error:";
  process.stderr.write(`${prefix} ${message}\n`);
  process.exit(1);
}
