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
import type { IntlShape } from "@formatjs/intl";

import type { MemoryRecord } from "@/api/routes/memory/memory.schema";
import type { ExternalTmsProviderKind } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import {
  encodeProviderProjectId,
  isLiveProviderMemoryId,
} from "@/lib/providers/jobs/tms-provider-resource-id";
import type { TmsProviderLiveTranslationMemory } from "@/lib/providers/jobs/tms-provider-live";
import type { TmsAccountMemory } from "@/lib/go-svc/go-svc-tms-api";
import { formatRelativeTimestamp } from "@/lib/time-zone/format-timestamp";
import type { MemoryListRow } from "@/packages/memories/browsing-memories/memory-list";

import { memoryListMessages } from "./memory-list-rows.messages";

export type ApiMemory = MemoryRecord;

export type MemoryListIntl = Pick<IntlShape, "formatMessage" | "formatDate" | "formatRelativeTime">;

function resolveMessage(
  intl: MemoryListIntl,
  descriptor: (typeof memoryListMessages)[keyof typeof memoryListMessages],
  values?: Record<string, string | number>,
) {
  return intl.formatMessage(descriptor, values);
}

/** A row of the list, with what the app looks up in it. */
export type MappedMemory = MemoryListRow & {
  externalMemoryId: string | null;
  syncState: string | null;
  capabilityMode: ApiMemory["capabilityMode"];
  capabilityLabel: string;
  lastSyncedAt: string | null;
  lastSyncErrorAt: string | null;
  lastSyncErrorMessage: string | null;
  updatedAt: string;
};

function relativeTimestamp(value: string | null | undefined, intl: MemoryListIntl) {
  return value ? formatRelativeTimestamp(value, intl) : null;
}

