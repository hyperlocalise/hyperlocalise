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
import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db, schema } from "@/lib/database/client";
import type { MemoryProvenanceVisibility } from "@/lib/database/schema/translation-memory";
import type { ContentEditorTmMatchProvenance } from "@/packages/strings/describing-strings/string-types";

/** The person the matches are for. */
export type MemoryProvenanceViewer = {
  /** Whether they may change memories, like admins and localization managers. */
  managesMemories: boolean;
  isVendor: boolean;
  /** The projects they can open. Asked only when an entry comes from another project. */
  accessibleProjectsWhere: () => Promise<SQL>;
};

/**
 * Whether a memory names people and projects to this person. go-svc keeps the same rule for the
 * memory's pages and exports (`seesMemoryProvenance`). Keep them in step.
 */
export function seesMemoryProvenance(
  visibility: MemoryProvenanceVisibility,
  viewer: Pick<MemoryProvenanceViewer, "managesMemories" | "isVendor">,
): boolean {
  switch (visibility) {
    case "everyone":
      return true;
    case "workspace":
      return !viewer.isVendor;
    default:
      return viewer.managesMemories && !viewer.isVendor;
  }
}

type Person = { firstName: string | null; lastName: string | null } | null;

/** A person's name, or null when they have none. Never their email address. */
function personName(person: Person): string | null {
  return [person?.firstName?.trim(), person?.lastName?.trim()].filter(Boolean).join(" ") || null;
}

function textOf(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** An imported author, which is free text, unless it holds an email address. */
function importedAuthor(value: unknown): string | null {
  const author = textOf(value);
  return author?.includes("@") ? null : author;
}

function isoTimeOf(value: unknown): string | undefined {
  const text = textOf(value);
  const time = text ? Date.parse(text) : Number.NaN;
  return Number.isNaN(time) ? undefined : new Date(time).toISOString();
}

type EntryPeople = {
  provenance: string;
  reviewStatus: string;
  metadata: Record<string, unknown>;
  creator: Person;
  reviewer: Person;
};

/**
 * Who stands behind an entry. The creator is named only for entries that people add or import: a
 * translation that a job saved was not written by whoever started the job.
 */
function entryPerson(
  entry: EntryPeople,
): Pick<ContentEditorTmMatchProvenance, "approvedBy" | "addedBy"> {
  const approvedBy = entry.reviewStatus === "approved" ? personName(entry.reviewer) : null;
  if (approvedBy) return { approvedBy };
  if (entry.provenance !== "manual" && entry.provenance !== "import") return {};
  const importedFrom =
    entry.provenance === "import" ? importedAuthor(entry.metadata.externalCreatedBy) : null;
  const addedBy = importedFrom ?? personName(entry.creator);
  return addedBy ? { addedBy } : {};
}

/**
 * Where memory entries come from, by entry id: when each last changed, who approved or added it
 * and its project. People and projects are left out here, on the server, when the memory hides them
 * from the viewer. A project is named only to people who can open it.
 */
export async function loadMemoryMatchProvenance(input: {
  organizationId: string;
  /** The project the string is in, which the viewer already sees. */
  projectId: string;
  entryIds: string[];
  viewer: MemoryProvenanceViewer;
}): Promise<Map<string, ContentEditorTmMatchProvenance>> {
  if (input.entryIds.length === 0) return new Map();
  const creator = alias(schema.users, "entry_creator");
  const reviewer = alias(schema.users, "entry_reviewer");
  const entries = await db
    .select({
      id: schema.memoryEntries.id,
      provenance: schema.memoryEntries.provenance,
      reviewStatus: schema.memoryEntries.reviewStatus,
      metadata: schema.memoryEntries.metadata,
      updatedAt: schema.memoryEntries.updatedAt,
      visibility: schema.memories.provenanceVisibility,
      creator: { firstName: creator.firstName, lastName: creator.lastName },
      reviewer: { firstName: reviewer.firstName, lastName: reviewer.lastName },
    })
    .from(schema.memoryEntries)
    .innerJoin(schema.memories, eq(schema.memories.id, schema.memoryEntries.memoryId))
    .leftJoin(creator, eq(creator.id, schema.memoryEntries.createdByUserId))
    .leftJoin(reviewer, eq(reviewer.id, schema.memoryEntries.reviewedByUserId))
    .where(
      and(
        eq(schema.memories.organizationId, input.organizationId),
        inArray(schema.memoryEntries.id, input.entryIds),
      ),
    );

  const named = entries.filter((entry) => seesMemoryProvenance(entry.visibility, input.viewer));
  const projectNames = await loadProjectNames(
    input,
    named.flatMap((entry) => textOf(entry.metadata.projectId) ?? []),
  );

  const shown = new Set(named.map((entry) => entry.id));
  return new Map(
    entries.map((entry) => {
      const { metadata } = entry;
      // A synced entry's own time is when we last read it from the TMS.
      const lastChangedAt =
        entry.provenance === "sync"
          ? (isoTimeOf(metadata.providerUpdatedAt) ?? isoTimeOf(metadata.externalUpdatedAt))
          : entry.updatedAt.toISOString();
      const projectName = shown.has(entry.id)
        ? projectNames.get(textOf(metadata.projectId) ?? "")
        : undefined;
      return [
        entry.id,
        {
          ...(lastChangedAt ? { lastChangedAt } : {}),
          ...(shown.has(entry.id) ? entryPerson(entry) : {}),
          ...(projectName ? { projectName } : {}),
        },
      ];
    }),
  );
}

async function loadProjectNames(
  input: { organizationId: string; projectId: string; viewer: MemoryProvenanceViewer },
  projectIds: string[],
): Promise<Map<string, string>> {
  const ids = [...new Set(projectIds)];
  if (ids.length === 0) return new Map();
  const others = ids.some((id) => id !== input.projectId);
  const rows = await db
    .select({ id: schema.projects.id, name: schema.projects.name })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        inArray(schema.projects.id, ids),
        or(
          eq(schema.projects.id, input.projectId),
          others ? await input.viewer.accessibleProjectsWhere() : sql`false`,
        ),
      ),
    );
  return new Map(rows.map((row) => [row.id, row.name]));
}
