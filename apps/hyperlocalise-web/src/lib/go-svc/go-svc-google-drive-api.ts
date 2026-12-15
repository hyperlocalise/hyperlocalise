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

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

export type GoogleDriveRoot = {
  id: string;
  name: string;
  kind: "my_drive" | "shared_drive";
};

export type GoogleDriveItemClassification =
  | { status: "folder" }
  | { status: "supported"; ingestFormat: string }
  | { status: "skipped"; reason: string };

export type GoogleDriveBrowseItem = {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  modifiedTime: string | null;
  isFolder: boolean;
  classification: GoogleDriveItemClassification;
};

export type GoogleDriveChildrenPage = {
  items: GoogleDriveBrowseItem[];
  nextPageToken: string | null;
  truncated: boolean;
};

export type GoogleDriveChildrenQuery = {
  folderId: string;
  driveId?: string;
  /** Lists files as well as folders. Only folders are listed without it. */
  includeFiles?: boolean;
  showTranslations?: boolean;
  /** How deep the listed items sit below the drive root, 0 to 10. */
  depth?: number;
  pageToken?: string;
};

/** A folder or file the workspace imports from. */
export type GoogleDriveFolder = {
  id: string;
  organizationId: string;
  connectedByWorkosUserId: string;
  /** Null for My Drive. */
  driveId: string | null;
  folderId: string;
  name: string;
  pathLabel: string;
  createdAt: string;
  /** Null when Google Drive could not be asked. */
  mimeType: string | null;
  isFolder: boolean;
};

export type GoogleDriveAddFolderInput = {
  folderId: string;
  name: string;
  pathLabel: string;
  driveId?: string | null;
};

/** Google Drive folders a workspace imports from (`apps/go-svc/pipes-google-drive.go`). */
export class GoSvcGoogleDriveApi {
  constructor(private readonly request: GoSvcRequest) {}

  async listDrives(
    organizationSlug: string,
    options: GoSvcRequestOptions = {},
  ): Promise<GoogleDriveRoot[]> {
    const body = await this.request.json<{ drives: GoogleDriveRoot[] }>(
      orgPath(organizationSlug, "pipes", "google-drive", "drives"),
      options,
    );
    return body.drives;
  }

  listChildren(
    organizationSlug: string,
    query: GoogleDriveChildrenQuery,
    options: GoSvcRequestOptions = {},
  ): Promise<GoogleDriveChildrenPage> {
    return this.request.json(orgPath(organizationSlug, "pipes", "google-drive", "children"), {
      ...options,
      query,
    });
  }

  async listFolders(
    organizationSlug: string,
    options: GoSvcRequestOptions = {},
  ): Promise<GoogleDriveFolder[]> {
    const body = await this.request.json<{ folders: GoogleDriveFolder[] }>(
      orgPath(organizationSlug, "pipes", "google-drive", "folders"),
      options,
    );
    return body.folders;
  }

  /** `folder` is null when the workspace already has it. */
  addFolder(
    organizationSlug: string,
    input: GoogleDriveAddFolderInput,
    options: GoSvcRequestOptions = {},
  ): Promise<{ folder: GoogleDriveFolder | null; alreadyExists: boolean }> {
    return this.request.json(orgPath(organizationSlug, "pipes", "google-drive", "folders"), {
      ...options,
      method: "POST",
      body: input,
    });
  }

  deleteFolder(
    organizationSlug: string,
    folderRecordId: string,
    options: GoSvcRequestOptions = {},
  ): Promise<void> {
    return this.request.empty(
      orgPath(organizationSlug, "pipes", "google-drive", "folders", folderRecordId),
      { ...options, method: "DELETE" },
    );
  }
}
