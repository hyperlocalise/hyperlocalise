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
import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it } from "vite-plus/test";

import { errorLogFieldsWithoutMessage, safeErrorLogFields } from "./safe-error-log-fields";

describe("safeErrorLogFields", () => {
  it("keeps the query and the Postgres code of a failed query, but no values", () => {
    const cause = Object.assign(new Error('invalid input syntax for type uuid: "Hello Anna"'), {
      code: "22P02",
      severity: "ERROR",
    });
    const fields = safeErrorLogFields(
      new DrizzleQueryError("select 1 where a = $1", ["Hello Anna"], cause),
    );

    expect(fields.errorMessage).toBe("Failed query: select 1 where a = $1");
    expect(fields.causeCode).toBe("22P02");
    expect(JSON.stringify(fields)).not.toContain("Anna");
  });

  it("leaves out a parser's message, which quotes the text", () => {
    let thrown: unknown;
    try {
      JSON.parse("Hello Anna");
    } catch (error) {
      thrown = error;
    }

    const fields = safeErrorLogFields(thrown);

    expect(fields.errorName).toBe("SyntaxError");
    expect(JSON.stringify(fields)).not.toContain("Anna");
  });

  it("keeps the message, status and place of other errors", () => {
    const fields = safeErrorLogFields(
      Object.assign(new Error("Too many requests"), { statusCode: 429 }),
    );

    expect(fields).toMatchObject({ errorMessage: "Too many requests", errorStatus: 429 });
    expect(fields.errorStack).toContain("safe-error-log-fields.test");
  });

  it("does not log a thrown value that is not an error", () => {
    expect(safeErrorLogFields("Hello Anna")).toEqual({ errorName: "string" });
  });
});

describe("errorLogFieldsWithoutMessage", () => {
  it("keeps where it failed and drops what the messages quote", () => {
    const error = new Error("failed to extract entries from private-plan.json", {
      cause: new Error("unexpected token in Secret launch"),
    });

    const fields = errorLogFieldsWithoutMessage(error);

    expect(fields).toMatchObject({ errorName: "Error", causeName: "Error" });
    expect(fields.errorStack).toContain("safe-error-log-fields.test");
    expect(JSON.stringify(fields)).not.toMatch(/private-plan|Secret launch/);
  });
});
