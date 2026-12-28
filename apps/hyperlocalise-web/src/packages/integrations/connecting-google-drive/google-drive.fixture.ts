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
import type { GoogleDriveFolder } from "./google-drive-folder-management";
import type { GoogleDriveItem, GoogleDriveRoot } from "./google-drive-folder-tree";

export const googleDriveRootsFixture: GoogleDriveRoot[] = [
  { id: "root", name: "My Drive", kind: "my_drive" },
  { id: "drive-marketing", name: "Marketing", kind: "shared_drive" },
];

export const googleDriveItemsFixture: GoogleDriveItem[] = [
  {
    id: "folder-campaigns",
    name: "Campaigns",
    mimeType: "application/vnd.google-apps.folder",
    isFolder: true,
    selectable: true,
  },
  {
    id: "doc-brief",
    name: "Launch brief",
    mimeType: "application/vnd.google-apps.document",
    isFolder: false,
    selectable: true,
  },
  {
    id: "sheet-terms",
    name: "Product names",
    mimeType: "application/vnd.google-apps.spreadsheet",
    isFolder: false,
    selectable: true,
  },
  {
    id: "file-archive",
    name: "assets.zip",
    mimeType: "application/zip",
    isFolder: false,
    selectable: false,
  },
];

export const googleDriveFoldersFixture: GoogleDriveFolder[] = [
  {
    id: "connected-docs",
    driveId: null,
    folderId: "folder-docs",
    name: "Docs",
    pathLabel: "My Drive/Docs",
  },
  {
    id: "connected-landing",
    driveId: "drive-marketing",
    folderId: "folder-landing",
    name: "Landing pages",
    pathLabel: "Marketing/Landing pages",
  },
];
