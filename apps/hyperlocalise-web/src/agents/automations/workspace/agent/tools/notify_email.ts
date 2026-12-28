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
import { render } from "@react-email/render";
import { z } from "zod";

import { defineAgentTool } from "@/agents/_runtime/define-agent-tool";
import { AutomationEmail } from "@/emails/automation-email";
import { EMAIL_IMAGES_PATH } from "@/lib/brand/brand-assets";
import { runWorkspaceAutomationEmailNotificationTool } from "@/lib/agents/workspace-automation/notification-tools";

import type { WorkspaceOrchestratorSession } from "../context";
import { loadRunMessageContext, publicAppOrigin } from "../run-message-context";
import {
  buildOrchestratorRunSummaryMessage,
  RUN_OUTCOMES,
  runDigest,
  summarizeRun,
} from "../summary-message";

export function createNotifyEmailTool(session: WorkspaceOrchestratorSession) {
  return defineAgentTool({
    description:
      "Send an email notification summarizing this automation run to configured recipients.",
    inputSchema: z.object({
      message: z.string().trim().min(1).optional(),
      subject: z.string().trim().min(1).optional(),
    }),
    execute: async ({ message, subject }) => {
      const email = session.automation.toolConfig.email;
      if (
        !email?.enabled ||
        !email.recipients ||
        email.recipients.length === 0 ||
        !email.from?.trim() ||
        !email.workosUserId
      ) {
        throw new Error("email_not_configured");
      }

      const context = await loadRunMessageContext(session);
      const ownWords = message?.trim() || null;
      const text = ownWords ?? buildOrchestratorRunSummaryMessage(session, context);
      const summary = summarizeRun(session, context);
      const resolvedSubject =
        subject?.trim() || `${RUN_OUTCOMES[summary.outcome].label}: ${summary.name}`;
      const automationUrl = context?.automationUrl ?? null;

      const result = await runWorkspaceAutomationEmailNotificationTool({
        organizationId: session.organizationId,
        provider: email.provider ?? "resend",
        workosUserId: email.workosUserId,
        from: email.from.trim(),
        recipients: email.recipients,
        subject: resolvedSubject,
        message: automationUrl ? `${text}\n\nOpen the automation: ${automationUrl}` : text,
        html: await render(
          AutomationEmail({
            summary,
            message: ownWords ?? runDigest(session),
            workspaceName: context?.workspaceName ?? "Hyperlocalise",
            automationUrl,
            imagesUrl: `${publicAppOrigin()}${EMAIL_IMAGES_PATH}`,
          }),
        ),
      });

      const payload = result.ok
        ? { sent: true, recipientCount: email.recipients.length }
        : {
            sent: false,
            recipientCount: email.recipients.length,
            code: result.error.code,
            message: result.error.message,
          };

      session.stepResults.notify_email = payload;
      return payload;
    },
  });
}
