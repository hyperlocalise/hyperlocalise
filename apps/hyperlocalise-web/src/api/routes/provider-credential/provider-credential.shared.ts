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
import type { ApiAuthContext } from "@/api/auth/workos";
import { hasCapability } from "@/api/auth/policy";
import type { JsonContext } from "@/api/response.schema";

export function invalidProviderCredentialPayloadResponse(c: { json: JsonContext["json"] }) {
  return c.json({ error: "invalid_provider_credential_payload" }, 400);
}

export function forbiddenResponse(c: { json: JsonContext["json"] }) {
  return c.json({ error: "forbidden" }, 403);
}

export function providerCredentialNotFoundResponse(c: { json: JsonContext["json"] }) {
  return c.json({ error: "provider_credential_not_found" }, 404);
}

export function invalidProviderModelResponse(c: { json: JsonContext["json"] }) {
  return c.json({ error: "invalid_provider_model" }, 400);
}

/** The workspace cannot choose a machine translation engine yet. */
export function machineTranslationUnavailableResponse(c: { json: JsonContext["json"] }) {
  return c.json(
    {
      error: "machine_translation_unavailable",
      message: "Machine translation is not available in this workspace",
    },
    403,
  );
}

export function providerValidationFailedResponse(
  c: { json: JsonContext["json"] },
  message: string,
) {
  return c.json(
    {
      error: "provider_validation_failed",
      message,
    },
    422,
  );
}

export function isProviderCredentialReadAllowed(role: ApiAuthContext["membership"]["role"]) {
  return hasCapability(role, "provider_credentials:read");
}

export function isProviderCredentialMutationAllowed(role: ApiAuthContext["membership"]["role"]) {
  return hasCapability(role, "provider_credentials:write");
}