function formatSegmentCount(count: number | null, intl: MemoryListIntl) {
  if (count === null) return resolveMessage(intl, memoryListMessages.unknownSegmentCount);
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}k`;
  return `${count}`;
}

function capabilityLabelFor(memory: ApiMemory, intl: MemoryListIntl) {
  if (memory.capabilityMode === "live_search") {
    return resolveMessage(intl, memoryListMessages.capabilityLiveSearch);
  }
  if (memory.capabilityMode === "synced_import") {
    return resolveMessage(intl, memoryListMessages.capabilitySyncedImport);
  }
  if (memory.capabilityMode === "reference_only") {
    return resolveMessage(intl, memoryListMessages.capabilityReferenceOnly);
  }

  return memory.source === "native"
    ? resolveMessage(intl, memoryListMessages.capabilityWorkspaceManaged)
    : resolveMessage(intl, memoryListMessages.capabilityProviderManaged);
}

export function externalProjectLookupKey(
  providerKind: string | null | undefined,
  externalProjectId: string | null | undefined,
) {
  if (!providerKind || !externalProjectId) return null;
  return `${providerKind}:${externalProjectId}`;
}

export function mapMemoryToListRow(
  memory: ApiMemory,
  projectIdByExternalKey: ReadonlyMap<string, string>,
  intl: MemoryListIntl,
): MappedMemory {
  const lookupKey = externalProjectLookupKey(memory.externalProviderKind, memory.externalProjectId);

  return {
    id: memory.id,
    name: memory.name,
    description:
      memory.description.trim() || resolveMessage(intl, memoryListMessages.noDescription),
    descriptionValue: memory.description,
    source: memory.source,
    externalProviderKind: memory.externalProviderKind,
    externalProjectId: memory.externalProjectId,
    externalMemoryId: memory.externalMemoryId,
    localeCoverage: memory.localeCoverage,
    sourceLocales: memory.sourceLocales ?? [],
    sourceLocale: memory.sourceLocale ?? null,
    targetLocales: memory.targetLocales ?? [],
    segmentCount: memory.segmentCount,
    segmentCountLabel: formatSegmentCount(memory.segmentCount, intl),
    syncState: memory.syncState,
    capabilityMode: memory.capabilityMode,
    capabilities: memory.capabilities,
    capabilityLabel: capabilityLabelFor(memory, intl),
    externalUrl: memory.externalUrl,
    isLive: isLiveProviderMemoryId(memory.id),
    lastSyncedAt: relativeTimestamp(memory.lastSyncedAt, intl),
    lastSyncErrorAt: relativeTimestamp(memory.lastSyncErrorAt, intl),
    lastSyncErrorMessage: memory.lastSyncErrorMessage,
    updatedAt:
      relativeTimestamp(memory.updatedAt, intl) ??
      resolveMessage(intl, memoryListMessages.unavailableTimestamp),
    projectCount: memory.projectCount ?? 0,
    externalProjectName: null,
    projectLinkId: lookupKey ? (projectIdByExternalKey.get(lookupKey) ?? null) : null,
  };
}

export function mapLiveTmsProviderMemoryToListRow(
  memory: TmsProviderLiveTranslationMemory,
  providerKind: ExternalTmsProviderKind,
  intl: MemoryListIntl,
): MappedMemory {
  return {
    id: memory.id,
    name: memory.name,
    description:
      memory.description?.trim() || resolveMessage(intl, memoryListMessages.noDescription),
    descriptionValue: memory.description ?? "",
    source: "external_tms",
    externalProviderKind: providerKind,
    externalProjectId: memory.externalProjectId,
    externalMemoryId: memory.id.split(":").at(-1) ?? memory.id,
    localeCoverage: memory.localeCoverage,
    sourceLocales: [],
    sourceLocale: null,
    targetLocales: [],
    segmentCount: memory.segmentCount,
    segmentCountLabel: formatSegmentCount(memory.segmentCount, intl),
    syncState: null,
    capabilityMode: memory.capabilities?.search.allowed ? "live_search" : "reference_only",
    capabilities: memory.capabilities,
    capabilityLabel: memory.capabilities?.search.allowed
      ? resolveMessage(intl, memoryListMessages.capabilityLiveSearch)
      : resolveMessage(intl, memoryListMessages.capabilityReadOnly),
    externalUrl: memory.externalUrl,
    isLive: isLiveProviderMemoryId(memory.id),
    lastSyncedAt: null,
    lastSyncErrorAt: null,
    lastSyncErrorMessage: null,
    updatedAt: resolveMessage(intl, memoryListMessages.unavailableTimestamp),
    projectCount: null,
    externalProjectName: memory.projectName?.trim() || null,
    projectLinkId: encodeProviderProjectId({
      providerKind,
      externalProjectId: memory.externalProjectId,
    }),
  };
}

export function buildProjectIdByExternalKey(
  projects: readonly {
    id: string;
    source?: string;
    externalProviderKind?: string | null;
    externalProjectId?: string | null;
  }[],
) {
  const map = new Map<string, string>();

  for (const project of projects) {
    const key = externalProjectLookupKey(project.externalProviderKind, project.externalProjectId);
    if (key && !map.has(key)) {
      map.set(key, project.id);
    }
  }

  return map;
}

/**
 * A memory of the connected TMS account. The TMS lists those without their projects, so the row says
 * nothing about them.
 */
export function mapTmsAccountMemoryToListRow(
  memory: TmsAccountMemory,
  providerKind: ExternalTmsProviderKind,
  intl: MemoryListIntl,
): MappedMemory {
  const localeCoverage = [
    ...new Set([...(memory.sourceLocale ? [memory.sourceLocale] : []), ...memory.targetLocales]),
  ];
  return {
    ...mapLiveTmsProviderMemoryToListRow(
      {
        id: `${providerKind}:tm:${memory.externalId}`,
        name: memory.name,
        description: null,
        sourceLocale: memory.sourceLocale ?? "",
        localeCoverage,
        segmentCount: memory.segmentCount ?? null,
        externalUrl: null,
        externalProjectId: "",
        projectName: null,
      },
      providerKind,
      intl,
    ),
    externalProjectId: null,
    projectLinkId: null,
  };
}
