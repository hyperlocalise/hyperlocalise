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
/**
 * Smartling, Phrase and Lokalise as the workflow steps meet them: a project that takes a file, a job
 * for it, and people who finish that job. Each stands in docker/{smartling,phrase,lokalise}-mock-e2e.
 */
import type { Page } from "playwright";

import type { EmulatorIdentity } from "./emulator-identity";
import {
  buildLokaliseAccount,
  completeLokaliseTask,
  connectLokalise,
  readLokaliseKeys,
  readLokaliseWrites,
  setLokaliseMode,
  translateInLokalise,
} from "./lokalise-fixture";
import {
  buildPhraseAccount,
  completePhraseJob,
  connectPhrase,
  readPhraseRequests,
  setPhraseMode,
} from "./phrase-fixture";
import {
  buildSmartlingAccount,
  connectSmartling,
  readSmartlingRequests,
  setSmartlingJobStatus,
  setSmartlingMode,
} from "./smartling-fixture";

/** Translations by string key. A key left out has none. */
type Translations = Record<string, string>;

/** A job the TMS was asked to make. */
type RequestedJob = {
  languages: string[];
  dueAt: Date;
  /** Null for Phrase, which names a job after its file. */
  title: string | null;
  /** The uploaded file's name in the TMS, and its text. */
  fileName: string;
  file: string;
};

export type TmsForWork = {
  provider: "smartling" | "phrase" | "lokalise";
  tmsProjectId: string;
  /** The TMS's own codes for French and German. */
  french: string;
  german: string;
  connect: (page: Page, owner: EmulatorIdentity) => Promise<void>;
  /** The jobs the app asked for, oldest first. */
  readRequestedJobs: () => Promise<RequestedJob[]>;
  /** People translate and finish the jobs, which hold French first. */
  finish: (jobIds: string[], french: Translations, german: Translations) => Promise<void>;
  setMode: (mode: "normal" | "fail" | "revoked") => Promise<void>;
};

const isPost = (path: RegExp) => (request: { method: string; path: string }) =>
  request.method === "POST" && path.test(request.path);

export function smartlingForWork() {
  const { account, project } = buildSmartlingAccount();
  const [french, german] = project.targetLocales as [string, string];
  const tms: TmsForWork = {
    provider: "smartling",
    tmsProjectId: project.id,
    french,
    german,
    connect: (page, owner) => connectSmartling(page, owner, account),
    readRequestedJobs: async () => {
      const requests = await readSmartlingRequests(account);
      const uploads = requests.filter(isPost(/^\/files-api\/.*\/file$/));
      return requests.filter(isPost(/^\/jobs-api\/.*\/jobs$/)).map(({ body }, index) => {
        const job = body as { targetLocaleIds: string[]; dueDate: string; jobName: string };
        const upload = uploads[index]!.body as { fileUri: string; file: string };
        return {
          languages: job.targetLocaleIds,
          dueAt: new Date(job.dueDate),
          title: job.jobName,
          fileName: upload.fileUri,
          file: upload.file,
        };
      });
    },
    finish: async ([jobId], frenchTexts, germanTexts) =>
      setSmartlingJobStatus(account, jobId!, "COMPLETED", {
        [french]: JSON.stringify(frenchTexts),
        [german]: JSON.stringify(germanTexts),
      }),
    setMode: (mode) => setSmartlingMode(account, mode),
  };
  return { ...tms, account, project };
}

export function phraseForWork(): TmsForWork {
  const { account, project } = buildPhraseAccount();
  const [french, german] = project.targetLangs as [string, string];
  return {
    provider: "phrase",
    tmsProjectId: project.uid,
    french,
    german,
    connect: (page, owner) => connectPhrase(page, owner, account),
    readRequestedJobs: async () =>
      (await readPhraseRequests(account))
        .filter(isPost(/^\/v1\/projects\/[^/]+\/jobs$/))
        .map(({ body, memsource }) => ({
          languages: memsource!.targetLangs,
          dueAt: new Date(memsource!.due!),
          title: null,
          // The mock refuses an upload without a file name.
          fileName: "app.json",
          file: body as string,
        })),
    finish: async ([frenchJob, germanJob], frenchTexts, germanTexts) => {
      await completePhraseJob(account, frenchJob!, JSON.stringify(frenchTexts));
      await completePhraseJob(account, germanJob!, JSON.stringify(germanTexts));
    },
    setMode: (mode) => setPhraseMode(account, mode),
  };
}

export function lokaliseForWork(): TmsForWork {
  const { account, project } = buildLokaliseAccount();
  const [, french, german] = project.languages.map(({ iso }) => iso) as [string, string, string];
  let file = "";
  return {
    provider: "lokalise",
    tmsProjectId: project.id,
    french,
    german,
    connect: (page, owner) => connectLokalise(page, owner, account),
    readRequestedJobs: async () => {
      const writes = await readLokaliseWrites(account);
      const uploads = writes.filter(isPost(/\/files\/upload$/));
      return writes.filter(isPost(/\/tasks$/)).map(({ body }, index) => {
        const task = body as {
          languages: { language_iso: string }[];
          due_date: string;
          title: string;
        };
        const upload = uploads[index]!.body as { filename: string; data: string };
        file = upload.filename;
        return {
          languages: task.languages.map((language) => language.language_iso),
          dueAt: new Date(`${task.due_date.replace(" ", "T")}Z`),
          title: task.title,
          fileName: file,
          file: Buffer.from(upload.data, "base64").toString("utf8"),
        };
      });
    },
    finish: async ([taskId], frenchTexts, germanTexts) => {
      for (const key of await readLokaliseKeys(account, file)) {
        const texts = { [french]: frenchTexts[key.name], [german]: germanTexts[key.name] };
        for (const [language, text] of Object.entries(texts)) {
          if (text) await translateInLokalise(account, key, { text }, language);
        }
      }
      await completeLokaliseTask(account, taskId!);
    },
    setMode: (mode) => setLokaliseMode(account, mode),
  };
}
