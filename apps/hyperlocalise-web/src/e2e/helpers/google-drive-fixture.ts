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
import { randomUUID } from "node:crypto";

import { asc, eq } from "drizzle-orm";
import type { Page } from "playwright";

import { googleDriveFolderManagementMessages as folderMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/google-drive-folder-management.messages";
import { db, schema } from "@/lib/database/client";
import { GOOGLE_DRIVE_PIPES_SLUG, GOOGLE_MIME } from "@/lib/google-drive/constants";

import { runCron } from "./cron";
import { createEmulatorWorkosClient } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { allowInSignInWindow, integrationRow, openIntegrations } from "./pipes-fixture";
import { uiText } from "./ui-text";

/** The test controls of docker/google-drive-mock-e2e/server.mjs, published on the host. */
const DRIVE_MOCK_CONTROL_URL = process.env.E2E_GOOGLE_DRIVE_MOCK_URL ?? "http://localhost:4240";
const UI_WAIT = { timeout: 30_000 };

export { GOOGLE_MIME };

/** A file or folder in Google Drive. One without `parents` is in My Drive. */
export type DriveItem = {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  /** A Google Doc's content is the Word file it is exported as. */
  content?: string | Uint8Array;
  /** Makes a file look larger than its content. */
  size?: number;
  trashed?: boolean;
};

/** A person's Google account. */
export type DriveAccount = {
  id: string;
  drives?: { id: string; name: string }[];
  files: DriveItem[];
};

/** What Google Drive holds, with the path and whether it is in the trash. */
export type StoredDriveFile = {
  id: string;
  name: string;
  path: string;
  mimeType: string;
  parents: string[];
  modifiedTime: string;
  trashed: boolean;
};

export function driveFolder(name: string, parent?: DriveItem): DriveItem {
  return {
    id: `folder-${randomUUID()}`,
    name,
    mimeType: GOOGLE_MIME.folder,
    ...(parent ? { parents: [parent.id] } : {}),
  };
}

export function driveFile(
  name: string,
  mimeType: string,
  content: string | Uint8Array,
  parent?: DriveItem,
): DriveItem {
  return {
    id: `file-${randomUUID()}`,
    name,
    mimeType,
    content,
    ...(parent ? { parents: [parent.id] } : {}),
  };
}

/** A JSON file with these strings. */
export function driveJson(name: string, strings: Record<string, string>, parent?: DriveItem) {
  return driveFile(name, "application/json", JSON.stringify(strings), parent);
}

async function control(
  method: "PUT" | "GET" | "DELETE",
  account: Pick<DriveAccount, "id">,
  path = "",
  body?: unknown,
) {
  const response = await fetch(
    `${DRIVE_MOCK_CONTROL_URL}/accounts/${encodeURIComponent(account.id)}${path}`,
    { method, body: body === undefined ? undefined : JSON.stringify(body) },
  );
  if (!response.ok) {
    throw new Error(`google-drive-mock ${method} ${path} returned ${response.status}`);
  }
  return response;
}

function encoded<T extends Partial<DriveItem>>(item: T) {
  return item.content === undefined
    ? item
    : { ...item, content: Buffer.from(item.content).toString("base64") };
}

/** Adds a file to the account, or changes the fields given of one that is there. */
export async function changeDriveFile(
  account: DriveAccount,
  { id, ...fields }: Partial<DriveItem> & { id: string },
) {
  await control("PUT", account, `/files/${encodeURIComponent(id)}`, encoded(fields));
}

/** Deletes a file for good. The same happens for the person when it is no longer shared with them. */
export async function deleteDriveFile(account: DriveAccount, fileId: string) {
  await control("DELETE", account, `/files/${encodeURIComponent(fileId)}`);
}

/**
 * "fail": every call answers 503, as in an outage. "revoked": the person took the app's access away
 * at Google, so their token is refused.
 */
export async function setDriveMode(account: DriveAccount, mode: "normal" | "fail" | "revoked") {
  await control("PUT", account, "/mode", { mode });
}

/** Everything in the account, by path. A file in the trash has "trash:" before its path. */
export async function readDrive(account: DriveAccount) {
  const response = await control("GET", account, "/files");
  const { files } = (await response.json()) as { files: StoredDriveFile[] };
  return Object.fromEntries(
    files.map((file) => [`${file.trashed ? "trash:" : ""}${file.path}`, file]),
  );
}

export async function readDriveContent(account: DriveAccount, fileId: string) {
  const response = await control("GET", account, `/files/${encodeURIComponent(fileId)}/content`);
  return Buffer.from(await response.arrayBuffer());
}

/** What the app gets when it asks WorkOS for this person's Google Drive token. */
export async function readDriveToken(identity: EmulatorIdentity) {
  return createEmulatorWorkosClient().pipes.getAccessToken({
    provider: GOOGLE_DRIVE_PIPES_SLUG,
    userId: identity.workosUserId,
    organizationId: identity.workosOrganizationId,
  });
}

async function connectedToken(identity: EmulatorIdentity) {
  const result = await readDriveToken(identity);
  if (!result.active) {
    throw new Error(`Google Drive is not connected: ${result.error}`);
  }
  return result.accessToken.accessToken;
}

export function driveRow(page: Page) {
  return integrationRow(page, GOOGLE_DRIVE_PIPES_SLUG);
}

/**
 * Connects Google Drive in the sign-in window on the Integrations page, which must be open, and
 * makes `account` the one the person signed in to.
 */
export async function connectGoogleDrive(
  page: Page,
  identity: EmulatorIdentity,
  account: DriveAccount,
) {
  const { connect, manage } = driveRow(page);
  await allowInSignInWindow(page, connect);
  await manage.waitFor({ state: "visible", ...UI_WAIT });
  await control("PUT", account, "", {
    token: await connectedToken(identity),
    drives: account.drives,
    files: account.files.map(encoded),
  });
}

/** Gives the account the token of the person's newest connection, after they connected again. */
export async function renewDriveToken(identity: EmulatorIdentity, account: DriveAccount) {
  await control("PUT", account, "/token", { token: await connectedToken(identity) });
}

/** Opens Google Drive's row on the Integrations page, with the browser of the person's drive. */
export async function openDriveSettings(page: Page, identity: EmulatorIdentity) {
  await openIntegrations(page, identity);
  const { row, manage } = driveRow(page);
  await manage.click(UI_WAIT);
  await row
    .getByText(uiText(folderMessages.browseFoldersTitle), { exact: true })
    .waitFor({ state: "visible", ...UI_WAIT });
  return row;
}

/** A person with Google Drive connected without the page, and a folder of it added to the workspace. */
export async function seedDriveConnection(
  project: NativeProjectFixture,
  identity: EmulatorIdentity,
  account: DriveAccount,
  folder: DriveItem,
) {
  const token = `drive-token-${randomUUID()}`;
  await createEmulatorWorkosClient().pipes.createUserConnectedAccount({
    slug: GOOGLE_DRIVE_PIPES_SLUG,
    userId: identity.workosUserId,
    organizationId: identity.workosOrganizationId,
    accessToken: token,
  });
  await control("PUT", account, "", {
    token,
    drives: account.drives,
    files: account.files.map(encoded),
  });
  const [saved] = await db
    .insert(schema.googleDriveFolders)
    .values({
      organizationId: project.organizationId,
      connectedByWorkosUserId: identity.workosUserId,
      folderId: folder.id,
      name: folder.name,
      pathLabel: `My Drive/${folder.name}`,
    })
    .returning({ id: schema.googleDriveFolders.id });
  return saved!.id;
}

/**
 * Adds an active automation that watches a connected folder, has the AI translate each new or
 * changed file into the project's languages, and writes them to a folder per language, as the
 * "Translate Google Drive files" template does.
 */
export async function seedDriveAutomation(
  project: NativeProjectFixture,
  identity: EmulatorIdentity,
  folderRecordId: string,
) {
  const name = `Drive files ${randomUUID().slice(0, 8)}`;
  const [automation] = await db
    .insert(schema.workspaceAutomations)
    .values({
      organizationId: project.organizationId,
      authorUserId: project.userId,
      projectId: project.projectId,
      name,
      instructions: "Import the files.",
      triggerConfig: { mode: "google_drive" },
      repositoryTarget: { kind: "none" },
      toolConfig: {
        googleDrive: {
          enabled: true,
          workosUserId: identity.workosUserId,
          folderIds: [folderRecordId],
          fileIds: [],
        },
        createNativeTmsJob: { enabled: true, useProjectTargetLocales: true, targetLocales: [] },
        assignTranslateWithAgent: { enabled: true },
      },
    })
    .returning({ id: schema.workspaceAutomations.id });
  return { id: automation!.id, name };
}

/** Runs the check for changed Drive files that production runs every 15 minutes, for every workspace. */
export async function checkDriveForChanges() {
  await runCron("github-repository-automation-dispatch");
}

/** What the app remembers of each imported Drive file, by the file's id. */
export async function readDriveSync(automationId: string) {
  const states = schema.googleDriveFileSyncStates;
  const rows = await db
    .select()
    .from(states)
    .where(eq(states.automationId, automationId))
    .orderBy(asc(states.sourcePath));
  return Object.fromEntries(rows.map((row) => [row.driveFileId, row]));
}
