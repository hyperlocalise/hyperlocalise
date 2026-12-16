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
import { delay, http, HttpResponse } from "msw";

import type {
  GoogleDriveBrowseItem,
  GoogleDriveFolder,
} from "@/lib/go-svc/go-svc-google-drive-api";

import {
  googleDriveFoldersFixture,
  googleDriveItemsFixture,
  googleDriveRootsFixture,
} from "./google-drive.fixture";

const BASE = "*/v1/orgs/:organizationSlug/pipes/google-drive";

function driveError() {
  return HttpResponse.json(
    { error: "google_drive_api_error", message: "Google Drive rejected the request." },
    { status: 503 },
  );
}

/** go-svc's Google Drive routes. `loading` never answers; `error` fails every read. */
export function createGoogleDriveMswHandlers({
  folders = googleDriveFoldersFixture,
  items = googleDriveItemsFixture,
  state = "loaded",
}: {
  folders?: GoogleDriveFolder[];
  items?: GoogleDriveBrowseItem[];
  state?: "loaded" | "loading" | "error";
} = {}) {
  let saved = folders;
  async function read(body: () => object) {
    if (state === "loading") {
      await delay("infinite");
    }
    return state === "error" ? driveError() : HttpResponse.json(body());
  }
  return [
    http.get(`${BASE}/drives`, () => read(() => ({ drives: googleDriveRootsFixture }))),
    http.get(`${BASE}/children`, () =>
      read(() => ({ items, nextPageToken: null, truncated: false })),
    ),
    http.get(`${BASE}/folders`, () => read(() => ({ folders: saved }))),
    http.post(`${BASE}/folders`, async ({ request }) => {
      const body = (await request.json()) as Pick<
        GoogleDriveFolder,
        "folderId" | "name" | "pathLabel" | "driveId"
      >;
      const folder: GoogleDriveFolder = {
        ...googleDriveFoldersFixture[0]!,
        ...body,
        id: crypto.randomUUID(),
      };
      saved = [...saved, folder];
      return HttpResponse.json({ folder, alreadyExists: false }, { status: 201 });
    }),
    http.delete(`${BASE}/folders/:folderRecordId`, ({ params }) => {
      saved = saved.filter((folder) => folder.id !== params.folderRecordId);
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}

/** The Pipes status the connection panel reads before it shows the folders. */
export function createGoogleDrivePipeMswHandler(
  input: { connected?: boolean; needsReauthorization?: boolean } = {},
) {
  return http.get(BASE, () =>
    HttpResponse.json({
      pipe: {
        provider: "google-drive",
        connected: input.connected ?? false,
        needsReauthorization: input.needsReauthorization ?? false,
        apiKeyLast4: null,
      },
    }),
  );
}
