import { describe, it, expect } from "vitest";
import {
  discoverAndRewrite,
  aliasFromPath,
  quoteIdent,
} from "../src/sources.js";

describe("aliasFromPath", () => {
  it("strips directory and extension", () => {
    expect(aliasFromPath("data/users.csv")).toBe("users");
    expect(aliasFromPath("access.json.gz")).toBe("access");
  });

  it("sanitizes and guards leading digits", () => {
    expect(aliasFromPath("2026-sales.csv")).toBe("src_2026_sales");
    expect(aliasFromPath("weird name!.csv")).toBe("weird_name");
  });
});

describe("discoverAndRewrite", () => {
  it("rewrites a bare file reference to a view alias", () => {
    const { sql, sources } = discoverAndRewrite("select * from users.csv");
    expect(sql).toBe('select * from "users"');
    expect(sources).toEqual([{ path: "users.csv", format: "csv", alias: "users" }]);
  });

  it("handles quoted globs", () => {
    const { sql, sources } = discoverAndRewrite("select * from 'logs/*.csv'");
    expect(sql).toBe('select * from "logs"');
    expect(sources[0]).toMatchObject({ path: "logs/*.csv", format: "csv" });
  });

  it("supports joins across two formats and preserves the ON clause", () => {
    const { sql, sources } = discoverAndRewrite(
      "select * from users.csv u join events.ndjson e on e.uid = u.id",
    );
    expect(sql).toContain('from "users" u join "events" e on e.uid = u.id');
    expect(sources.map((s) => s.format).sort()).toEqual(["csv", "ndjson"]);
  });

  it("reuses one view when a file appears twice", () => {
    const { sources } = discoverAndRewrite(
      "select * from a.csv where x in (select x from a.csv)",
    );
    expect(sources).toHaveLength(1);
  });

  it("disambiguates aliases that collide", () => {
    const { sources } = discoverAndRewrite(
      "select * from a.csv join a.json on true",
    );
    const aliases = sources.map((s) => s.alias);
    expect(new Set(aliases).size).toBe(2);
    expect(aliases).toContain("a");
    expect(aliases).toContain("a_2");
  });

  it("leaves ordinary identifiers, functions and subqueries untouched", () => {
    const input =
      "with t as (select 1) select * from t join range(10) r on true";
    expect(discoverAndRewrite(input).sql).toBe(input);
    expect(discoverAndRewrite(input).sources).toHaveLength(0);
  });

  it("resolves a bare identifier via the injected resolver", () => {
    const { sources } = discoverAndRewrite("select * from users", (id) =>
      id === "users" ? { path: "users.csv", format: "csv" } : null,
    );
    expect(sources).toEqual([{ path: "users.csv", format: "csv", alias: "users" }]);
  });

  it("does not resolve bare identifiers with no matching file", () => {
    const { sql, sources } = discoverAndRewrite("select * from foo", () => null);
    expect(sql).toBe("select * from foo");
    expect(sources).toHaveLength(0);
  });
});

describe("quoteIdent", () => {
  it("escapes embedded double quotes", () => {
    expect(quoteIdent('we"ird')).toBe('"we""ird"');
  });
});
