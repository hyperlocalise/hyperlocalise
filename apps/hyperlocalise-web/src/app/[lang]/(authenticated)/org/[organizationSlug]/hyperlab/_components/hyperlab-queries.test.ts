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
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

import { hyperlabJapanAudience } from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import { hyperlabQueryKeys } from "./hyperlab-api";
import { createHyperlabAudienceQuerySource } from "./hyperlab-queries";

import type { HyperlabAudience } from "@/packages/hyperlab/building-audiences/audience";
import { HyperlabAudienceStore } from "@/packages/hyperlab/building-audiences/audience-store";

describe("createHyperlabAudienceQuerySource", () => {
  it("does not replace a draft when someone else saves the audience", () => {
    const queryClient = new QueryClient();
    const queryKey = hyperlabQueryKeys.audience("acme", hyperlabJapanAudience.id);
    const serve = (audience: HyperlabAudience) => {
      queryClient.setQueryData(queryKey, { audience });
      vi.runAllTimers();
    };
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    serve(hyperlabJapanAudience);
    const store = new HyperlabAudienceStore();
    const detach = store.attachSource(
      createHyperlabAudienceQuerySource(queryClient, {
        organizationSlug: "acme",
        audienceId: hyperlabJapanAudience.id,
      }),
    );
    store.setName("My name");
    const newer = {
      ...hyperlabJapanAudience,
      name: "Their name",
      updatedAt: "2026-01-02T00:00:00.000Z",
    };
    serve(newer);

    expect(store.name).toBe("My name");
    expect(store.hasNewer).toBe(true);
    expect(store.baseUpdatedAt).toBe(hyperlabJapanAudience.updatedAt);

    store.keepDraft();
    expect(store.name).toBe("My name");
    expect(store.isDirty).toBe(true);
    expect(store.baseUpdatedAt).toBe(newer.updatedAt);

    serve({ ...newer, name: "Third", updatedAt: "2026-01-03T00:00:00.000Z" });
    store.useNewer();
    expect(store.name).toBe("Third");
    expect(store.isDirty).toBe(false);

    detach();
    serve({ ...newer, name: "Fourth", updatedAt: "2026-01-04T00:00:00.000Z" });
    expect(store.name).toBe("Third");
  });
});
