/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { inspect } from "node:util";

import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { pgTable, text } from "drizzle-orm/pg-core";
import type { Client } from "pg";
import { describe, expect, it } from "vite-plus/test";

import { hideValuesInQueryErrors } from "./hide-query-values";

const people = pgTable("people", { name: text("name") });

function databaseThatFails(cause: Error) {
  hideValuesInQueryErrors();
  const query = async (statement: string | { text: string }) => {
    if (typeof statement === "object" && statement.text.includes("people")) {
      throw cause;
    }
    return { rows: [] };
  };
  return drizzle({ client: { query } as unknown as Client });
}

async function failure(run: () => PromiseLike<unknown>): Promise<Error> {
  try {
    await run();
  } catch (error) {
    return error as Error;
  }
  throw new Error("the query did not fail");
}

describe("hideValuesInQueryErrors", () => {
  it("keeps the query, cause and stack of a failed query, but no values", async () => {
    const db = databaseThatFails(new Error("timeout exceeded when trying to connect"));

    const error = await failure(() =>
      db.select().from(people).where(eq(people.name, "sample-value")),
    );

    expect(error.message).toBe(
      'Failed query: select "name" from "people" where "people"."name" = $1',
    );
    expect(error.stack).toContain('"people"."name" = $1\n    at ');
    expect(error.cause).toHaveProperty("message", "timeout exceeded when trying to connect");
    // What `console.error` and Next.js print.
    expect(inspect(error, { depth: 10 })).not.toMatch(/sample-value|params/);
  });

  it("covers queries in a transaction", async () => {
    const db = databaseThatFails(new Error("timed out"));

    const error = await failure(() =>
      db.transaction((tx) => tx.insert(people).values({ name: "sample-value" })),
    );

    expect(inspect(error, { depth: 10 })).not.toContain("sample-value");
  });

  it("keeps the code of a refused value, but not the value Postgres quotes", async () => {
    const duplicate = Object.assign(new Error("duplicate key value violates unique constraint"), {
      code: "23505",
      constraint: "people_name_key",
      detail: "Key (name)=(sample-value) already exists.",
    });
    const invalid = Object.assign(new Error('invalid input syntax for type uuid: "sample-value"'), {
      code: "22P02",
      where: "unnamed portal parameter $1 = 'sample-value'",
    });

    const errors: Error[] = [];
    for (const cause of [duplicate, invalid]) {
      const db = databaseThatFails(cause);
      errors.push(await failure(() => db.insert(people).values({ name: "sample-value" })));
    }

    expect(errors[0]?.cause).toMatchObject({ code: "23505", constraint: "people_name_key" });
    expect(errors[1]?.cause).toMatchObject({ code: "22P02", message: "Postgres refused a value" });
    expect(inspect(errors, { depth: 10 })).not.toContain("sample-value");
  });
});
