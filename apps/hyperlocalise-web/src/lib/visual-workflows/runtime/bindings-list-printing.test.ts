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
import { describe, expect, it } from "vite-plus/test";

import type { CanonicalVisualWorkflowNode } from "../schema/types";
import { resolveWorkflowNodeInputs } from "./bindings";
import { createVisualWorkflowExecutionContext } from "./context";
import { executeLogicVisualWorkflowNode } from "./execute-logic-node";

const context = createVisualWorkflowExecutionContext({
  triggerInput: { targetLocales: ["fr-FR", "de-DE"] },
});

describe("how a step's settings print a list", () => {
  it("joins a list in the text of a Slack message and an email, for a person to read", () => {
    const slack = resolveWorkflowNodeInputs(
      {
        id: "slack",
        type: "action.notify_slack",
        config: {
          kind: "action.notify_slack",
          channelId: "C0123456789",
          message: "Languages: {{ trigger.targetLocales }}",
        },
      } as CanonicalVisualWorkflowNode,
      context,
    );
    expect(slack.config).toMatchObject({ message: "Languages: fr-FR, de-DE" });

    const email = resolveWorkflowNodeInputs(
      {
        id: "email",
        type: "action.notify_email",
        config: {
          kind: "action.notify_email",
          provider: "gmail",
          from: "me@example.com",
          recipients: "you@example.com",
          subject: "{{ trigger.targetLocales }} ready",
          message: "placeholder",
        },
        inputs: {
          message: { kind: "template", template: "For {{ trigger.targetLocales }}" },
        },
      } as unknown as CanonicalVisualWorkflowNode,
      context,
    );
    expect(email.config).toMatchObject({
      subject: "fr-FR, de-DE ready",
      message: "For fr-FR, de-DE",
    });
  });

  it("keeps the JSON form of a list in values and conditions, as published workflows expect", () => {
    const set = executeLogicVisualWorkflowNode({
      node: {
        id: "set",
        type: "logic.set",
        config: {
          kind: "logic.set",
          assignments: [{ key: "locales", value: "{{ trigger.targetLocales }}" }],
        },
      } as CanonicalVisualWorkflowNode,
      context,
    });
    expect(set).toMatchObject({ ok: true, output: { locales: '["fr-FR","de-DE"]' } });

    const branch = executeLogicVisualWorkflowNode({
      node: {
        id: "if",
        type: "logic.if",
        config: {
          kind: "logic.if",
          condition: '{{ trigger.targetLocales }} == ["fr-FR","de-DE"]',
        },
      } as CanonicalVisualWorkflowNode,
      context,
    });
    expect(branch).toMatchObject({ ok: true, branchResult: true });
  });
});
