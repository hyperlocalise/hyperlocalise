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
import { randomUUID } from "node:crypto";

import type { OtaManifestSnapshot, OtaReleaseContents } from "@/lib/database/schema/ota";
import type { OtaDistributionFormat } from "@/lib/database/types";

import { OTA_CACHE_CONTROL, otaContentType, otaManifestContentType } from "./formats";
import type { OtaReleaseSnapshot } from "./snapshot";
import { otaObjectKey, type OtaObjectStore, type OtaStoredObject } from "./store";

/** Files written or copied at once. Object storage is far away, so one at a time is slow. */
const OTA_STORE_CONCURRENCY = 8;

/**
 * Runs `task` for every item, a few at a time. Unlike `Promise.all`, a failure is thrown only once
 * every started task has ended, so a caller that then deletes the files cannot race a late write.
 */
async function forEachSettled<T>(
  items: readonly T[],
  task: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  let failure: { error: unknown } | null = null;
  async function worker() {
    while (!failure && next < items.length) {
      const item = items[next] as T;
      next += 1;
      try {
        await task(item);
      } catch (error) {
        failure ??= { error };
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(OTA_STORE_CONCURRENCY, items.length) }, () => worker()),
  );
  if (failure) {
    throw (failure as { error: unknown }).error;
  }
}

export async function publishOtaSnapshot(input: {
  store: OtaObjectStore;
  hash: string;
  format: Parameters<typeof otaContentType>[0];
  snapshot: OtaReleaseSnapshot;
}): Promise<string> {
  await forEachSettled(input.snapshot.files, (file) =>
    input.store.put({
      key: otaObjectKey(input.hash, file.relativePath),
      body: file.body,
      contentType: otaContentType(input.format),
      cacheControl: OTA_CACHE_CONTROL,
    }),
  );

  // Last, so apps never read a manifest whose files are not there yet.
  const manifestBody = Buffer.from(`${JSON.stringify(input.snapshot.manifest)}\n`, "utf8");
  const manifestKey = otaObjectKey(input.hash, "manifest.json");
  await input.store.put({
    key: manifestKey,
    body: manifestBody,
    contentType: otaManifestContentType(),
    cacheControl: OTA_CACHE_CONTROL,
  });
  return manifestKey;
}

/**
 * Writes the snapshot under a throwaway prefix outside every public hash, so a destination that
 * refuses writes (permissions, quota, a bad endpoint) fails before any live file changes. Returns
 * the prefix; delete it with `deleteOtaStaging` once the live files are written or abandoned.
 */
export async function stageOtaSnapshot(input: {
  store: OtaObjectStore;
  format: OtaDistributionFormat;
  snapshot: OtaReleaseSnapshot;
}): Promise<string> {
  const prefix = `_staging/${randomUUID()}`;
  try {
    await publishOtaSnapshot({ ...input, hash: prefix });
  } catch (error) {
    await deleteOtaStaging(input.store, prefix).catch(() => undefined);
    throw error;
  }
  return prefix;
}

export async function deleteOtaStaging(store: OtaObjectStore, prefix: string): Promise<void> {
  await store.deletePrefix(`${prefix}/`);
}

export const PUBLIC_TO_DISTRIBUTION_FORMAT = {
  json: "json",
  "android-xml": "android_xml",
  "ios-strings": "ios_strings",
} as const satisfies Record<OtaManifestSnapshot["format"], OtaDistributionFormat>;

function releaseContentFiles(contents: OtaReleaseContents): { path: string; body: string }[] {
  return Object.entries(contents).flatMap(([locale, files]) =>
    Object.entries(files).map(([exportPath, body]) => ({
      path: `/content/${locale}/${exportPath}`,
      body,
    })),
  );
}

/**
 * Writes a release's files from its saved manifest and contents. Used to put the previous live
 * release back when writing a new one stops part way, and to copy a release to a new destination.
 */
