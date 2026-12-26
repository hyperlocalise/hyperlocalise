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
import type {
  GoogleDriveBrowseItem,
  GoogleDriveFolder,
  GoogleDriveRoot,
} from "@/lib/go-svc/go-svc-google-drive-api";
import { GOOGLE_MIME } from "@/lib/google-drive/constants";

export const googleDriveRootsFixture: GoogleDriveRoot[] = [
  { id: "root", name: "My Drive", kind: "my_drive" },
  { id: "drive-marketing", name: "Marketing", kind: "shared_drive" },
];

export const googleDriveItemsFixture: GoogleDriveBrowseItem[] = [
  {
    id: "folder-campaigns",
    name: "Campaigns",
    mimeType: GOOGLE_MIME.folder,
    size: null,
    modifiedTime: "2026-11-02T09:00:00.000Z",
    isFolder: true,
    classification: { status: "folder" },
  },
  {
    id: "doc-brief",
    name: "Launch brief",
    mimeType: GOOGLE_MIME.document,
    size: null,
    modifiedTime: "2026-11-03T09:00:00.000Z",
    isFolder: false,
    classification: { status: "supported", ingestFormat: "docx" },
  },
  {
    id: "file-archive",
    name: "assets.zip",
    mimeType: "application/zip",
    size: 2048,
    modifiedTime: "2026-11-04T09:00:00.000Z",
    isFolder: false,
    classification: { status: "skipped", reason: "unsupported_archive" },
  },
];

export const googleDriveFoldersFixture: GoogleDriveFolder[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    organizationId: "org-acme",
    connectedByWorkosUserId: "user_ada",
    driveId: null,
    folderId: "folder-docs",
    name: "Docs",
    pathLabel: "My Drive/Docs",
    createdAt: "2026-10-01T09:00:00.000Z",
    mimeType: GOOGLE_MIME.folder,
    isFolder: true,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    organizationId: "org-acme",
    connectedByWorkosUserId: "user_ada",
    driveId: "drive-marketing",
    folderId: "folder-landing",
    name: "Landing pages",
    pathLabel: "Marketing/Landing pages",
    createdAt: "2026-10-02T09:00:00.000Z",
    mimeType: GOOGLE_MIME.folder,
    isFolder: true,
  },
];
