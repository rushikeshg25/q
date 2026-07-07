import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Engine } from "../src/engine.js";
import type { QueryResult } from "../src/types.js";

const F = "test/fixtures";

/** Turn a QueryResult into an array of plain row objects for easy assertions. */
function objects(r: QueryResult): Record<string, unknown>[] {
  return r.rows.map((row) => {
    const o: Record<string, unknown> = {};
    r.columns.forEach((c, i) => (o[c.name] = row[i]));
    return o;
  });
}

describe("Engine (end-to-end against fixtures)", () => {
  let engine: Engine;
  beforeAll(async () => {
    engine = await Engine.create();
  });
  afterAll(() => engine.close());

  it("runs a scalar query with no sources", async () => {
    const r = await engine.run("select 1 + 1 as two");
    expect(objects(r)).toEqual([{ two: 2 }]);
  });

  it("filters and orders a csv referenced by name", async () => {
    const r = await engine.run(
      `select name from ${F}/users.csv where age > 50 order by age desc`,
    );
    expect(objects(r)).toEqual([{ name: "Dennis" }, { name: "Linus" }]);
  });

  it("aggregates with group by", async () => {
    const r = await engine.run(
      `select city, count(*) n from ${F}/users.csv group by city order by n desc, city limit 1`,
    );
    expect(objects(r)).toEqual([{ city: "London", n: 3 }]);
  });

  it("joins a csv against an ndjson file", async () => {
    const r = await engine.run(
      `select u.name, count(*) c from ${F}/users.csv u
       join ${F}/events.ndjson e on e.uid = u.id
       group by u.name order by c desc, u.name limit 1`,
    );
    expect(objects(r)).toEqual([{ name: "Grace", c: 3 }]);
  });

  it("unions files via a glob", async () => {
    const r = await engine.run(`select count(*) n from '${F}/logs/*.csv'`);
    expect(objects(r)).toEqual([{ n: 7 }]);
  });

  it("reads a tab-separated file", async () => {
    const r = await engine.run(
      `select sum(units) u from ${F}/sales.tsv where region = 'East'`,
    );
    expect(objects(r)).toEqual([{ u: 280 }]);
  });

  it("describes a file's schema", async () => {
    const r = await engine.describe("ndjson", `${F}/events.ndjson`);
    const cols = objects(r).map((o) => o.column_name);
    expect(cols).toEqual(["uid", "action", "ms"]);
  });

  it("resolves a bare identifier through the resolver", async () => {
    const r = await engine.run("select count(*) n from users", (id) =>
      id === "users" ? { path: `${F}/users.csv`, format: "csv" } : null,
    );
    expect(objects(r)).toEqual([{ n: 8 }]);
  });
});