export async function restoreOtaRelease(input: {
  store: OtaObjectStore;
  hash: string;
  manifest: OtaManifestSnapshot;
  contents: OtaReleaseContents;
}): Promise<void> {
  const contentType = otaContentType(PUBLIC_TO_DISTRIBUTION_FORMAT[input.manifest.format]);
  await forEachSettled(releaseContentFiles(input.contents), (file) =>
    input.store.put({
      key: otaObjectKey(input.hash, file.path),
      body: Buffer.from(file.body, "utf8"),
      contentType,
      cacheControl: OTA_CACHE_CONTROL,
    }),
  );
  await writeOtaManifest(input);
}

/** Writes only the manifest, for a change that leaves every content file as it is. */
export async function writeOtaManifest(input: {
  store: OtaObjectStore;
  hash: string;
  manifest: OtaManifestSnapshot;
}): Promise<void> {
  await input.store.put({
    key: otaObjectKey(input.hash, "manifest.json"),
    body: Buffer.from(`${JSON.stringify(input.manifest)}\n`, "utf8"),
    contentType: otaManifestContentType(),
    cacheControl: OTA_CACHE_CONTROL,
  });
}

export async function copyOtaPrefix(
  store: OtaObjectStore,
  fromHash: string,
  toHash: string,
): Promise<number> {
  const prefix = `${fromHash}/`;
  const keys = await store.listPrefix(prefix);
  let copied = 0;
  async function copy(key: string) {
    const stored = await store.get(key);
    if (!stored) {
      return;
    }
    await store.put({
      key: `${toHash}/${key.slice(prefix.length)}`,
      body: stored.body,
      contentType: stored.contentType,
      cacheControl: stored.cacheControl,
    });
    copied += 1;
  }
  const manifestKey = otaObjectKey(fromHash, "manifest.json");
  await forEachSettled(
    keys.filter((key) => key !== manifestKey),
    copy,
  );
  if (keys.includes(manifestKey)) {
    await copy(manifestKey);
  }
  return copied;
}

/**
 * Reads a release back from storage and compares every file with what was saved. Returns the paths
 * that are missing or differ; empty means the copy is complete.
 */
export async function findOtaReleaseMismatches(input: {
  store: OtaObjectStore;
  hash: string;
  manifest: OtaManifestSnapshot;
  contents: OtaReleaseContents;
}): Promise<string[]> {
  const mismatches: string[] = [];
  const expected = [
    ...releaseContentFiles(input.contents),
    { path: "/manifest.json", body: `${JSON.stringify(input.manifest)}\n` },
  ];
  await forEachSettled(expected, async (file) => {
    const stored = await input.store.get(otaObjectKey(input.hash, file.path));
    if (!stored || stored.body.toString("utf8") !== file.body) {
      mismatches.push(file.path);
    }
  });
  return mismatches.sort();
}

export type OtaSavedFile = { key: string } & OtaStoredObject;

/** Reads every file stored under a hash, so `writeOtaFiles` can put them back. */
export async function readOtaFiles(store: OtaObjectStore, hash: string): Promise<OtaSavedFile[]> {
  const files: OtaSavedFile[] = [];
  await forEachSettled(await store.listPrefix(`${hash}/`), async (key) => {
    const stored = await store.get(key);
    if (stored) {
      files.push({ key, ...stored });
    }
  });
  return files;
}

/** Writes saved files back, the manifest last so apps never read it before its content. */
export async function writeOtaFiles(
  store: OtaObjectStore,
  hash: string,
  files: readonly OtaSavedFile[],
): Promise<void> {
  const manifestKey = otaObjectKey(hash, "manifest.json");
  await forEachSettled(
    files.filter((file) => file.key !== manifestKey),
    (file) => store.put(file),
  );
  const manifest = files.find((file) => file.key === manifestKey);
  if (manifest) {
    await store.put(manifest);
  }
}

export async function deleteOtaPrefix(store: OtaObjectStore, hash: string): Promise<void> {
  await store.deletePrefix(`${hash}/`);
}

export function manifestArtifactPointer(hash: string): string {
  return otaObjectKey(hash, "manifest.json");
}

export function parseStoredManifest(body: Buffer): OtaManifestSnapshot | null {
  try {
    const parsed = JSON.parse(body.toString("utf8")) as OtaManifestSnapshot;
    if (parsed.schema_version !== 1 || typeof parsed.timestamp !== "number") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
