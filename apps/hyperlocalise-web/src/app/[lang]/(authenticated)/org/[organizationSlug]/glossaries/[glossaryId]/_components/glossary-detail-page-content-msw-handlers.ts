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

import type { SavedViewRecord } from "@/lib/go-svc/go-svc-saved-view-api";
import type {
  GlossaryConceptRecord,
  GlossaryHistoryEventRecord,
  GlossaryRecord,
} from "@/lib/glossary/glossary-api.schema";
import type {
  GlossaryConceptSnapshot,
  GlossaryProject,
  GlossaryProposal,
  GlossarySaveProjectsBody,
  GlossaryTermCandidate,
  GlossaryUpdateBody,
  ReviewGlossaryProposalsBody,
} from "@/lib/go-svc/go-svc-client.types";
import {
  glossaryTermUsageStatus,
  glossaryTermUsageStatusValues,
} from "@/lib/glossary/glossary-term-properties";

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
  canReview = canContribute,
  canPropose = canContribute,
  proposals = [],
  historyEvents = [],
  snapshots = {},
  missingRequiredLocaleCount = 0,
  termCandidates = [],
  onAcceptTerms,
  onReview,
  onPropose,
  onProjectsSave,
  onRestore,
  onConceptUpdate,
  onTermDelete,
  savedViews = [],
}: {
  glossary: GlossaryRecord;
  concepts: GlossaryConceptRecord[];
  attachedProjects?: GlossaryProject[];
  projects?: Array<{ id: string; name: string; sourceLocale: string }>;
  conceptsLoading?: boolean;
  canContribute?: boolean;
  canReview?: boolean;
  canPropose?: boolean;
  proposals?: GlossaryProposal[];
  historyEvents?: GlossaryHistoryEventRecord[];
  /** The concept as it was after each history event, by event id. */
  snapshots?: Record<string, GlossaryConceptSnapshot>;
  missingRequiredLocaleCount?: number;
  termCandidates?: GlossaryTermCandidate[];
  onAcceptTerms?: (terms: string[]) => void;
  onReview?: (body: ReviewGlossaryProposalsBody) => void;
  onPropose?: (body: unknown) => void;
  onProjectsSave?: (body: GlossarySaveProjectsBody) => void;
  onRestore?: (eventId: string) => void;
  onConceptUpdate?: (termIds: string[]) => void;
  onTermDelete?: (termId: string) => void;
  savedViews?: SavedViewRecord[];
}) {
  let currentGlossary = glossary;
  let currentConcepts = concepts;
  let currentAttachedProjects = [...attachedProjects];

  let currentProposals = [...proposals];
  const acceptedTerms = new Set<string>();
  const ignoredTerms = new Set<string>();
  const termsUrl = "*/v1/orgs/:organizationSlug/glossaries/:glossaryId/term-candidates";
  const readTerms = async (request: Request) =>
    ((await request.json()) as { terms: string[] }).terms;

  const glossaryResponse = () =>
    HttpResponse.json({
      glossary: currentGlossary,
      canContribute,
      canReview,
      canPropose,
      proposalCount: currentProposals.length,
      missingRequiredLocaleCount,
    });
  const conceptUrl = "*/v1/orgs/:organizationSlug/glossaries/:glossaryId/concepts";
  const conceptsResponse = async () => {
    if (conceptsLoading) await delay("infinite");
    return HttpResponse.json({ concepts: currentConcepts, total: currentConcepts.length });
  };
  const attachedProjectsResponse = () => HttpResponse.json({ projects: currentAttachedProjects });
  const authorsResponse = () =>
    HttpResponse.json({
      authors: [
        { userId: "user-1", displayName: "Ada Lovelace" },
        { userId: "former-user-1", displayName: "Grace Hopper" },
      ],
    });

  return [
    http.get("*/v1/orgs/:organizationSlug/saved-views", () => HttpResponse.json({ savedViews })),
    http.get(termsUrl, ({ request }) => {
      const minimum = Number(new URL(request.url).searchParams.get("minOccurrences") ?? 3);
      const candidates = termCandidates.filter(
        ({ term, occurrences }) =>
          occurrences >= minimum && !acceptedTerms.has(term) && !ignoredTerms.has(term),
      );
      return HttpResponse.json({
        candidates,
        total: candidates.length,
        ignoredCount: ignoredTerms.size,
        scannedStrings: 120,
        truncated: false,
      });
    }),
    http.get(`${termsUrl}/ignored`, () =>
      HttpResponse.json({
        terms: [...ignoredTerms].map((term) => ({
          term,
          ignoredAt: glossary.updatedAt,
          ignoredBy: "Ada Lovelace",
        })),
      }),
    ),
    http.post(`${termsUrl}/accept`, async ({ request }) => {
      const terms = await readTerms(request);
      onAcceptTerms?.(terms);
      for (const term of terms) acceptedTerms.add(term);
      return HttpResponse.json({ added: terms.length, skipped: 0, proposed: !canReview });
    }),
    http.post(`${termsUrl}/ignore`, async ({ request }) => {
      const terms = await readTerms(request);
      for (const term of terms) ignoredTerms.add(term);
      return HttpResponse.json({ ignored: terms.length });
    }),
    http.post(`${termsUrl}/restore`, async ({ request }) => {
      const terms = await readTerms(request);
      for (const term of terms) ignoredTerms.delete(term);
      return HttpResponse.json({ restored: terms.length });
    }),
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
      currentGlossary = { ...currentGlossary, ...((await request.json()) as GlossaryUpdateBody) };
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
    http.get("*/v1/orgs/:organizationSlug/glossaries/:glossaryId/proposals", () =>
      HttpResponse.json({ proposals: currentProposals, total: currentProposals.length }),
    ),
    http.post(
      "*/v1/orgs/:organizationSlug/glossaries/:glossaryId/proposals",
      async ({ request }) => {
        onPropose?.(await request.json());
        return HttpResponse.json({}, { status: 201 });
      },
    ),
    http.post(
      "*/v1/orgs/:organizationSlug/glossaries/:glossaryId/proposals/review",
      async ({ request }) => {
        const body = (await request.json()) as ReviewGlossaryProposalsBody;
        onReview?.(body);
        currentProposals = currentProposals.filter(({ termId }) => !body.termIds.includes(termId));
        return HttpResponse.json({ reviewedTermIds: body.termIds, skippedTermIds: [] });
      },
    ),
    http.get(`${conceptUrl}/history`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      const categories = query.get("category")?.split(",");
      const events = historyEvents.filter(
        (event) =>
          (!categories || categories.includes(event.category ?? "")) &&
          (!query.get("locale") || event.locale === query.get("locale")) &&
          (!query.get("actorUserId") || event.actorUserId === query.get("actorUserId")),
      );
      return HttpResponse.json({
        events,
        nextCursor: null,
        pagination: { limit: 50, returned: events.length, hasMore: false },
      });
    }),
    http.get(`${conceptUrl}/history/actors`, () =>
      HttpResponse.json({
        actors: [
          ...new Map(
            historyEvents.flatMap((event) =>
              event.actorUserId
                ? [
                    [
                      event.actorUserId,
                      {
                        userId: event.actorUserId,
                        displayName: event.actorDisplayName,
                        avatarUrl: null,
                      },
                    ] as const,
                  ]
                : [],
            ),
          ).values(),
        ],
      }),
    ),
    http.get(`${conceptUrl}/:conceptId/history/:eventId/snapshot`, ({ params }) => {
      const snapshot = snapshots[String(params.eventId)];
      return snapshot
        ? HttpResponse.json(snapshot)
        : HttpResponse.json({ error: "not_found" }, { status: 404 });
    }),
    http.post(`${conceptUrl}/:conceptId/history/:eventId/restore`, ({ params }) => {
      onRestore?.(String(params.eventId));
      return HttpResponse.json({});
    }),
    http.post(`${conceptUrl}/:conceptId/history/:eventId/restore-version`, ({ params }) => {
      onRestore?.(String(params.eventId));
      return HttpResponse.json({});
    }),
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
    http.get("/api/orgs/:organizationSlug/glossaries/:glossaryId/concepts", conceptsResponse),
    http.get(conceptUrl, conceptsResponse),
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
      "*/orgs/:organizationSlug/glossaries/:glossaryId/concepts/:conceptId",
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
      "*/orgs/:organizationSlug/glossaries/:glossaryId/concepts/:conceptId/terms/:termId",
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
    http.put("*/v1/orgs/:organizationSlug/glossaries/:glossaryId/projects", async ({ request }) => {
      const body = (await request.json()) as GlossarySaveProjectsBody;
      onProjectsSave?.(body);
      const added = projects.filter((project) => body.attach?.includes(project.id));
      currentAttachedProjects = [
        ...currentAttachedProjects.filter((project) => !body.detach?.includes(project.projectId)),
        ...added.map((project) => ({
          projectId: project.id,
          projectName: project.name,
          priority: 0,
          sourceLocale: project.sourceLocale,
          targetLocales: [],
          externalUrl: null,
          glossaries: [
            {
              glossaryId: currentGlossary.id,
              name: currentGlossary.name,
              priority: 0,
              localeCoverage: [],
            },
          ],
        })),
      ];
      return HttpResponse.json({ projects: currentAttachedProjects });
    }),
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
    http.get(`${conceptUrl}/:conceptId`, ({ params }) => {
      const concept = concepts.find(({ id }) => id === params.conceptId);
      return concept
        ? HttpResponse.json({ concept })
        : HttpResponse.json({ error: "not_found" }, { status: 404 });
    }),
    http.get(`${conceptUrl}/:conceptId/terms/page`, ({ params }) => {
      const terms = concepts.find(({ id }) => id === params.conceptId)?.terms ?? [];
      return HttpResponse.json({
        terms,
        nextCursor: null,
        total: terms.length,
        pagination: { limit: 50, returned: terms.length, hasMore: false },
      });
    }),
  ];
}
