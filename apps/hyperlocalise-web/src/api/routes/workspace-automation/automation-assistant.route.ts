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
import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { validator } from "hono/validator";

import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { rejectIfAiFeaturesUnavailable } from "@/api/billing/ai-features-response";
import {
  badRequestResponse,
  conflictResponse,
  forbiddenResponse,
  notFoundResponse,
} from "@/api/response.schema";
import { createAutomationAssistantTurnResponse } from "@/agents/automation-assistant/agent/channels/web";
import { AUTOMATION_SETUP_SNAPSHOT_PART } from "@/lib/agents/workspace-automation-assistant";
import { automationAssistantPageContextSchema } from "@/lib/agents/automation-assistant-editors";
import { canUseWorkspaceAutomationAssistant } from "@/lib/agents/workspace-automation-assistant-access";
import { isWorkspaceAutomationAssistantForm } from "@/lib/agents/workspace-automation-proposal-form";
import {
  beginAutomationAssistantTurn,
  bindAutomationAssistantSession,
  createAutomationAssistantSession,
  deleteAutomationAssistantSession,
  endAutomationAssistantTurn,
  findAutomationAssistantLastTurnId,
  findAutomationAssistantSessionForAutomation,
  findAutomationAssistantSessionForVisualWorkflow,
  getAutomationAssistantSession,
  listAutomationAssistantMessages,
  type AutomationAssistantMessage,
  type AutomationAssistantSession,
} from "@/lib/automation-assistant/sessions";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";
import { resolveHyperlocaliseAgentLanguageModel } from "@/lib/providers/organization-language-model";

import {
  automationAssistantSessionParamsSchema,
  automationAssistantSessionQuerySchema,
  automationAssistantTurnBodySchema,
  automationAssistantTurnText,
  bindAutomationAssistantSessionBodySchema,
  createAutomationAssistantSessionBodySchema,
  type AutomationAssistantMessageResponse,
  type AutomationAssistantSessionResponse,
} from "./automation-assistant.schema";

const validateSessionParams = validator("param", (value, c) => {
  const parsed = automationAssistantSessionParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : badRequestResponse(c, "invalid_session_id");
});

const validateSessionQuery = validator("query", (value, c) => {
  const parsed = automationAssistantSessionQuerySchema.safeParse(value);
  return parsed.success ? parsed.data : badRequestResponse(c, "invalid_automation_id");
});

const validateCreateBody = validator("json", (value, c) => {
  const parsed = createAutomationAssistantSessionBodySchema.safeParse(value);
  return parsed.success ? parsed.data : badRequestResponse(c, "invalid_body");
});

const validateBindBody = validator("json", (value, c) => {
  const parsed = bindAutomationAssistantSessionBodySchema.safeParse(value);
  return parsed.success ? parsed.data : badRequestResponse(c, "invalid_body");
});

const validateTurnBody = validator("json", (value, c) => {
  const parsed = automationAssistantTurnBodySchema.safeParse(value);
  return parsed.success ? parsed.data : badRequestResponse(c, "invalid_body");
});

function toSessionResponse(
  session: AutomationAssistantSession,
): AutomationAssistantSessionResponse {
  return {
    id: session.id,
    automationId: session.automationId,
    visualWorkflowId: session.visualWorkflowId,
    title: session.title,
    turnInProgress: session.turnStartedAt !== null,
    createdAt: session.createdAt.toISOString(),
    lastMessageAt: session.lastMessageAt.toISOString(),
  };
}

function toMessageResponse(
  message: AutomationAssistantMessage,
): AutomationAssistantMessageResponse {
  return {
    id: message.id,
    conversationId: message.sessionId,
    senderType: message.senderType,
    senderEmail: null,
    text: message.text,
    // The form a turn left is kept for the server to compare the next turn's page with. The
    // page has the form itself and no use for a copy on every reply.
    parts: message.parts?.filter((part) => part.type !== AUTOMATION_SETUP_SNAPSHOT_PART) ?? null,
    attachments: null,
    createdAt: message.createdAt.toISOString(),
  };
}

