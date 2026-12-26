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
import { describe, expect, it } from "vite-plus/test";

import {
  featureOpenedMark,
  newsSeenMark,
} from "@/packages/workspace/announcing-updates/product-update";

import { linkOfUpdate, PRODUCT_UPDATES, updatesForAudience } from "./product-updates";

/** What go-svc accepts in the account (`isUserEditorTipID`). */
const ACCOUNT_MARK = /^[a-z0-9_:+.-]{1,64}$/;

describe("PRODUCT_UPDATES", () => {
  it("has ids and days that an account can remember", () => {
    const ids = PRODUCT_UPDATES.map((update) => update.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const update of PRODUCT_UPDATES) {
      expect(update.publishedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(featureOpenedMark(update.id)).toMatch(ACCOUNT_MARK);
      expect(newsSeenMark([update])).toMatch(ACCOUNT_MARK);
    }
  });

  it("has something for everyone", () => {
    for (const audience of ["manager", "developer", "translator", "vendor"] as const) {
      expect(updatesForAudience(audience).length).toBeGreaterThan(0);
    }
  });
});

describe("linkOfUpdate", () => {
  const link = (
    place: Parameters<typeof linkOfUpdate>[0],
    projectId: string | null,
    audience: Parameters<typeof linkOfUpdate>[1]["audience"] = "manager",
  ) => linkOfUpdate(place, { organizationSlug: "acme", projectId, audience });

  it("opens the page in the current project", () => {
    expect(link("sync", "website").href).toBe("/org/acme/projects/website/sync");
    expect(link("contentEditor", "website", "translator").href).toBe(
      "/org/acme/projects/website/strings",
    );
  });

  it("leads to the projects or the reader's jobs outside a project", () => {
    expect(link("sync", null)).toMatchObject({
      href: "/org/acme/projects",
      action: { defaultMessage: "Open Projects" },
    });
    expect(link("contentEditor", null, "translator").href).toBe("/org/acme/my-jobs");
  });

  it("only sends a vendor to their tasks", () => {
    expect(link("contentEditor", "website", "vendor").href).toBe("/org/acme/my-jobs");
  });
});
