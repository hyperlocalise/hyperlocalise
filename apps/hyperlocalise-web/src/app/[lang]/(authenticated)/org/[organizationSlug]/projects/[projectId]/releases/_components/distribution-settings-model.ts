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
import type { OtaDistributionFormat, OtaDistributionView } from "./releases-overview-model";

/** The editable settings of a distribution. The branch is fixed at creation. */
export type DistributionSettingsDraft = {
  name: string;
  format: OtaDistributionFormat;
  fileIds: string[];
  locales: string[];
  /** Null is the hosted CDN. */
  destinationId: string | null;
};

export type DistributionSettingsPatch = Partial<DistributionSettingsDraft>;

export function draftFromDistribution(
  distribution: OtaDistributionView,
): DistributionSettingsDraft {
  return {
    name: distribution.name,
    format: distribution.format,
    fileIds: [...distribution.fileIds],
    locales: [...distribution.locales],
    destinationId: distribution.destinationId,
  };
}

function sameMembers(left: readonly string[], right: readonly string[]) {
  const a = new Set(left);
  const b = new Set(right);
  return a.size === b.size && [...a].every((value) => b.has(value));
}

/** Only the fields that differ from the saved distribution, so the PATCH changes nothing else. */
export function settingsPatch(
  saved: DistributionSettingsDraft,
  draft: DistributionSettingsDraft,
): DistributionSettingsPatch {
  const patch: DistributionSettingsPatch = {};
  if (draft.name.trim() !== saved.name) {
    patch.name = draft.name.trim();
  }
  if (draft.format !== saved.format) {
    patch.format = draft.format;
  }
  if (!sameMembers(draft.fileIds, saved.fileIds)) {
    patch.fileIds = draft.fileIds;
  }
  if (!sameMembers(draft.locales, saved.locales)) {
    patch.locales = draft.locales;
  }
  if (draft.destinationId !== saved.destinationId) {
    patch.destinationId = draft.destinationId;
  }
  return patch;
}

export function isDraftValid(draft: DistributionSettingsDraft) {
  return draft.name.trim().length > 0 && draft.fileIds.length > 0 && draft.locales.length > 0;
}

/** Values in `saved` that the draft drops, in their saved order. */
export function removedValues(saved: readonly string[], draft: readonly string[]) {
  const kept = new Set(draft);
  return saved.filter((value) => !kept.has(value));
}

/**
 * Whether the draft's format differs from what apps read now. Apps parse the
 * published format, so a change needs their SDK settings updated before release.
 */
export function formatChangesFromPublished(
  distribution: OtaDistributionView,
  format: OtaDistributionFormat,
) {
  const published = distribution.latestRelease?.published?.format;
  return published !== undefined && published !== format;
}

/** A live distribution's URL is in apps already, so moving it goes through a migration. */
export function isDestinationLocked(distribution: OtaDistributionView) {
  return distribution.latestRelease?.status === "success";
}
