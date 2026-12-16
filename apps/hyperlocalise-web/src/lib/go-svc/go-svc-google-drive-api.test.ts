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
import { describe, expect, it, vi } from "vite-plus/test";

import { GoSvcGoogleDriveApi } from "./go-svc-google-drive-api";
import { GoSvcRequest } from "./go-svc-request";

const BASE = "https://api.example.com/v1/orgs/acme/pipes/google-drive";

function setup(body: unknown, status = 200) {
  const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
    status === 204 ? new Response(null, { status }) : Response.json(body, { status }),
  );
  const api = new GoSvcGoogleDriveApi(
    new GoSvcRequest({ baseUrl: "https://api.example.com", getAccessToken: () => "token", fetch }),
  );
  return { api, fetch };
}

describe("go-svc google drive api", () => {
  it("lists drives", async () => {
    const drives = [{ id: "root", name: "My Drive", kind: "my_drive" }];
    const { api, fetch } = setup({ drives });
    const signal = new AbortController().signal;
    await expect(api.listDrives("acme", { signal })).resolves.toEqual(drives);
    expect(fetch).toHaveBeenCalledWith(
      `${BASE}/drives`,
      expect.objectContaining({ method: "GET", signal }),
    );
  });

  it("lists a folder's children with every query option", async () => {
    const page = { items: [], nextPageToken: null, truncated: false };
    const { api, fetch } = setup(page);
    await expect(
      api.listChildren("acme", {
        folderId: "folder 1",
        driveId: "drive-1",
        includeFiles: true,
        showTranslations: false,
        depth: 0,
        pageToken: "next",
      }),
    ).resolves.toEqual(page);
    expect(fetch).toHaveBeenCalledWith(
      `${BASE}/children?folderId=folder+1&driveId=drive-1&includeFiles=true&showTranslations=false&depth=0&pageToken=next`,
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("leaves out query options that are not set", async () => {
    const { api, fetch } = setup({ items: [], nextPageToken: null, truncated: false });
    await api.listChildren("acme", { folderId: "root", driveId: undefined });
    expect(fetch).toHaveBeenCalledWith(`${BASE}/children?folderId=root`, expect.anything());
  });

  it("lists saved folders", async () => {
    const folders = [{ id: "record-1", folderId: "folder-1" }];
    const { api, fetch } = setup({ folders });
    await expect(api.listFolders("acme")).resolves.toEqual(folders);
    expect(fetch).toHaveBeenCalledWith(
      `${BASE}/folders`,
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("adds a folder", async () => {
    const { api, fetch } = setup({ folder: null, alreadyExists: true });
    const input = {
      folderId: "folder-1",
      name: "Campaigns",
      pathLabel: "My Drive/Campaigns",
      driveId: null,
    };
    await expect(api.addFolder("acme", input)).resolves.toEqual({
      folder: null,
      alreadyExists: true,
    });
    expect(fetch).toHaveBeenCalledWith(
      `${BASE}/folders`,
      expect.objectContaining({ method: "POST", body: JSON.stringify(input) }),
    );
  });

  it("deletes a folder", async () => {
    const { api, fetch } = setup(null, 204);
    await expect(api.deleteFolder("acme", "record/1")).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledWith(
      `${BASE}/folders/record%2F1`,
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("throws go-svc's code and message", async () => {
    const { api } = setup({ error: "pipes_not_connected", message: "Connect it first." }, 404);
    await expect(api.listDrives("acme")).rejects.toMatchObject({
      code: "pipes_not_connected",
      message: "Connect it first.",
      status: 404,
    });
  });
});
