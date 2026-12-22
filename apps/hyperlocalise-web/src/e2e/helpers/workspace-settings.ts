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

import { workspaceSettingsFormMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/workspace-settings-form.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { openPage } from "../fixtures/browser";
import { createEmulatorWorkosClient } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";
import { orgRequest } from "./members";
import { emulatorAccessToken } from "./session-cookie";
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

/** The button that edits the workspace's name or slug. Only people who may change it have one. */
export function editFieldButton(page: Page, field: WorkspaceField) {
  return page.getByRole("button", {
    name: uiText(workspaceSettingsFormMessages.editField, { label: uiText(FIELD_LABELS[field]) }),
  });
}

/**
 * Types a new name or slug on General, which must be open, and saves it. It does not wait for the
 * answer: the test checks whether it was saved or refused.
 */
export async function saveWorkspaceField(page: Page, field: WorkspaceField, value: string) {
  const input = page.getByRole("textbox", { name: uiText(FIELD_LABELS[field]), exact: true });
  // The button renders before the page hydrates, and a click that lands before then does nothing.
  for (let attempt = 1; !(await input.isVisible()); attempt += 1) {
    await editFieldButton(page, field).click();
    try {
      await input.waitFor({ state: "visible", timeout: EDIT_OPEN_TIMEOUT_MS });
    } catch (error) {
      if (attempt === EDIT_ATTEMPTS) {
        throw error;
      }
    }
  }
  await input.fill(value);
  await page
    .getByRole("button", { name: uiText(workspaceSettingsFormMessages.save), exact: true })
    .click();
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
