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
import { z } from "zod";

import { parseZendeskSubdomain } from "@/lib/zendesk/zendesk-subdomain";

const subdomainSchema = z
  .string()
  .max(256)
  .transform((value, ctx) => {
    const subdomain = parseZendeskSubdomain(value);
    if (!subdomain) {
      ctx.addIssue({ code: "custom", message: "Not a Zendesk subdomain." });
      return z.NEVER;
    }
    return subdomain;
  });

const credentialsSchema = z.object({
  clientId: z.string().trim().min(1).max(256),
  clientSecret: z.string().trim().min(1).max(4096),
});

const displayNameSchema = z.string().trim().min(1).max(256);

export const zendeskConnectionIdParamSchema = z.object({ connectionId: z.string().uuid() });

export const createZendeskConnectionBodySchema = credentialsSchema.extend({
  displayName: displayNameSchema,
  subdomain: subdomainSchema,
  /** Subdomain of the brand whose help center is translated. Left out, the account's own. */
  helpCenterSubdomain: subdomainSchema.optional(),
});

export const updateZendeskConnectionBodySchema = z.object({
  displayName: displayNameSchema.optional(),
  credentials: credentialsSchema.optional(),
});
