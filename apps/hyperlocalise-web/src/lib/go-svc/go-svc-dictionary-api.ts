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
import type {
  DictionaryBulkWordsResult,
  DictionaryImportResult,
  DictionaryProject,
  DictionaryRecord,
  DictionaryWord,
  DictionaryWordSort,
  GoSvcPageQuery,
  GoSvcRequestOptions,
} from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

export class GoSvcDictionaryApi {
  readonly words: GoSvcDictionaryWordsApi;
  readonly projects: GoSvcDictionaryProjectsApi;
  readonly project: GoSvcProjectDictionariesApi;

  constructor(private readonly request: GoSvcRequest) {
    this.words = new GoSvcDictionaryWordsApi(request);
    this.projects = new GoSvcDictionaryProjectsApi(request);
    this.project = new GoSvcProjectDictionariesApi(request);
  }

  list(
    organizationSlug: string,
    query: GoSvcPageQuery & { search?: string; projectId?: string } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ dictionaries: DictionaryRecord[]; total: number }>(
      orgPath(organizationSlug, "dictionaries"),
      { query, ...options },
    );
  }

  create(
    organizationSlug: string,
    body: { name: string; description?: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ dictionary: DictionaryRecord }>(
      orgPath(organizationSlug, "dictionaries"),
      { method: "POST", body, ...options },
    );
  }

  get(organizationSlug: string, dictionaryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ dictionary: DictionaryRecord }>(
      orgPath(organizationSlug, "dictionaries", dictionaryId),
      options,
    );
  }

  update(
    organizationSlug: string,
    dictionaryId: string,
    body: {
      name?: string;
      description?: string;
      status?: DictionaryRecord["status"];
      /** Replaces the whole list. */
      sharedLocales?: string[];
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ dictionary: DictionaryRecord }>(
      orgPath(organizationSlug, "dictionaries", dictionaryId),
      { method: "PATCH", body, ...options },
    );
  }

  delete(organizationSlug: string, dictionaryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.empty(orgPath(organizationSlug, "dictionaries", dictionaryId), {
      method: "DELETE",
      ...options,
    });
  }

  /** Copies the dictionary and its words as a new draft, without its projects. */
  duplicate(
    organizationSlug: string,
    dictionaryId: string,
    body: { name?: string } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ dictionary: DictionaryRecord }>(
      orgPath(organizationSlug, "dictionaries", dictionaryId, "duplicate"),
      { method: "POST", body, ...options },
    );
  }
}

export class GoSvcDictionaryWordsApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(
    organizationSlug: string,
    dictionaryId: string,
    query: GoSvcPageQuery & { locale?: string; q?: string; sort?: DictionaryWordSort } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ words: DictionaryWord[]; total: number }>(
      orgPath(organizationSlug, "dictionaries", dictionaryId, "words"),
      { query, ...options },
    );
  }

  add(
    organizationSlug: string,
    dictionaryId: string,
    body: { locale: string; word: string; matchCase?: boolean },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ word: DictionaryWord }>(
      orgPath(organizationSlug, "dictionaries", dictionaryId, "words"),
      { method: "POST", body, ...options },
    );
  }

  update(
    organizationSlug: string,
    dictionaryId: string,
    wordId: string,
    body: { matchCase: boolean },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ word: DictionaryWord }>(
      orgPath(organizationSlug, "dictionaries", dictionaryId, "words", wordId),
      { method: "PATCH", body, ...options },
    );
  }

  delete(
    organizationSlug: string,
    dictionaryId: string,
    wordId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(
      orgPath(organizationSlug, "dictionaries", dictionaryId, "words", wordId),
      { method: "DELETE", ...options },
    );
  }

  import(
    organizationSlug: string,
    dictionaryId: string,
    body: {
      locale: string;
      content: string;
      /** Report what would be added without adding it. */
      dryRun?: boolean;
      /** "paste" for words typed into the app; defaults to "file". */
      origin?: "file" | "paste";
      fileName?: string;
      /** Turns Match case on for every word added. */
      matchCase?: boolean;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ import: DictionaryImportResult }>(
      orgPath(organizationSlug, "dictionaries", dictionaryId, "words", "import"),
      { method: "POST", body, ...options },
    );
  }

  /** Deletes words, or moves them to another locale (words it already has stay put). */
  bulk(
    organizationSlug: string,
    dictionaryId: string,
    body: { action: "delete" | "move"; wordIds: string[]; locale?: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<DictionaryBulkWordsResult>(
      orgPath(organizationSlug, "dictionaries", dictionaryId, "words", "bulk"),
      { method: "POST", body, ...options },
    );
  }

  /** One locale as .txt, or without a locale every locale as a locale,word CSV. */
  export(
    organizationSlug: string,
    dictionaryId: string,
    locale?: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.download(
      orgPath(organizationSlug, "dictionaries", dictionaryId, "words", "export"),
      { query: locale === undefined ? {} : { locale }, ...options },
    );
  }
}

export class GoSvcDictionaryProjectsApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(organizationSlug: string, dictionaryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ projects: DictionaryProject[] }>(
      orgPath(organizationSlug, "dictionaries", dictionaryId, "projects"),
      options,
    );
  }

  attach(
    organizationSlug: string,
    dictionaryId: string,
    body: { projectId: string; priority?: number },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ projects: DictionaryProject[] }>(
      orgPath(organizationSlug, "dictionaries", dictionaryId, "projects"),
      { method: "POST", body, ...options },
    );
  }

  detach(
    organizationSlug: string,
    dictionaryId: string,
    projectId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(
      orgPath(organizationSlug, "dictionaries", dictionaryId, "projects", projectId),
      { method: "DELETE", ...options },
    );
  }
}

export class GoSvcProjectDictionariesApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(organizationSlug: string, projectId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ dictionaries: (DictionaryRecord & { priority: number })[] }>(
      orgPath(organizationSlug, "projects", projectId, "dictionaries"),
      options,
    );
  }

  attach(
    organizationSlug: string,
    projectId: string,
    body: { dictionaryId: string; priority?: number },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ dictionary: DictionaryRecord & { priority: number } }>(
      orgPath(organizationSlug, "projects", projectId, "dictionaries"),
      { method: "POST", body, ...options },
    );
  }

  detach(
    organizationSlug: string,
    projectId: string,
    dictionaryId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(
      orgPath(organizationSlug, "projects", projectId, "dictionaries", dictionaryId),
      { method: "DELETE", ...options },
    );
  }

  resolvedWords(
    organizationSlug: string,
    projectId: string,
    locale: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      locale: string;
      words: string[];
      /** The entries of `words` accepted only as written. */
      caseSensitiveWords?: string[];
      wordsVersion: string;
      dictionaryIds: string[];
    }>(orgPath(organizationSlug, "projects", projectId, "dictionaries", "resolved"), {
      query: { locale },
      ...options,
    });
  }
}
