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
  MemoryEntryAuditEventRecord,
  MemoryEntryDetailResponse,
  MemoryEntryRecord,
  MemoryEntryUsageInfo,
  MemoryProjectRecord,
  MemoryRecord,
} from "@/api/routes/memory/memory.schema";
import type { MemoryEntryReplaceRequest } from "@/lib/go-svc/go-svc-client.types";
import type { SavedViewRecord } from "@/lib/go-svc/go-svc-saved-view-api";
import type { ProjectRecord } from "@/api/routes/project/project.schema";
import type { MemorySaveProjectsBody } from "@/lib/go-svc/go-svc-client.types";

function createEntryDetail(
  entry: MemoryEntryRecord,
  usage?: MemoryEntryUsageInfo,
  history?: MemoryEntryAuditEventRecord[],
): MemoryEntryDetailResponse {
  const emptyActor = {
    userId: null,
    displayName: null,
    at: null,
    source: "created" as const,
  };

  return {
    memoryEntry: entry,
    usage,
    provenance: {
      origin: entry.provenance,
      provider: null,
      importBatchId: entry.importBatchId,
      context: typeof entry.metadata.context === "string" ? entry.metadata.context : null,
      created: {
        ...emptyActor,
        userId: entry.createdByUserId,
        at: entry.createdAt,
        source: "created",
      },
      modified: { ...emptyActor, at: entry.updatedAt, source: "modified" },
      reviewed: { ...emptyActor, source: "reviewed" },
      imported: { ...emptyActor, source: "imported" },
      providerSupplied: { ...emptyActor, source: "provider" },
    },
    variants: [],
    auditEvents: history ?? [
      {
        id: `${entry.id}:created`,
        eventType: "created",
        actorKind: "user",
        actorUserId: entry.createdByUserId,
        actorDisplayName: null,
        version: 1,
        changedFields: [],
        attributes: {},
        occurredAt: entry.createdAt,
      },
    ],
    capabilities: {
      canEdit: entry.provenance !== "external_tms",
      readOnlyReason: null,
    },
  };
}

