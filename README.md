# q — SQL over your files

Run real SQL directly against **CSV, TSV, JSON, NDJSON and Parquet** files — no
database, no setup, no import step. `q` is a thin, ergonomic layer over
[DuckDB](https://duckdb.org): you get full SQL (joins, window functions,
aggregates, CTEs) and it streams files far larger than memory.

```console
$ q "select city, count(*) n, round(avg(age),1) avg_age
     from users.csv group by city order by n desc"
┌──────────┬───┬─────────┐
│ city     │ n │ avg_age │
├──────────┼───┼─────────┤
│ London   │ 3 │    30.7 │
│ New York │ 2 │    51.0 │
│ Boston   │ 1 │    48.0 │
└──────────┴───┴─────────┘
3 rows × 3 cols
```

## Why

Inspecting a data file usually means a spreadsheet, a throwaway script, or a
tangle of `jq`/`awk`. `q` lets you just write SQL:

- **Reference files by name.** `from users.csv` — or even `from users` — just
  works. No `CREATE TABLE`, no `COPY`.
- **Join across formats.** `users.csv JOIN events.ndjson` in one query.
- **Globs.** `from 'logs/*.csv'` reads and unions every match.
- **Pipe anything in.** `cat data.json | q "select ... from data"`.
- **Output that fits the destination.** A pretty table in your terminal, clean
  CSV/JSON when piped.

## Install

```bash
npm install -g @rushikeshg25/q
```

Requires Node 18+. DuckDB ships as a prebuilt binary, so there is no native
build step.

## Usage

```
q [sql] [options]

Options:
  -f, --format <fmt>      output format: table|json|ndjson|csv|md
  --schema <file>         print the inferred column schema of a file
  --head <file>           preview the first rows of a file
  -n, --limit <n>         row limit for --head (default: 10)
  -w, --max-col-width <n> max column width in table output (default: 40)
  --no-color              disable colored output
  -h, --help              show help
```

### Examples

```bash
# Filter, order, limit
q "select * from users.csv where age > 30 order by age desc limit 10"

# Group by / aggregate
q "select city, count(*) n from users.csv group by city order by n desc"

# Join a CSV against newline-delimited JSON
q "select u.name, count(*) c
   from users.csv u join events.ndjson e on e.uid = u.id
   group by u.name order by c desc"

# Union every matching file
q "select level, count(*) from 'logs/*.csv' group by level"

# Pipe stdin in as the table `data`
cat access.ndjson | q "select status, count(*) from data group by status"

# Inspect a file
q --schema events.ndjson
q --head sales.tsv -n 20

# Machine-readable output
q -f json "select * from users.csv" | jq '.[0]'
```

## How it works

`q` scans your query for references that look like files (a bare `users.csv`, a
quoted path, or a glob), rewrites each to a DuckDB reader
(`read_csv_auto`, `read_json_auto`, `read_parquet`, …) exposed as a named view,
then runs the rewritten SQL on an in-memory DuckDB connection. Format is
detected from the file extension, or by sniffing the content for stdin.

Everything else in your SQL — identifiers, subqueries, function calls, CTEs — is
left untouched.

## Supported formats

| Format  | Extensions              | Reader            |
| ------- | ----------------------- | ----------------- |
| CSV     | `.csv`                  | `read_csv_auto`   |
| TSV     | `.tsv`, `.tab`          | `read_csv_auto`   |
| JSON    | `.json`                 | `read_json_auto`  |
| NDJSON  | `.ndjson`, `.jsonl`     | `read_json_auto`  |
| Parquet | `.parquet`, `.pq`       | `read_parquet`    |

A trailing `.gz` / `.zst` / `.bz2` is recognized and handled by DuckDB.

## Development

```bash
npm install
npm run dev -- "select 1"   # run from source
npm run build               # bundle to dist/
npm test                    # vitest
npm run typecheck
```

## License

MIT © rushikeshg25
