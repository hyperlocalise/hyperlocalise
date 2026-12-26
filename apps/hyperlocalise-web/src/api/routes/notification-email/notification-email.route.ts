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
import { Hono, type MiddlewareHandler } from "hono";
import { validator } from "hono/validator";

import { hasCapability } from "@/api/auth/policy";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import {
  apiErrorResponse,
  badRequestResponse,
  forbiddenResponse,
  serviceUnavailableResponse,
} from "@/api/response.schema";
import {
  renderSampleNotificationEmail,
  sendTestNotificationEmail,
} from "@/lib/notifications/sample-notification-email";
import { isErr } from "@/lib/primitives/result/results";

import {
  notificationEmailPreviewSchema,
  notificationEmailTestSchema,
} from "./notification-email.schema";

const INVALID_PAYLOAD = "invalid_notification_email_payload";

const validatePreview = validator("json", (value, c) => {
  const parsed = notificationEmailPreviewSchema.safeParse(value);
  return parsed.success
    ? parsed.data
    : badRequestResponse(c, INVALID_PAYLOAD, "Notification email payload is invalid");
});

const validateTest = validator("json", (value, c) => {
  const parsed = notificationEmailTestSchema.safeParse(value);
  return parsed.success
    ? parsed.data
    : badRequestResponse(c, INVALID_PAYLOAD, "Notification email payload is invalid");
});

const requireManager: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
  if (!hasCapability(c.var.auth.membership.role, "workspace:update")) return forbiddenResponse(c);
  await next();
};

/**
 * Shows and tries out a workspace's own notification emails, because this app builds the emails.
 * go-svc keeps the texts (`apps/go-svc/settings-notification-emails.go`).
 */
export function createNotificationEmailRoutes() {
  const reader = ({ user, organization }: AuthVariables["auth"]) => ({
    manager: { userId: user.localUserId, email: user.email },
    workspace: { slug: organization.slug ?? "", name: organization.name },
  });

  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .use("*", requireManager)
    .post("/preview", validatePreview, async (c) => {
      const { layout, ...draft } = c.req.valid("json");
      const { subject, standardSubject, html } = await renderSampleNotificationEmail({
        draft,
        layout,
        ...reader(c.var.auth),
      });
      return c.json({ preview: { subject, standardSubject, html } }, 200);
    })
    .post("/test", validateTest, async (c) => {
      const result = await sendTestNotificationEmail({
        draft: c.req.valid("json"),
        ...reader(c.var.auth),
      });
      if (isErr(result)) {
        return result.error.code === "email_not_configured"
          ? serviceUnavailableResponse(c, "email_not_configured", "Email is not set up.")
          : apiErrorResponse(c, 502, "email_not_sent", "The email service did not take the email.");
      }
      return c.json({ sentTo: result.value.to }, 200);
    });
}
