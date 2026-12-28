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
import { eq } from "drizzle-orm";
import type { Page } from "playwright";

import { workspaceSettingsFormMessages } from "@/packages/workspace/editing-workspace/workspace-settings-form.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { openPage } from "../fixtures/browser";
import { createEmulatorWorkosClient } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";
import { orgRequest } from "./members";
import { emulatorAccessToken } from "./session-cookie";
import { textSettingButton } from "./text-setting";
import { uiText } from "./ui-text";

export type WorkspaceField = "name" | "slug";

const EDIT_ATTEMPTS = 3;
const EDIT_OPEN_TIMEOUT_MS = 5_000;

const FIELD_LABELS = {
  name: workspaceSettingsFormMessages.organizationNameLabel,
  slug: workspaceSettingsFormMessages.workspaceSlugLabel,
} satisfies Record<WorkspaceField, unknown>;

/** Opens Settings → General, which holds the workspace's name and slug. */
export async function openGeneralSettings(page: Page, organizationSlug: string) {
  await openPage(page, organizationPath(organizationSlug, "/settings"), "page-settings-general");
}

/** The open field of the workspace's name or slug. Only people who may change it have one. */
export function workspaceTextField(page: Page, field: WorkspaceField) {
  return page.getByRole("textbox", { name: uiText(FIELD_LABELS[field]), exact: true });
}

/**
 * Types a new name or slug on General, which must be open, and saves it. It does not wait for the
 * answer: the test checks whether it was saved or refused.
 */
export async function saveWorkspaceField(page: Page, field: WorkspaceField, value: string) {
  const input = workspaceTextField(page, field);
  const save = textSettingButton(page, "save", uiText(FIELD_LABELS[field]));
  // The field renders before the page hydrates, and what is typed before then is lost.
  for (let attempt = 1; !(await save.isVisible()); attempt += 1) {
    await input.fill("");
    await input.fill(value);
    try {
      await save.waitFor({ state: "visible", timeout: EDIT_OPEN_TIMEOUT_MS });
    } catch (error) {
      if (attempt === EDIT_ATTEMPTS) {
        throw error;
      }
    }
  }
  await save.click();
}

/** Changes the workspace's name or slug through go-svc as this person, without the page. */
export async function patchWorkspace(
  person: EmulatorIdentity,
  body: Partial<Record<WorkspaceField, string>>,
) {
  const authorization = `Bearer ${await emulatorAccessToken(person)}`;
  return orgRequest(authorization, person.organizationSlug, "PATCH", "/workspace", body);
}

/** The name and slug saved in the database. */
export async function readWorkspace(identity: EmulatorIdentity) {
  const [workspace] = await db
    .select({ name: schema.organizations.name, slug: schema.organizations.slug })
    .from(schema.organizations)
    .where(eq(schema.organizations.workosOrganizationId, identity.workosOrganizationId))
    .limit(1);
  return workspace;
}

/** The name WorkOS has for the workspace. */
export async function readWorkosName(identity: EmulatorIdentity) {
  const organization = await createEmulatorWorkosClient().organizations.getOrganization(
    identity.workosOrganizationId,
  );
  return organization.name;
}
