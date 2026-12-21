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
import type { OtaManifestSnapshot, OtaReleaseContents } from "@/lib/database/schema/ota";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { readBoundedResponseBody, withPublicHttpFetch } from "@/lib/security/public-http-fetch";

import { parseStoredManifest } from "./publisher";
import { otaContentUrl, otaManifestUrl } from "./urls";

const logger = createLogger("ota-public-check");

const PUBLIC_CHECK_TIMEOUT_MS = 10_000;
const PUBLIC_CHECK_ATTEMPTS = 2;
const PUBLIC_CHECK_RETRY_MS = 1_000;
const PUBLIC_CHECK_CONCURRENCY = 4;

/** Room for a manifest, whose size is not known before it is read. */
const MIN_PUBLIC_FILE_BYTES = 5 * 1024 * 1024;

export type OtaPublicReader = (url: string, maxBytes: number) => Promise<Buffer | null>;

/** Reads a public file as an app would. Null when it does not answer 200. */
const readPublicFile: OtaPublicReader = (url, maxBytes) =>
  withPublicHttpFetch(
    url,
    { method: "GET", signal: AbortSignal.timeout(PUBLIC_CHECK_TIMEOUT_MS) },
    async (response) => {
      if (response.status !== 200) {
        await response.body?.cancel();
        return null;
      }
      return Buffer.from(await readBoundedResponseBody(response, maxBytes));
    },
    { maxResponseSize: maxBytes },
  );

let readerForTests: OtaPublicReader | null = null;

export function setOtaPublicReaderForTests(reader: OtaPublicReader | null) {
  readerForTests = reader;
}

/** JSON with sorted object keys: Postgres does not keep the key order a manifest was written in. */
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, nested: unknown) =>
    nested && typeof nested === "object" && !Array.isArray(nested)
      ? Object.fromEntries(Object.entries(nested).sort(([a], [b]) => (a < b ? -1 : 1)))
      : nested,
  );
}

async function servesFile(
  url: string,
  timestamp: number,
  expectedBytes: number,
  matches: (body: Buffer) => boolean,
): Promise<boolean> {
  const read = readerForTests ?? readPublicFile;
  for (let attempt = 1; attempt <= PUBLIC_CHECK_ATTEMPTS; attempt += 1) {
    try {
      const body = await read(
        `${url}?t=${timestamp}`,
        Math.max(expectedBytes, MIN_PUBLIC_FILE_BYTES),
      );
      if (body && matches(body)) {
        return true;
      }
    } catch (error) {
      logger.warn("ota_public_check_request_failed", { error: serializeErrorForLog(error) });
    }
    if (attempt < PUBLIC_CHECK_ATTEMPTS && !readerForTests) {
      await new Promise((resolve) => setTimeout(resolve, PUBLIC_CHECK_RETRY_MS));
    }
  }
  return false;
}

/**
 * Whether apps reading `publicBaseUrl` get exactly this release: its manifest and, when `contents`
 * is given, one file per locale. Storage can hold the right files while the public URL points at
 * another bucket or refuses to serve them, and only this check sees that.
 */
export async function isOtaReleasePublic(input: {
  publicBaseUrl: string;
  hash: string;
  manifest: OtaManifestSnapshot;
  contents?: OtaReleaseContents;
}): Promise<boolean> {
  const { hash, manifest, publicBaseUrl } = input;
  const expected = canonicalJson(manifest);
  const manifestServed = await servesFile(
    otaManifestUrl(publicBaseUrl, hash),
    manifest.timestamp,
    Buffer.byteLength(expected),
    (body) => {
      const served = parseStoredManifest(body);
      return served !== null && canonicalJson(served) === expected;
    },
  );
  if (!manifestServed || !input.contents) {
    return manifestServed;
  }
  const samples = Object.entries(input.contents).flatMap(([locale, files]) => {
    const [first] = Object.entries(files);
    return first ? [{ path: `/content/${locale}/${first[0]}`, body: first[1] }] : [];
  });
  // One bad file settles it, and a URL that hangs must not be waited for once per locale.
  let allServed = true;
  await mapWithConcurrency(samples, PUBLIC_CHECK_CONCURRENCY, async (sample) => {
    if (!allServed) {
      return;
    }
    const served = await servesFile(
      otaContentUrl(publicBaseUrl, hash, sample.path),
      manifest.timestamp,
      Buffer.byteLength(sample.body),
      (body) => body.toString("utf8") === sample.body,
    );
    allServed &&= served;
  });
  return allServed;
}