async function automationExists(organizationId: string, automationId: string) {
  const [automation] = await db
    .select({ id: schema.workspaceAutomations.id })
    .from(schema.workspaceAutomations)
    .where(
      and(
        eq(schema.workspaceAutomations.id, automationId),
        eq(schema.workspaceAutomations.organizationId, organizationId),
        isNull(schema.workspaceAutomations.projectContentSyncId),
      ),
    )
    .limit(1);
  return automation !== undefined;
}

async function visualWorkflowExists(organizationId: string, visualWorkflowId: string) {
  const [workflow] = await db
    .select({ id: schema.visualWorkflows.id })
    .from(schema.visualWorkflows)
    .where(
      and(
        eq(schema.visualWorkflows.id, visualWorkflowId),
        eq(schema.visualWorkflows.organizationId, organizationId),
      ),
    )
    .limit(1);
  return workflow !== undefined;
}

/** Whose sessions a request reads and changes. */
export type AutomationAssistantPersonVariables = {
  assistantPerson: { organizationId: string; userId: string };
};

/**
 * The automation assistant's sessions: private to the person who opened them, bound to one
 * automation or to one unsaved draft, never listed in the Inbox. Whoever mounts these has checked
 * that the person may manage automations and says who they are in `assistantPerson`.
 */
