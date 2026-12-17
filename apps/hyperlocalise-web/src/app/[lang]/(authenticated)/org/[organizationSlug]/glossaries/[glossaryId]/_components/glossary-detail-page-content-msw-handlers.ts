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
  GlossaryConceptRecord,
  GlossaryProjectRecord,
  GlossaryRecord,
} from "@/api/routes/glossary/glossary.schema";
import { glossaryTermUsageStatus, glossaryTermUsageStatusValues } from "@/lib/glossary/glossary";

function usageStatusCounts(concepts: GlossaryConceptRecord[]) {
  const counts = { preferred: 0, admitted: 0, deprecated: 0, forbidden: 0 };
  for (const concept of concepts) {
    const statuses = new Set(concept.terms.map((term) => glossaryTermUsageStatus(term)));
    for (const status of glossaryTermUsageStatusValues)
      if (statuses.has(status)) counts[status] += 1;
  }
  return counts;
}

export function createGlossaryDetailMswHandlers({
  glossary,
  concepts,
  attachedProjects = [],
  projects = [],
  conceptsLoading = false,
  canContribute = true,
  onConceptUpdate,
  onTermDelete,
}: {
  glossary: GlossaryRecord;
  concepts: GlossaryConceptRecord[];
  attachedProjects?: GlossaryProjectRecord[];
  projects?: Array<{ id: string; name: string; sourceLocale: string }>;
  conceptsLoading?: boolean;
  canContribute?: boolean;
  onConceptUpdate?: (termIds: string[]) => void;
  onTermDelete?: (termId: string) => void;
}) {
  let currentGlossary = glossary;
  let currentConcepts = concepts;
  let currentAttachedProjects = [...attachedProjects];

  const glossaryResponse = () => HttpResponse.json({ glossary: currentGlossary, canContribute });
  const attachedProjectsResponse = () => HttpResponse.json({ projects: currentAttachedProjects });
  const authorsResponse = () =>
    HttpResponse.json({
      authors: [
        { userId: "user-1", displayName: "Ada Lovelace" },
        { userId: "former-user-1", displayName: "Grace Hopper" },
      ],
    });

  return [
    http.get("/api/orgs/:organizationSlug/glossaries/:glossaryId", glossaryResponse),
    http.get("*/v1/orgs/:organizationSlug/glossaries/:glossaryId", glossaryResponse),
    http.patch("/api/orgs/:organizationSlug/glossaries/:glossaryId", async ({ request }) => {
      const body = (await request.json()) as { name?: string };
      currentGlossary = {
        ...currentGlossary,
        ...(body.name !== undefined ? { name: body.name } : {}),
      };
      return HttpResponse.json({
        glossary: currentGlossary,
      });
    }),
    http.patch("*/v1/orgs/:organizationSlug/glossaries/:glossaryId", async ({ request }) => {
      const body = (await request.json()) as { name?: string };
      currentGlossary = {
        ...currentGlossary,
        ...(body.name !== undefined ? { name: body.name } : {}),
      };
      return HttpResponse.json({
        glossary: currentGlossary,
      });
    }),
    http.delete(
      "/api/orgs/:organizationSlug/glossaries/:glossaryId",
      () => new HttpResponse(null, { status: 204 }),
    ),
    http.delete(
      "*/v1/orgs/:organizationSlug/glossaries/:glossaryId",
      () => new HttpResponse(null, { status: 204 }),
    ),
    http.get("*/v1/orgs/:organizationSlug/glossaries/:glossaryId/concepts/page", () =>
      HttpResponse.json({
        concepts: currentConcepts.map((concept) => ({
          id: concept.id,
          glossaryId: concept.glossaryId,
          primaryTerm: concept.primaryTerm,
          subject: concept.subject,
          definition: concept.definition,
          reviewStatus: "approved",
          termCount: concept.terms.length,
          localeCount: new Set(concept.terms.map((term) => term.locale)).size,
          terms: concept.terms.map((term) => ({
            id: term.id,
            locale: term.locale,
            term: term.term,
            status: term.status,
            forbidden: term.forbidden,
            reviewStatus: term.reviewStatus,
          })),
          archivedAt: null,
          createdAt: concept.createdAt,
          updatedAt: concept.updatedAt,
        })),
        nextCursor: null,
        total: currentConcepts.length,
        usageStatusCounts: usageStatusCounts(currentConcepts),
        pagination: { limit: 10, returned: currentConcepts.length, hasMore: false },
      }),
    ),
    http.get("/api/orgs/:organizationSlug/glossaries/:glossaryId/concepts", async () => {
      if (conceptsLoading) await delay("infinite");
      return HttpResponse.json({
        concepts: currentConcepts,
        total: currentConcepts.length,
      });
    }),
    http.get(
      "/api/orgs/:organizationSlug/glossaries/:glossaryId/concepts/:conceptId",
      async ({ params }) => {
        if (conceptsLoading) await delay("infinite");
        const concept = currentConcepts.find(
          (candidate) => candidate.id === String(params.conceptId),
        );
        return concept
          ? HttpResponse.json({ concept })
          : HttpResponse.json({ error: "not_found" }, { status: 404 });
      },
    ),
    http.patch(
      "/api/orgs/:organizationSlug/glossaries/:glossaryId/concepts/:conceptId",
      async ({ params, request }) => {
        const body = (await request.json()) as {
          primaryTerm?: string;
          terms?: Array<{ id?: string }>;
        };
        const conceptId = String(params.conceptId);
        const currentConcept = currentConcepts.find((concept) => concept.id === conceptId);
        if (!currentConcept) return HttpResponse.json({ error: "not_found" }, { status: 404 });

        const termIds = new Set((body.terms ?? []).flatMap((term) => (term.id ? [term.id] : [])));
        currentConcepts = currentConcepts.map((concept) =>
          concept.id === conceptId
            ? {
                ...concept,
                primaryTerm: body.primaryTerm ?? concept.primaryTerm,
                terms: concept.terms.filter((term) => termIds.has(term.id)),
              }
            : concept,
        );
        onConceptUpdate?.(body.terms?.flatMap((term) => (term.id ? [term.id] : [])) ?? []);
        return HttpResponse.json({
          concept: currentConcepts.find((concept) => concept.id === conceptId),
        });
      },
    ),
    http.delete(
      "/api/orgs/:organizationSlug/glossaries/:glossaryId/concepts/:conceptId/terms/:termId",
      ({ params }) => {
        onTermDelete?.(String(params.termId));
        return new HttpResponse(null, { status: 204 });
      },
    ),
    http.delete(
      "*/v1/orgs/:organizationSlug/glossaries/:glossaryId/concepts/:conceptId",
      ({ params }) => {
        currentConcepts = currentConcepts.filter(
          (concept) => concept.id !== String(params.conceptId),
        );
        return new HttpResponse(null, { status: 204 });
      },
    ),
    http.patch(
      "*/v1/orgs/:organizationSlug/glossaries/:glossaryId/concepts/:conceptId/terms/:termId",
      async ({ params, request }) => {
        const body = (await request.json()) as { status?: string; forbidden?: boolean };
        currentConcepts = currentConcepts.map((concept) =>
          concept.id !== String(params.conceptId)
            ? concept
            : {
                ...concept,
                terms: concept.terms.map((term) =>
                  term.id === String(params.termId)
                    ? {
                        ...term,
                        ...(body.status ? { status: body.status as typeof term.status } : {}),
                        ...(body.forbidden !== undefined ? { forbidden: body.forbidden } : {}),
                      }
                    : term,
                ),
              },
        );
        const term = currentConcepts
          .find((concept) => concept.id === String(params.conceptId))
          ?.terms.find((candidate) => candidate.id === String(params.termId));
        return HttpResponse.json({ term });
      },
    ),
    http.get(
      "/api/orgs/:organizationSlug/glossaries/:glossaryId/projects",
      attachedProjectsResponse,
    ),
    http.get(
      "*/v1/orgs/:organizationSlug/glossaries/:glossaryId/projects",
      attachedProjectsResponse,
    ),
    http.post(
      "*/v1/orgs/:organizationSlug/glossaries/:glossaryId/projects",
      async ({ request }) => {
        const body = (await request.json()) as { projectId?: string };
        const project = projects.find((candidate) => candidate.id === body.projectId);
        if (
          project &&
          !currentAttachedProjects.some((attached) => attached.projectId === project.id)
        ) {
          currentAttachedProjects = [
            ...currentAttachedProjects,
            {
              projectId: project.id,
              projectName: project.name,
              priority: 0,
              sourceLocale: project.sourceLocale,
              targetLocales: [],
              externalUrl: null,
            },
          ];
        }
        return HttpResponse.json({ projects: currentAttachedProjects });
      },
    ),
    http.delete(
      "*/v1/orgs/:organizationSlug/glossaries/:glossaryId/projects/:projectId",
      ({ params }) => {
        currentAttachedProjects = currentAttachedProjects.filter(
          (project) => project.projectId !== String(params.projectId),
        );
        return new HttpResponse(null, { status: 204 });
      },
    ),
    http.get("/api/orgs/:organizationSlug/projects", () => HttpResponse.json({ projects })),
    http.get("*/v1/orgs/:organizationSlug/projects", () => HttpResponse.json({ projects })),
    http.get("*/v1/orgs/:organizationSlug/members", () =>
      HttpResponse.json({
        members: [
          {
            userId: "user-1",
            workosUserId: "workos-user-1",
            email: "ada@example.com",
            firstName: "Ada",
            lastName: "Lovelace",
            displayName: "Ada Lovelace",
            status: "active",
          },
        ],
      }),
    ),
    http.get(
      "/api/orgs/:organizationSlug/glossaries/:glossaryId/concepts/authors",
      authorsResponse,
    ),
    http.get(
      "*/v1/orgs/:organizationSlug/glossaries/:glossaryId/concepts/authors",
      authorsResponse,
    ),
  ];
}
