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
import { create } from "@bufbuild/protobuf";
import { describe, expect, it } from "vite-plus/test";

import { QuerySchema, type Query } from "./gen/harmonia/v1/entities_pb";
import { ScopeKind, ScopeSchema } from "./gen/harmonia/v1/subscribe_pb";
import {
  editText,
  emptyCache,
  isStored,
  overlay,
  ownText,
  pendingEdit,
  scopeKey,
  type EditContext,
  type EditIntent,
} from "./replica";

const OWNER = { userId: "alice", organizationId: "org" };
const scope = create(ScopeSchema, {
  organizationId: "org",
  projectId: "project",
  kind: ScopeKind.PROJECT_QUERIES,
});
const saved = create(QuerySchema, {
  id: "query",
  title: "Old title",
  description: "Old description",
  status: "open",
  targetLocale: "fr",
  assigneeUserId: "ada",
  assigneeName: "Ada",
  translationKeyId: "key",
  keyName: "cart.title",
  sourceText: "Your basket",
  values: { priority: '"P0"', note: '"Hello"' },
  version: BigInt(5),
});

function shown(
  intent: EditIntent,
  { version, ...context }: EditContext & { version?: bigint } = {},
) {
  const cache = emptyCache();
  cache.queries.set(saved.id, saved);
  overlay(cache, pendingEdit(scope, intent, context), OWNER, version);
  return cache.queries.get(saved.id) as Query;
}

describe("an edit of a query that is not saved yet", () => {
  it("shows the changed fields, and leaves the others", () => {
    const query = shown({
      case: "updateQuery",
      value: { queryId: "query", title: "New title", targetLocale: "", status: "resolved" },
    });
    expect(query).toMatchObject({
      title: "New title",
      targetLocale: "",
      status: "resolved",
      description: "Old description",
      assigneeName: "Ada",
      keyName: "cart.title",
      version: BigInt(5),
    });
    expect(query.resolvedAt).toBeDefined();
    expect(saved.title).toBe("Old title");
  });

  it("leaves out what the writer started from, which only the server compares", () => {
    const value = { queryId: "query", title: "New title", baseTitle: "Old title" };
    expect(shown({ case: "updateQuery", value })).not.toHaveProperty("baseTitle");
  });

  it("names the new assignee, or nobody", () => {
    const assign = (assigneeUserId: string): EditIntent => ({
      case: "updateQuery",
      value: { queryId: "query", assigneeUserId },
    });
    expect(shown(assign("ben"), { assigneeName: "Ben" }).assigneeName).toBe("Ben");
    expect(shown(assign("")).assigneeName).toBe("");
  });

  it("does not show the old string beside a link to another one", () => {
    const value = { queryId: "query", translationKeyId: "other" };
    expect(shown({ case: "updateQuery", value })).toMatchObject({ keyName: "", sourceText: "" });
  });

  it("changes one column value, and gives way to a newer row", () => {
    const intent: EditIntent = {
      case: "setQueryValue",
      value: { queryId: "query", columnKey: "note", value: "null" },
    };
    expect(shown(intent).values).toEqual({ priority: '"P0"', note: "null" });
    expect(shown(intent, { version: BigInt(6) })).toMatchObject({
      values: { note: "null" },
      version: BigInt(6),
    });
    expect(shown(intent, { version: BigInt(4) })).toBe(saved);
  });
});

describe("a query that was created and not sent yet", () => {
  const intent: EditIntent = {
    case: "createQuery",
    value: { queryId: "new", projectId: "project", title: "Which cart?", values: { note: '"A"' } },
  };

  it("shows as an open question without an identifier", () => {
    const cache = emptyCache();
    overlay(cache, pendingEdit(scope, intent, { assigneeName: "Ben" }), OWNER);
    expect(cache.queries.get("new")).toMatchObject({
      projectId: "project",
      identifier: "",
      title: "Which cart?",
      issueType: "general_question",
      status: "open",
      reporterUserId: "alice",
      assigneeName: "Ben",
      values: { note: '"A"' },
      version: BigInt(0),
    });
  });

  it("gives way to the row that the server sent", () => {
    const cache = emptyCache();
    cache.queries.set("new", saved);
    overlay(cache, pendingEdit(scope, intent), OWNER, BigInt(5));
    expect(cache.queries.get("new")).toBe(saved);
  });
});

describe("the text of a query's edit", () => {
  const text = (intent: EditIntent, context?: EditContext) => {
    const edit = pendingEdit(scope, intent, context);
    expect(ownText(edit)).toBe(editText(edit));
    return editText(edit);
  };

  it("is what the person wrote, so that it is kept when it is refused", () => {
    const title = { queryId: "query", title: "New title" };
    expect(text({ case: "updateQuery", value: title })).toBe("New title");
    const question = { queryId: "new", title: "Which cart?", description: "On the home page" };
    expect(text({ case: "createQuery", value: question })).toBe("Which cart?\n\nOn the home page");
    const value = { queryId: "query", columnKey: "note", value: '"Ask Ada"' };
    expect(text({ case: "setQueryValue", value }, { valueText: "Ask Ada" })).toBe("Ask Ada");
  });

  it("is not there for a choice", () => {
    const status = { queryId: "query", status: "resolved" };
    expect(text({ case: "updateQuery", value: status })).toBeUndefined();
    const value = { queryId: "query", columnKey: "priority", value: '"P0"' };
    expect(text({ case: "setQueryValue", value })).toBeUndefined();
  });
});

it("keeps each person's tasks under a key of their own", () => {
  const key = (userId: string) =>
    scopeKey(create(ScopeSchema, { organizationId: "org", kind: ScopeKind.PERSON_TASKS, userId }));
  expect(key("alice")).not.toBe(key("ben"));
});

it("does not store whether progress changed", () => {
  const kind = ScopeKind.PROJECT_PROGRESS;
  expect(isStored(create(ScopeSchema, { organizationId: "org", projectId: "p", kind }))).toBe(
    false,
  );
  expect(isStored(scope)).toBe(true);
});
