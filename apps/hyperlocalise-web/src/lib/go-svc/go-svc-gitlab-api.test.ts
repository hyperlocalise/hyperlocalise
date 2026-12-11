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

import { GoSvcGitlabApi } from "./go-svc-gitlab-api";
import { GoSvcRequest } from "./go-svc-request";

describe("go-svc gitlab api", () => {
  it("decodes forwarded responses from base64", async () => {
    const json = vi.fn().mockResolvedValue({
      status: 200,
      bodyBase64: Buffer.from(`[{"id":1}]`).toString("base64"),
      contentType: "application/json",
    });
    const api = new GoSvcGitlabApi({ json } as unknown as GoSvcRequest);
    const out = await api.forward({
      baseUrl: "https://gitlab.example.com",
      path: "/api/v4/projects",
      method: "GET",
      accessToken: "token",
    });
    expect(out.status).toBe(200);
    expect(out.body.toString("utf8")).toBe(`[{"id":1}]`);
    expect(json).toHaveBeenCalledWith(
      "/internal/gitlab/forward",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("decodes archives from base64", async () => {
    const archive = Buffer.from("fake-tar-gz");
    const json = vi.fn().mockResolvedValue({
      revision: "main",
      archiveBase64: archive.toString("base64"),
      fileCount: 1,
    });
    const api = new GoSvcGitlabApi({ json } as unknown as GoSvcRequest);
    const out = await api.archive({
      baseUrl: "https://gitlab.example.com",
      repositoryFullName: "group/repo",
      revision: "main",
      accessToken: "token",
    });
    expect(out.archive.equals(archive)).toBe(true);
    // An older go-svc sends no depth: fall back to the requested one.
    expect(out.depth).toBe(1);
  });

  it("reports the depth go-svc used", async () => {
    const json = vi.fn().mockResolvedValue({
      revision: "main",
      archiveBase64: Buffer.from("fake-tar-gz").toString("base64"),
      fileCount: 1,
      depth: 1,
    });
    const api = new GoSvcGitlabApi({ json } as unknown as GoSvcRequest);
    const out = await api.archive({
      baseUrl: "https://gitlab.example.com",
      repositoryFullName: "group/repo",
      revision: "main",
      depth: 50,
      accessToken: "token",
    });
    expect(out.depth).toBe(1);
    expect(json).toHaveBeenCalledWith(
      "/internal/gitlab/archive",
      expect.objectContaining({ body: expect.objectContaining({ depth: 50 }) }),
    );
  });

  it("returns the egress allowlist", async () => {
    const json = vi
      .fn()
      .mockResolvedValue({ egress: { allowlist: ["203.0.113.10", "203.0.113.11"] } });
    const api = new GoSvcGitlabApi({ json } as unknown as GoSvcRequest);
    const out = await api.egressOrg("acme");
    expect(out.allowlist).toEqual(["203.0.113.10", "203.0.113.11"]);
    expect(json).toHaveBeenCalledWith(
      "/v1/orgs/acme/gitlab/egress",
      expect.objectContaining({ method: "GET" }),
    );
  });
});
