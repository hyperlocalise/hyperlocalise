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

import { BrazeApiError, type BrazeLocaleTranslation } from "./client";
import {
  isBrazeCampaignRemoteNewer,
  loadBrazeCampaignRemoteTranslation,
  mergeBrazeCampaignTranslationMap,
  shouldSkipBrazeCampaignLocalePush,
  shouldTreatBrazeRemoteTranslationAsEmpty,
} from "./push-braze-campaigns";

describe("braze campaign push helpers", () => {
  it("merges source, then remote, then approved", () => {
    expect(
      mergeBrazeCampaignTranslationMap({
        source: { a: "source-a", b: "source-b", c: "source-c" },
        remote: { b: "remote-b", c: "remote-c", gone: "remote" },
        approved: { c: "approved-c" },
      }),
    ).toEqual({
      a: "source-a",
      b: "remote-b",
      c: "approved-c",
    });
  });

  it("sees a language that was changed in Braze since it was last seen", () => {
    expect(isBrazeCampaignRemoteNewer({ lastSeenHash: "abc", remoteHash: "def" })).toBe(true);
    expect(isBrazeCampaignRemoteNewer({ remoteHash: "def" })).toBe(true);
    expect(isBrazeCampaignRemoteNewer({ lastSeenHash: "abc", remoteHash: "abc" })).toBe(false);
    expect(isBrazeCampaignRemoteNewer({ lastSeenHash: "abc" })).toBe(false);
  });

  it.each([
    ["new text over a change in Braze, with overwriting off", "next", false, "drifted", true],
    ["new text over a change in Braze, with overwriting on", "next", true, "drifted", false],
    ["new text", "next", false, "same", false],
    ["the same text", "same", true, "same", true],
    ["the same text over a change in Braze, with overwriting off", "same", false, "drifted", true],
    ["the same text over a change in Braze, with overwriting on", "same", true, "drifted", false],
  ])(
    "decides on a push of %s",
    (_name, contentHash, overwriteWhenRemoteNewer, remoteHash, isSkipped) => {
      expect(
        shouldSkipBrazeCampaignLocalePush({
          lastPushHash: "same",
          lastSeenHash: "same",
          contentHash,
          overwriteWhenRemoteNewer,
          remoteHash,
        }),
      ).toBe(isSkipped);
    },
  );

  it("treats only missing locales as empty remote maps", () => {
    expect(
      shouldTreatBrazeRemoteTranslationAsEmpty(
        new BrazeApiError({
          message: "not found",
          status: 404,
        }),
      ),
    ).toBe(true);
    expect(
      shouldTreatBrazeRemoteTranslationAsEmpty(
        new BrazeApiError({
          message: "does not have multi-language",
          status: 400,
          code: "braze_no_multi_language",
        }),
      ),
    ).toBe(true);
    expect(
      shouldTreatBrazeRemoteTranslationAsEmpty(
        new BrazeApiError({
          message: "rate limited",
          status: 429,
        }),
      ),
    ).toBe(false);
  });
});

function localeTranslation(
  localeId: string,
  translationMap: Record<string, string>,
  updatedAt?: string,
): BrazeLocaleTranslation {
  return {
    translation_map: translationMap,
    locale: { uuid: localeId },
    updatedAt,
  };
}

describe("loadBrazeCampaignRemoteTranslation", () => {
  const localeId = "locale-fr";

  it("uses the post-launch draft map when it has keys", async () => {
    const loaded: boolean[] = [];
    await expect(
      loadBrazeCampaignRemoteTranslation({
        localeId,
        load: async (postLaunchDraftVersion) => {
          loaded.push(postLaunchDraftVersion);
          return [
            localeTranslation(localeId, { headline: "draft-fr" }, "2026-10-12T12:00:00.000Z"),
          ];
        },
      }),
    ).resolves.toEqual({
      translationMap: { headline: "draft-fr" },
      updatedAt: "2026-10-12T12:00:00.000Z",
    });
    expect(loaded).toEqual([true]);
  });

  it("falls back to the live map when the draft GET 404s", async () => {
    const loaded: boolean[] = [];
    await expect(
      loadBrazeCampaignRemoteTranslation({
        localeId,
        load: async (postLaunchDraftVersion) => {
          loaded.push(postLaunchDraftVersion);
          if (postLaunchDraftVersion) {
            throw new BrazeApiError({ message: "not found", status: 404 });
          }
          return [localeTranslation(localeId, { headline: "live-fr", extra: "keep-me" })];
        },
      }),
    ).resolves.toEqual({
      translationMap: { headline: "live-fr", extra: "keep-me" },
    });
    expect(loaded).toEqual([true, false]);
  });

  it("falls back to the live map when the draft locale map is empty", async () => {
    await expect(
      loadBrazeCampaignRemoteTranslation({
        localeId,
        load: async (postLaunchDraftVersion) =>
          postLaunchDraftVersion
            ? [localeTranslation(localeId, {})]
            : [localeTranslation(localeId, { headline: "live-fr" })],
      }),
    ).resolves.toEqual({
      translationMap: { headline: "live-fr" },
    });
  });

  it("returns an empty map when draft and live GETs are missing", async () => {
    await expect(
      loadBrazeCampaignRemoteTranslation({
        localeId,
        load: async () => {
          throw new BrazeApiError({ message: "not found", status: 404 });
        },
      }),
    ).resolves.toEqual({ translationMap: {} });
  });

  it("does not swallow non-empty remote failures", async () => {
    await expect(
      loadBrazeCampaignRemoteTranslation({
        localeId,
        load: async () => {
          throw new BrazeApiError({ message: "rate limited", status: 429 });
        },
      }),
    ).rejects.toMatchObject({ status: 429 });
  });
});
