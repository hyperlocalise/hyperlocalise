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
import type { Query, QueryCache, QueryClient, QueryKey } from "@tanstack/react-query";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import {
  parseLiveProviderGlossaryId,
  parseLiveProviderMemoryId,
  parseProviderProjectId,
} from "@/lib/providers/jobs/tms-provider-resource-id";

import type { Owner } from "./replica";
import { SavedLists } from "./saved-lists";

/**
 * Raise this when the data of a query in {@link SAVED_QUERIES} changes its shape. What browsers
 * hold from before is then never shown to code that does not expect it.
 */
const SAVED_ANSWERS_VERSION = 1;
export const MAX_SAVED_ANSWERS = 200;

/** The queries whose answers are kept, by the first part of their key. The workspace is the second. */
const SAVED_QUERIES: ReadonlySet<unknown> = new Set([
  "translation-projects",
  "translation-project",
  "project-files",
  "project-file-progress",
  "project-locale-progress",
  "project-source-changes",
  "project-overview-jobs",
  "jobs",
  "issue-sheet",
  "guideline-documents",
  "guideline-document-assignments",
  "guideline-assignment-projects",
  "content-editor-guidance",
  "native-glossaries",
  "glossary",
  "glossary-concepts-page",
  "glossary-projects",
  "translation-memories",
  "translation-memory",
  "translation-memory-entries",
  "translation-memory-projects",
  "spellcheck-dictionaries",
  "spellcheck-dictionary",
  "dictionary-projects",
  "dictionary-words",
  "workspace-qa-reports",
  "project-qa-reports",
  "organization-issues",
  "workspace-automations",
  "visual-workflows",
  "reports",
]);

/**
 * The parts of `reports` that are only looked at. Rate cards, budgets and emails are not here: their
 * forms start from what is shown and save all of it.
 */
const SAVED_REPORTS: ReadonlySet<unknown> = new Set([
  "settings",
  "activity",
  "step-times",
  "ai-usage",
  "word-series",
  "words",
  "time",
  "contributors",
  "costs",
  "jobs",
]);

/**
 * Whether a key is of a list from another translation system, or of a project, glossary or memory there. Reading those is
 * slow and counts against that system's limits, and Harmonia does not know when they change.
 */
export function isProviderQuery(queryKey: QueryKey) {
  const part = queryKey[2];
  return (
    part === "tms-live" ||
    part === "live" ||
    (typeof part === "string" &&
      (parseProviderProjectId(part) ??
        parseLiveProviderGlossaryId(part) ??
        parseLiveProviderMemoryId(part)) !== null)
  );
}

export type SavedAnswer = { data: unknown };

export class SavedAnswers extends SavedLists<SavedAnswer> {
  constructor(owner: Owner) {
    super(owner, MAX_SAVED_ANSWERS, "answer");
  }
}

/** Whether REST said that the person may not read this, or that it is gone. */
export function isRefused(error: unknown): boolean {
  if (error instanceof GoSvcClientError) return error.status === 403 || error.status === 404;
  return error instanceof Error && error.cause !== undefined && isRefused(error.cause);
}

/** Queries that show an earlier visit's answer, which REST has not confirmed. */
const unconfirmed = new WeakSet<Query>();

/**
 * Whether a query shows an earlier visit's answer while REST is asked for the present one. The query
 * itself cannot tell: to it, a saved answer is as good as one that it fetched.
 */
export function isUnconfirmed(cache: QueryCache, queryHash: string) {
  const query = cache.get(queryHash);
  return query !== undefined && query.state.fetchStatus === "fetching" && unconfirmed.has(query);
}

/**
 * Shows what REST answered on an earlier visit until it answers again, and saves each new answer.
 * A shown answer has its real age, so the page reads it again as it would any old one. Returns a
 * function that stops it.
 */
export function keepAnswers({
  queryClient,
  answers,
  organizationSlug,
  uiLocale,
}: {
  queryClient: QueryClient;
  answers: Pick<SavedAnswers, "load" | "save" | "remove">;
  organizationSlug: string;
  /** Some answers hold text in the language of the page. */
  uiLocale: string;
}) {
  let isStopped = false;
  const isKept = ({ queryKey }: Query) =>
    SAVED_QUERIES.has(queryKey[0]) &&
    (queryKey[0] !== "reports" || SAVED_REPORTS.has(queryKey[2])) &&
    queryKey[1] === organizationSlug &&
    !isProviderQuery(queryKey);
  const answerId = (query: Query) =>
    JSON.stringify([SAVED_ANSWERS_VERSION, uiLocale, query.queryHash]);

  const cache = queryClient.getQueryCache();
  const show = async (query: Query) => {
    if (!isKept(query) || query.state.data !== undefined) return;
    const saved = await answers.load(answerId(query));
    // Meanwhile REST can have answered, or the page can have moved on.
    if (!saved || isStopped || query.state.data !== undefined) return;
    if (isRefused(query.state.error ?? query.state.fetchFailureReason)) return;
    if (cache.get(query.queryHash) !== query) return;
    unconfirmed.add(query);
    queryClient.setQueryData(query.queryKey, saved.data, { updatedAt: saved.savedAt });
  };

  const stop = cache.subscribe((event) => {
    if (event.type === "added") {
      void show(event.query);
      return;
    }
    if (event.type !== "updated" || !isKept(event.query)) return;
    const { action, query } = event;
    if (action.type === "success" && !action.manual) {
      unconfirmed.delete(query);
      void answers.save(answerId(query), { data: query.state.data });
    } else if ((action.type === "failed" || action.type === "error") && isRefused(action.error)) {
      void answers.remove(answerId(query));
      // What the person saw in this visit stays, as without saved answers.
      if (unconfirmed.delete(query))
        query.setState({
          data: undefined,
          dataUpdatedAt: 0,
          status: action.type === "error" ? "error" : "pending",
        });
    }
  });
  for (const query of cache.getAll()) void show(query);

  return () => {
    isStopped = true;
    stop();
  };
}
