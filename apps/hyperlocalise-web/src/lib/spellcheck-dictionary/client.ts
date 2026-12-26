/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type {
  DictionaryBulkWordsResult,
  DictionaryImportResult,
  DictionaryImportSkippedLine,
  DictionaryProject,
  DictionaryRecord,
  DictionaryWord,
  DictionaryWordSort,
} from "@/lib/go-svc/go-svc-client.types";

export type {
  DictionaryBulkWordsResult,
  DictionaryImportResult,
  DictionaryImportSkippedLine,
  DictionaryProject,
  DictionaryRecord,
  DictionaryWord,
  DictionaryWordSort,
};

type OrgParams = { organizationSlug: string };
type DictionaryParams = OrgParams & { dictionaryId: string };
type ProjectParams = OrgParams & { projectId: string };
type PageQuery = { limit?: string; offset?: string };

function pageQuery(query: PageQuery) {
  return {
    ...(query.limit ? { limit: Number(query.limit) } : {}),
    ...(query.offset ? { offset: Number(query.offset) } : {}),
  };
}

export function createDictionaryClient(goSvcClient: GoSvcClient) {
  return {
    list: ({
      param,
      query = {},
    }: {
      param: OrgParams;
      query?: PageQuery & { projectId?: string };
    }) =>
      goSvcClient.dictionary.list(param.organizationSlug, {
        ...pageQuery(query),
        ...(query.projectId ? { projectId: query.projectId } : {}),
      }),

    create: ({ param, json }: { param: OrgParams; json: { name: string; description?: string } }) =>
      goSvcClient.dictionary.create(param.organizationSlug, json),

    get: ({ param }: { param: DictionaryParams }) =>
      goSvcClient.dictionary.get(param.organizationSlug, param.dictionaryId),

    update: ({
      param,
      json,
    }: {
      param: DictionaryParams;
      json: {
        name?: string;
        description?: string;
        status?: DictionaryRecord["status"];
        sharedLocales?: string[];
      };
    }) => goSvcClient.dictionary.update(param.organizationSlug, param.dictionaryId, json),

    remove: ({ param }: { param: DictionaryParams }) =>
      goSvcClient.dictionary.delete(param.organizationSlug, param.dictionaryId),

    duplicate: ({ param, json = {} }: { param: DictionaryParams; json?: { name?: string } }) =>
      goSvcClient.dictionary.duplicate(param.organizationSlug, param.dictionaryId, json),

    words: ({
      param,
      query = {},
    }: {
      param: DictionaryParams;
      query?: PageQuery & { locale?: string; q?: string; sort?: DictionaryWordSort };
    }) =>
      goSvcClient.dictionary.words.list(param.organizationSlug, param.dictionaryId, {
        ...pageQuery(query),
        ...(query.locale ? { locale: query.locale } : {}),
        ...(query.q?.trim() ? { q: query.q.trim() } : {}),
        ...(query.sort ? { sort: query.sort } : {}),
      }),

    addWord: ({
      param,
      json,
    }: {
      param: DictionaryParams;
      json: { locale: string; word: string; matchCase?: boolean };
    }) => goSvcClient.dictionary.words.add(param.organizationSlug, param.dictionaryId, json),

    updateWord: ({
      param,
      json,
    }: {
      param: DictionaryParams & { wordId: string };
      json: { matchCase: boolean };
    }) =>
      goSvcClient.dictionary.words.update(
        param.organizationSlug,
        param.dictionaryId,
        param.wordId,
        json,
      ),

    removeWord: ({ param }: { param: DictionaryParams & { wordId: string } }) =>
      goSvcClient.dictionary.words.delete(param.organizationSlug, param.dictionaryId, param.wordId),

    importWords: ({
      param,
      json,
    }: {
      param: DictionaryParams;
      json: {
        locale: string;
        content: string;
        dryRun?: boolean;
        origin?: "file" | "paste";
        fileName?: string;
        matchCase?: boolean;
      };
    }) => goSvcClient.dictionary.words.import(param.organizationSlug, param.dictionaryId, json),

    bulkWords: ({
      param,
      json,
    }: {
      param: DictionaryParams;
      json: { action: "delete" | "move"; wordIds: string[]; locale?: string };
    }) => goSvcClient.dictionary.words.bulk(param.organizationSlug, param.dictionaryId, json),

    /** Without a locale, downloads every locale as a locale,word CSV. */
    exportWords: ({
      param,
      query = {},
    }: {
      param: DictionaryParams;
      query?: { locale?: string };
    }) =>
      goSvcClient.dictionary.words.export(param.organizationSlug, param.dictionaryId, query.locale),

    projects: ({ param }: { param: DictionaryParams }) =>
      goSvcClient.dictionary.projects.list(param.organizationSlug, param.dictionaryId),

    attachProject: ({
      param,
      json,
    }: {
      param: DictionaryParams;
      json: { projectId: string; priority?: number };
    }) => goSvcClient.dictionary.projects.attach(param.organizationSlug, param.dictionaryId, json),

    detachProject: ({ param }: { param: DictionaryParams & { projectId: string } }) =>
      goSvcClient.dictionary.projects.detach(
        param.organizationSlug,
        param.dictionaryId,
        param.projectId,
      ),

    projectDictionaries: ({ param }: { param: ProjectParams }) =>
      goSvcClient.dictionary.project.list(param.organizationSlug, param.projectId),

    attachDictionary: ({
      param,
      json,
    }: {
      param: ProjectParams;
      json: { dictionaryId: string; priority?: number };
    }) => goSvcClient.dictionary.project.attach(param.organizationSlug, param.projectId, json),

    detachDictionary: ({ param }: { param: ProjectParams & { dictionaryId: string } }) =>
      goSvcClient.dictionary.project.detach(
        param.organizationSlug,
        param.projectId,
        param.dictionaryId,
      ),

    resolvedWords: ({ param, query }: { param: ProjectParams; query: { locale: string } }) =>
      goSvcClient.dictionary.project.resolvedWords(
        param.organizationSlug,
        param.projectId,
        query.locale,
      ),
  };
}
