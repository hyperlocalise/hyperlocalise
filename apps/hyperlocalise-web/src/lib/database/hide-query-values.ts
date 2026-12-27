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
import type { DrizzleQueryError } from "drizzle-orm/errors";
import { PgPreparedQuery } from "drizzle-orm/pg-core";

/** Not `instanceof`: a bundle can hold two copies of the class. */
function isQueryError(error: unknown): error is DrizzleQueryError {
  return (
    error instanceof Error &&
    "query" in error &&
    typeof error.query === "string" &&
    "params" in error
  );
}

/** Postgres quotes the refused value in the message of these errors, "data exceptions". */
const DATA_EXCEPTION = /^22[0-9A-Z]{3}$/;

function replaceMessage(error: Error, message: string) {
  const { message: previous, stack } = error;
  error.message = message;
  // A function, because the query's "$1" would be read as a pattern in a replacement string.
  error.stack = stack?.replace(previous, () => message);
}

/** Removes the values from what Postgres answered: `detail` names them, as in "Key (name)=(…)". */
function hidePostgresValues(error: Error) {
  Reflect.deleteProperty(error, "detail");
  Reflect.deleteProperty(error, "where");

  const code = "code" in error ? error.code : undefined;
  if (typeof code === "string" && DATA_EXCEPTION.test(code)) {
    replaceMessage(error, "Postgres refused a value");
  }
}

/**
 * Removes the values a failed query was sent from its error, and keeps the query, the cause, the
 * SQLSTATE code and the stack. The error itself is changed, so callers still see the same one.
 */
export function hideQueryValues(error: unknown): unknown {
  if (isQueryError(error)) {
    replaceMessage(error, `Failed query: ${error.query}`);
    Reflect.deleteProperty(error, "params");
    if (error.cause instanceof Error) {
      hidePostgresValues(error.cause);
    }
  }
  return error;
}

type QueryWithCache = (
  queryText: string,
  params: unknown[],
  run: () => unknown,
) => Promise<unknown>;

const HIDES_VALUES = Symbol.for("hyperlocalise.database.hidesQueryValues");

/**
 * Drizzle adds a query's parameters to the message of its error. This leaves them out for every
 * caller, as our logger does. Drizzle has no option for it, so this wraps the one method that
 * creates the error, also in transactions.
 */
export function hideValuesInQueryErrors() {
  const prototype = PgPreparedQuery.prototype as unknown as {
    queryWithCache: QueryWithCache;
    [HIDES_VALUES]?: boolean;
  };
  if (prototype[HIDES_VALUES]) {
    return;
  }

  const queryWithCache = prototype.queryWithCache;
  prototype.queryWithCache = async function (...args) {
    try {
      return await queryWithCache.apply(this, args);
    } catch (error) {
      throw hideQueryValues(error);
    }
  };
  prototype[HIDES_VALUES] = true;
}