export function createAutomationAssistantSessionRoutes() {
  return new Hono<{ Variables: AutomationAssistantPersonVariables }>()
    .post("/sessions", validateCreateBody, async (c) => {
      const body = c.req.valid("json");
      const organizationId = c.var.assistantPerson.organizationId;
      if (body.automationId && !(await automationExists(organizationId, body.automationId))) {
        return notFoundResponse(c, "automation_not_found");
      }
      if (
        body.visualWorkflowId &&
        !(await visualWorkflowExists(organizationId, body.visualWorkflowId))
      ) {
        return notFoundResponse(c, "visual_workflow_not_found");
      }
      const session = await createAutomationAssistantSession({
        organizationId,
        userId: c.var.assistantPerson.userId,
        automationId: body.automationId ?? null,
        visualWorkflowId: body.visualWorkflowId ?? null,
      });
      return c.json({ session: toSessionResponse(session) }, 201);
    })
    .get("/sessions", validateSessionQuery, async (c) => {
      const { automationId, visualWorkflowId } = c.req.valid("query");
      const scope = {
        organizationId: c.var.assistantPerson.organizationId,
        userId: c.var.assistantPerson.userId,
      };
      const session = automationId
        ? await findAutomationAssistantSessionForAutomation({ ...scope, automationId })
        : visualWorkflowId
          ? await findAutomationAssistantSessionForVisualWorkflow({ ...scope, visualWorkflowId })
          : null;
      if (!session) {
        return c.json({ session: null, messages: [] }, 200);
      }
      const messages = await listAutomationAssistantMessages(session.id);
      return c.json(
        { session: toSessionResponse(session), messages: messages.map(toMessageResponse) },
        200,
      );
    })
    .get("/sessions/:sessionId", validateSessionParams, async (c) => {
      const { sessionId } = c.req.valid("param");
      const session = await getAutomationAssistantSession({
        organizationId: c.var.assistantPerson.organizationId,
        userId: c.var.assistantPerson.userId,
        sessionId,
      });
      if (!session) {
        return notFoundResponse(c, "session_not_found");
      }
      const messages = await listAutomationAssistantMessages(session.id);
      return c.json(
        { session: toSessionResponse(session), messages: messages.map(toMessageResponse) },
        200,
      );
    })
    .patch("/sessions/:sessionId", validateSessionParams, validateBindBody, async (c) => {
      const { sessionId } = c.req.valid("param");
      const { automationId } = c.req.valid("json");
      const organizationId = c.var.assistantPerson.organizationId;
      const session = await getAutomationAssistantSession({
        organizationId,
        userId: c.var.assistantPerson.userId,
        sessionId,
      });
      if (!session) {
        return notFoundResponse(c, "session_not_found");
      }
      if (
        session.visualWorkflowId !== null ||
        (session.automationId && session.automationId !== automationId)
      ) {
        return conflictResponse(c, "session_already_bound");
      }
      if (!(await automationExists(organizationId, automationId))) {
        return notFoundResponse(c, "automation_not_found");
      }
      const bound = await bindAutomationAssistantSession({ sessionId, automationId });
      if (isErr(bound)) {
        return conflictResponse(c, bound.error.code);
      }
      return c.json({ session: toSessionResponse({ ...session, automationId }) }, 200);
    })
    .delete("/sessions/:sessionId", validateSessionParams, async (c) => {
      const { sessionId } = c.req.valid("param");
      const session = await getAutomationAssistantSession({
        organizationId: c.var.assistantPerson.organizationId,
        userId: c.var.assistantPerson.userId,
        sessionId,
      });
      if (!session) {
        return notFoundResponse(c, "session_not_found");
      }
      await deleteAutomationAssistantSession(session.id);
      return c.body(null, 204);
    })
    .post("/sessions/:sessionId/turns", validateSessionParams, validateTurnBody, async (c) => {
      const { sessionId } = c.req.valid("param");
      const body = c.req.valid("json");
      const organizationId = c.var.assistantPerson.organizationId;
      const session = await getAutomationAssistantSession({
        organizationId,
        userId: c.var.assistantPerson.userId,
        sessionId,
      });
      if (!session) {
        return notFoundResponse(c, "session_not_found");
      }
      const text = automationAssistantTurnText(body);
      if (!text) {
        return badRequestResponse(c, "empty_message");
      }
      const pageContext = automationAssistantPageContextSchema.safeParse(body.pageContext);
      if (
        !pageContext.success ||
        (pageContext.data.kind === "automation-editor" &&
          !isWorkspaceAutomationAssistantForm(pageContext.data.form))
      ) {
        return badRequestResponse(c, "invalid_page_context");
      }
      // A session is about one saved thing; a page for anything else is refused.
      const page = pageContext.data;
      const pageAutomationId = page.kind === "automation-editor" ? page.automationId : null;
      const pageVisualWorkflowId =
        page.kind === "visual-workflow-editor" ? page.visualWorkflowId : null;
      if (
        (session.automationId && pageAutomationId !== session.automationId) ||
        (session.visualWorkflowId && pageVisualWorkflowId !== session.visualWorkflowId) ||
        (page.kind === "visual-workflow-editor" && !session.visualWorkflowId)
      ) {
        return badRequestResponse(c, "page_context_mismatch");
      }
      const aiFeaturesRejection = await rejectIfAiFeaturesUnavailable(c, organizationId, null);
      if (aiFeaturesRejection) {
        return aiFeaturesRejection;
      }
      if (!(await beginAutomationAssistantTurn(session.id))) {
        return conflictResponse(c, "turn_in_progress");
      }
      try {
        // Checked under the claim, so no turn can start between the check and this one.
        if ((await findAutomationAssistantLastTurnId(session.id)) !== (body.lastTurnId ?? null)) {
          await endAutomationAssistantTurn(session.id);
          return conflictResponse(c, "session_out_of_date");
        }
        const languageModel = await resolveHyperlocaliseAgentLanguageModel({
          organizationId,
          projectId: null,
        });
        return createAutomationAssistantTurnResponse({
          session,
          organizationId,
          text,
          pageContext: pageContext.data,
          languageModel,
        });
      } catch (error) {
        await endAutomationAssistantTurn(session.id);
        throw error;
      }
    });
}

/** The sessions for someone signed in to this app. Operators only. */
export function createAutomationAssistantRoutes() {
  return new Hono<{ Variables: AuthVariables & AutomationAssistantPersonVariables }>()
    .use("*", workosAuthMiddleware)
    .use("*", async (c, next) => {
      const { auth } = c.var;
      if (!(await canUseWorkspaceAutomationAssistant(auth))) {
        return forbiddenResponse(c);
      }
      c.set("assistantPerson", {
        organizationId: auth.organization.localOrganizationId,
        userId: auth.user.localUserId,
      });
      return next();
    })
    .route("/", createAutomationAssistantSessionRoutes());
}