export function createTranslationMemoryDetailMswHandlers({
  memory,
  entries,
  attachedProjects = [],
  projects = [],
  usage,
  history,
  memoryLoading = false,
  memoryMissing = false,
  entriesLoading = false,
  savedViews = [],
}: {
  memory: MemoryRecord;
  entries: MemoryEntryRecord[];
  attachedProjects?: MemoryProjectRecord[];
  projects?: Array<Pick<ProjectRecord, "id" | "name">>;
  usage?: MemoryEntryUsageInfo;
  /** The change history of every entry. */
  history?: MemoryEntryAuditEventRecord[];
  memoryLoading?: boolean;
  memoryMissing?: boolean;
  entriesLoading?: boolean;
  savedViews?: SavedViewRecord[];
}) {
  let currentEntries = [...entries];
  let currentAttachedProjects = [...attachedProjects];

  return [
    http.get("*/v1/orgs/:organizationSlug/saved-views", () => HttpResponse.json({ savedViews })),
    http.get("*/v1/orgs/:organizationSlug/translation-memories/:memoryId", async () => {
      if (memoryLoading) {
        await delay("infinite");
      }
      if (memoryMissing) {
        return HttpResponse.json({ error: "memory_not_found" }, { status: 404 });
      }
      return HttpResponse.json({ memory });
    }),
    http.get("/api/orgs/:organizationSlug/translation-memories/:memoryId", async () => {
      if (memoryLoading) {
        await delay("infinite");
      }
      if (memoryMissing) {
        return HttpResponse.json({ error: "memory_not_found" }, { status: 404 });
      }
      return HttpResponse.json({ memory });
    }),
    http.get("*/v1/orgs/:organizationSlug/translation-memories/:memoryId/projects", () =>
      HttpResponse.json({ projects: currentAttachedProjects }),
    ),
    http.get(
      "*/v1/orgs/:organizationSlug/translation-memories/:memoryId/assignable-projects",
      () => {
        const used = new Set(currentAttachedProjects.map((project) => project.projectId));
        const assignable = projects.filter((project) => !used.has(project.id));
        return HttpResponse.json({
          total: assignable.length,
          projects: assignable.map((project) => ({
            projectId: project.id,
            projectName: project.name,
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
            memories: [{ memoryId: "memory-brand", name: "Brand" }],
          })),
        });
      },
    ),
    http.put(
      "*/v1/orgs/:organizationSlug/translation-memories/:memoryId/projects",
      async ({ request }) => {
        const body = (await request.json()) as Required<MemorySaveProjectsBody>;
        const changes = new Map(body.update.map((change) => [change.projectId, change]));
        const orders = new Map(body.orders.map((order) => [order.projectId, order.memoryIds]));
        currentAttachedProjects = [
          ...currentAttachedProjects.filter(({ projectId }) => !body.detach.includes(projectId)),
          ...body.attach.map((change): MemoryProjectRecord => ({
            projectId: change.projectId,
            projectName: projects.find(({ id }) => id === change.projectId)?.name ?? "",
            priority: 0,
            writable: change.role === "working",
            role: change.role ?? ("reference" as const),
            autoPromote: change.autoPromote ?? false,
            matchPenalty: change.matchPenalty ?? 0,
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          })),
        ].map((project) => {
          const role = changes.get(project.projectId)?.role ?? project.role;
          return {
            ...project,
            ...changes.get(project.projectId),
            role,
            writable: role === "working",
            memories:
              orders
                .get(project.projectId)
                ?.flatMap((id) => project.memories?.find((item) => item.memoryId === id) ?? []) ??
              project.memories,
          };
        });
        return HttpResponse.json({ projects: currentAttachedProjects });
      },
    ),
    http.get("*/v1/orgs/:organizationSlug/members", () =>
      HttpResponse.json({
        members: [
          { userId: "user-ada", displayName: "Ada Lovelace", status: "active" },
          { userId: "user-grace", displayName: "Grace Hopper", status: "active" },
        ],
      }),
    ),
    http.get("*/v1/orgs/:organizationSlug/translation-memories/:memoryId/entries", async () => {
      if (entriesLoading) {
        await delay("infinite");
      }
      return HttpResponse.json({
        memoryEntries: currentEntries,
        usage,
        nextCursor: null,
        total: currentEntries.length,
        pagination: {
          limit: 50,
          returned: currentEntries.length,
          hasMore: false,
        },
      });
    }),
    http.get(
      "*/v1/orgs/:organizationSlug/translation-memories/:memoryId/entries/:entryId",
      ({ params }) => {
        const entry = currentEntries.find((item) => item.id === String(params.entryId));
        if (!entry) {
          return HttpResponse.json({ error: "memory_entry_not_found" }, { status: 404 });
        }
        return HttpResponse.json(createEntryDetail(entry, usage, history));
      },
    ),
    http.patch(
      "*/v1/orgs/:organizationSlug/translation-memories/:memoryId/entries/:entryId",
      async ({ params, request }) => {
        const entry = currentEntries.find((item) => item.id === String(params.entryId));
        if (!entry) {
          return HttpResponse.json({ error: "memory_entry_not_found" }, { status: 404 });
        }
        const body = (await request.json()) as Partial<MemoryEntryRecord> & {
          expectedVersion?: number;
        };
        if (body.expectedVersion !== undefined && body.expectedVersion !== entry.version) {
          return HttpResponse.json({ error: "stale_memory_entry" }, { status: 409 });
        }
        const updated = {
          ...entry,
          ...body,
          version: entry.version + 1,
          updatedAt: new Date().toISOString(),
        };
        currentEntries = currentEntries.map((item) => (item.id === updated.id ? updated : item));
        return HttpResponse.json(createEntryDetail(updated, usage, history));
      },
    ),
    http.post(
      "*/v1/orgs/:organizationSlug/translation-memories/:memoryId/entries",
      async ({ request }) => {
        const body = (await request.json()) as {
          sourceLocale: string;
          targetLocale: string;
          sourceText: string;
          targetText: string;
          reviewStatus?: MemoryEntryRecord["reviewStatus"];
          key?: string;
        };
        const created: MemoryEntryRecord = {
          id: crypto.randomUUID(),
          memoryId: memory.id,
          sourceLocale: body.sourceLocale,
          targetLocale: body.targetLocale,
          sourceText: body.sourceText,
          targetText: body.targetText,
          matchScore: 100,
          provenance: "manual",
          reviewStatus: body.reviewStatus ?? "approved",
          version: 1,
          externalKey: null,
          createdByUserId: null,
          modifiedByUserId: null,
          reviewedByUserId: null,
          importBatchId: null,
          metadata: body.key ? { segmentKey: body.key } : {},
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          reviewedAt: null,
        };
        currentEntries = [created, ...currentEntries];
        return HttpResponse.json({ memoryEntry: created }, { status: 201 });
      },
    ),
    http.post(
      "*/v1/orgs/:organizationSlug/translation-memories/:memoryId/entries/replace/preview",
      async ({ request }) => {
        const { find, replace, field } = (await request.json()) as MemoryEntryReplaceRequest;
        const change = (text: string, searched: boolean) =>
          searched && text.includes(find) ? text.replaceAll(find, replace) : null;
        const samples = currentEntries.flatMap((entry) => {
          const replacedSource = change(entry.sourceText, field !== "target");
          const replacedTarget = change(entry.targetText, field !== "source");
          const replacedText = replacedTarget ?? replacedSource;
          return replacedText === null
            ? []
            : [{ ...entry, replacedText, replacedSource, replacedTarget }];
        });
        return HttpResponse.json({
          replacePreview: {
            matching: samples.length,
            skipped: 1,
            skippedMarkup: 1,
            truncated: false,
            asOf: new Date().toISOString(),
            samples,
          },
        });
      },
    ),
    http.post(
      "*/v1/orgs/:organizationSlug/translation-memories/:memoryId/entries/replace",
      async ({ request }) => {
        const { find, replace } = (await request.json()) as { find: string; replace: string };
        const updated = currentEntries.filter((entry) => entry.targetText.includes(find)).length;
        currentEntries = currentEntries.map((entry) => ({
          ...entry,
          targetText: entry.targetText.replaceAll(find, replace),
        }));
        return HttpResponse.json({ replace: { updated, skipped: 0, nextCursor: null } });
      },
    ),
    http.delete(
      "*/v1/orgs/:organizationSlug/translation-memories/:memoryId/entries/:entryId",
      ({ params }) => {
        currentEntries = currentEntries.filter((entry) => entry.id !== String(params.entryId));
        return new HttpResponse(null, { status: 204 });
      },
    ),
  ];
}
