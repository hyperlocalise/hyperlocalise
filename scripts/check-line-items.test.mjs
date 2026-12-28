import assert from "node:assert/strict";
import { test } from "node:test";

import { findLineItems } from "./check-line-items.mjs";

const ids = (source) => findLineItems(source).map(({ id }) => id);

test("finds line items in Go and TypeScript", () => {
  for (const source of [
    `LineItemId: "ai.chat.tokens",`,
    `req.LineItemId = "ai.chat.tokens"`,
    `lineItem := "ai.chat.tokens"`,
    `const chatLineItem = "ai.chat.tokens"`,
    `const chatLineItem string = "ai.chat.tokens"`,
    `lineItemId: 'ai.chat.tokens',`,
    `"lineItemId": "ai.chat.tokens",`,
    `const lineItemId: string = "ai.chat.tokens";`,
    "lineItemId:\n    `ai.chat.tokens`,",
  ]) {
    assert.deepEqual(ids(source), ["ai.chat.tokens"], source);
  }
});

test("reports the line", () => {
  assert.deepEqual(findLineItems(`{\n  lineItemId: "mt.x",\n}`), [{ id: "mt.x", line: 2 }]);
});

test("ignores other names and values that are not literals", () => {
  for (const source of [
    `<TimelineItem title="Saved" />`,
    `const TimelineItem = "x";`.replace("Timeline", "timeline"),
    `lineItemId: input.lineItemId,`,
    `lineItemId: string;`,
    `lineItemId: text("line_item_id").notNull(),`,
    `if lineItem == "" {`,
  ]) {
    assert.deepEqual(ids(source), [], source);
  }
});
