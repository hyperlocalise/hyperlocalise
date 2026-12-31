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

export const externalTmsProviderKindSchema = z.enum(["crowdin", "smartling", "phrase", "lokalise"]);

export const upsertExternalTmsProviderCredentialBodySchema = z.object({
  providerKind: externalTmsProviderKindSchema.exclude(["crowdin", "phrase"]),
  displayName: z.string().trim().min(1).max(256),
  baseUrl: z.string().trim().url().max(2048).optional(),
});

const oauthAppSettingsBodySchema = z
  .object({
    displayName: z.string().trim().min(1).max(256),
    oauthClientId: z.string().trim().min(1).max(512).optional(),
    oauthClientSecret: z.string().trim().min(1).max(4096).optional(),
    baseUrl: z.string().trim().url().max(2048).optional(),
  })
  .superRefine((value, ctx) => {
    const hasClientId = Boolean(value.oauthClientId);
    const hasClientSecret = Boolean(value.oauthClientSecret);
    if (hasClientId !== hasClientSecret) {
      ctx.addIssue({
        code: "custom",
        message: "oauth_client_credentials_incomplete",
        path: hasClientId ? ["oauthClientSecret"] : ["oauthClientId"],
      });
    }
  });

export const crowdinOAuthStartBodySchema = oauthAppSettingsBodySchema;

export const crowdinPatSetupBodySchema = z.object({
  displayName: z.string().trim().min(1).max(256),
  baseUrl: z.string().trim().url().max(2048).optional(),
});

export const crowdinUserPatBodySchema = z.object({
  personalAccessToken: z.string().trim().min(1).max(4096),
});

export const phraseOAuthStartBodySchema = crowdinOAuthStartBodySchema;

export const crowdinUserOAuthStartBodySchema = z.object({
  returnTo: z.string().trim().max(2048).optional(),
});

export const phraseUserOAuthStartBodySchema = crowdinUserOAuthStartBodySchema;
