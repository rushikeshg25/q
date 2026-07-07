import type { Format } from "./types.js";
import { detectFormatFromPath } from "./format.js";

/** A file/glob reference discovered in a query and how we expose it to SQL. */
export interface DiscoveredSource {
  /** Path or glob handed to DuckDB's reader (e.g. `logs/*.csv`). */
  path: string;
  format: Format;
  /** Sanitized identifier registered as a view (e.g. `users`). */
  alias: string;
}

export interface RewriteResult {
  /** SQL with bare file references replaced by their view aliases. */
  sql: string;
  sources: DiscoveredSource[];
}

/**
 * Resolves a plain identifier (e.g. `users`) to a file on disk when one exists
 * (e.g. `users.csv` in the cwd), so `from users` can stand in for the file.
 * Return null to leave the identifier untouched.
 */
export type BareResolver = (
  identifier: string,
) => { path: string; format: Format } | null;

const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

// Matches `FROM <ref>` / `JOIN <ref>` where <ref> is a single-quoted string
// or a bareword path token. We only ever rewrite the <ref>, never keywords or
// the alias/ON clause that follows.
const REF_RE = /\b(from|join)\s+('(?:[^']|'')*'|[^\s(),;]+)/gi;

const KNOWN_EXT_RE = /\.(csv|tsv|tab|json|ndjson|jsonl|parquet|pq)(\.(gz|zst|bz2))?$/i;

/**
 * Find every file/glob reference in a query and rewrite it to a stable view
 * alias. Quoted paths, bare `users.csv` tokens, and globs like `'logs/*.csv'`
 * are all supported; ordinary identifiers, subqueries, and function calls are
 * left untouched.
 */
export function discoverAndRewrite(
  sql: string,
  resolveBare?: BareResolver,
): RewriteResult {
  const byPath = new Map<string, DiscoveredSource>();
  const usedAliases = new Set<string>();

  const register = (path: string, format: Format, preferredAlias?: string) => {
    let source = byPath.get(path);
    if (!source) {
      const alias = preferredAlias ?? uniqueAlias(path, usedAliases);
      usedAliases.add(alias);
      source = { path, format, alias };
      byPath.set(path, source);
    }
    return source;
  };

  const rewritten = sql.replace(REF_RE, (full, keyword: string, ref: string) => {
    const parsed = parseRef(ref);
    if (parsed) {
      const source = register(parsed.path, parsed.format);
      return `${keyword} ${quoteIdent(source.alias)}`;
    }

    // A plain identifier may name a file in the cwd (e.g. `users` -> users.csv).
    if (resolveBare && IDENT_RE.test(ref)) {
      const resolved = resolveBare(ref);
      if (resolved) {
        register(resolved.path, resolved.format, ref);
        // The identifier already matches the view name; no rewrite needed.
      }
    }
    return full;
  });

  return { sql: rewritten, sources: [...byPath.values()] };
}

/** Interpret a matched reference as a file, or return null if it isn't one. */
function parseRef(ref: string): { path: string; format: Format } | null {
  let path = ref;
  const quoted = ref.startsWith("'") && ref.endsWith("'");
  if (quoted) {
    path = ref.slice(1, -1).replace(/''/g, "'");
  }

  const hasGlob = /[*?[\]]/.test(path);
  const looksLikeFile = KNOWN_EXT_RE.test(path);

  // A quoted token with a slash or glob but no known extension is still likely
  // a path; fall back to CSV only when we can't tell. Unquoted tokens must have
  // a recognized extension so we never mistake a plain identifier for a file.
  if (!looksLikeFile && !(quoted && (hasGlob || path.includes("/")))) {
    if (!hasGlob) return null;
  }

  const format = detectFormatFromPath(path) ?? "csv";
  return { path, format };
}

/** Derive a clean SQL identifier from a path's basename. */
export function aliasFromPath(path: string): string {
  const segments = path.split(/[\\/]/).filter(Boolean);
  const base = segments.pop() ?? path;

  let name = sanitizeSegment(base.replace(/\.(gz|zst|bz2)$/i, "").replace(/\.[^.]*$/, ""));

  // A glob basename (e.g. `*.csv`) sanitizes to nothing — fall back to the
  // nearest non-glob directory segment (`logs/*.csv` -> `logs`).
  if (!name) {
    for (let i = segments.length - 1; i >= 0 && !name; i--) {
      name = sanitizeSegment(segments[i]!);
    }
  }

  if (!name || /^[0-9]/.test(name)) name = `src_${name}`;
  return name;
}

function sanitizeSegment(segment: string): string {
  return segment.replace(/[^A-Za-z0-9_]/g, "_").replace(/^_+|_+$/g, "");
}

function uniqueAlias(path: string, used: Set<string>): string {
  const base = aliasFromPath(path);
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

/** Quote an identifier for use in SQL, escaping embedded double quotes. */
export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}
