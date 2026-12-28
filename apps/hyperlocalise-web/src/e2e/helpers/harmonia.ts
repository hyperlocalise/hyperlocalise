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
import { create } from "@bufbuild/protobuf";
import { eq } from "drizzle-orm";
import { expect, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { ScopeKind, ScopeSchema } from "@/lib/harmonia/gen/harmonia/v1/subscribe_pb";
import { HarmoniaClient, type ScopeView } from "@/lib/harmonia/harmonia-client";
import { IndexedDbReplica } from "@/lib/harmonia/indexed-db-replica";

import { SAVED, type SeededFile } from "./content-editor-fixture";
import type { EmulatorIdentity } from "./emulator-identity";
import { emulatorAccessToken } from "./session-cookie";

export const HARMONIA_URL = process.env.E2E_HARMONIA_URL ?? "http://localhost:8082";

const MAIN_BRANCH = "main";

/** One file in one language, as Harmonia names it. */
export async function harmoniaScope(
  project: { organizationId: string; projectId: string },
  file: SeededFile,
  locale: string,
) {
  const [sourceFile] = await db
    .select({ id: schema.repositorySourceFileVersions.repositorySourceFileId })
    .from(schema.repositorySourceFileVersions)
    .where(eq(schema.repositorySourceFileVersions.id, file.versionId));
  return create(ScopeSchema, {
    organizationId: project.organizationId,
    projectId: project.projectId,
    branch: MAIN_BRANCH,
    fileId: sourceFile!.id,
    locale,
  });
}

export type HarmoniaScope = Awaited<ReturnType<typeof harmoniaScope>>;

/** A part of that file, as the editor follows a large one: these strings, or its activity. */
export function harmoniaFilePart(scope: HarmoniaScope, part: "activity" | readonly string[]) {
  const { organizationId, projectId, branch, fileId, locale } = scope;
  return create(ScopeSchema, {
    organizationId,
    projectId,
    branch,
    fileId,
    locale,
    ...(part === "activity"
      ? { kind: ScopeKind.FILE_ACTIVITY }
      : { kind: ScopeKind.FILE_STRINGS, keyIds: part.toSorted() }),
  });
}

/**
 * Opens a file through the sync service as this person, with the client the web app has for it.
 * It needs an `indexedDB`. Close the editor when done, in a `finally`.
 */
export async function openHarmoniaFile(
  identity: EmulatorIdentity,
  userId: string,
  scope: HarmoniaScope,
) {
  const owner = { userId, organizationId: scope.organizationId };
  const onRejected = vi.fn();
  const onError = vi.fn();
  let view: ScopeView | undefined;
  const client = new HarmoniaClient({
    owner,
    baseUrl: HARMONIA_URL,
    version: "1.0.0",
    session: async () => ({ ...owner, token: await emulatorAccessToken(identity) }),
    replica: new IndexedDbReplica(),
    onRejected,
    onError,
  });
  client.subscribe(scope, (next) => {
    view = next;
  });
  await client.start();

  return {
    onRejected,
    onError,
    close: () => client.close(),
    text: (keyId: string) => view?.rows.get(keyId)?.text,
    /** All that this scope holds, or undefined before the first answer. */
    view: () => view,
    /** Follows another scope over the same connection. */
    follow(other: HarmoniaScope) {
      let latest: ScopeView | undefined;
      const stop = client.subscribe(other, (next) => {
        latest = next;
      });
      return { view: () => latest, stop };
    },
    /** How far the rows can be trusted, or undefined before the first answer. */
    status: () => view?.status,
    /** Waits until this person sees the text, and nothing they typed is still on its way. */
    async sees(keyId: string, text: string) {
      await vi.waitFor(() => {
        expect(view?.rows.get(keyId)?.text, String(onError.mock.lastCall?.[0])).toBe(text);
        expect(view?.pending).toHaveLength(0);
      }, SAVED);
    },
    /** Saves over the version this person sees now, or over an older one. */
    async save(keyId: string, text: string, baseVersion?: bigint) {
      await client.saveTranslation(
        scope,
        keyId,
        text,
        baseVersion ?? view?.rows.get(keyId)?.version ?? BigInt(0),
      );
    },
    version: (keyId: string) => view?.rows.get(keyId)?.version ?? BigInt(0),
  };
}
