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
import { db } from "@/lib/database/client";
import type { OtaPublicFormat } from "@/lib/database/schema/ota";
import type { OtaDistribution } from "@/lib/database/types";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { readBoundedResponseBody, withPublicHttpFetch } from "@/lib/security/public-http-fetch";

import { parseStoredManifest } from "./publisher";
import { loadLiveRelease, resolveOtaSource } from "./release";
import { otaContentUrl, otaManifestUrl } from "./urls";

const ACCESS_CHECK_TIMEOUT_MS = 10_000;
const ACCESS_CHECK_CONCURRENCY = 4;
/** Files of one distribution share a folder, so a few show whether apps can read them all. */
const ACCESS_CHECK_MAX_FILES = 20;
const MAX_MANIFEST_BYTES = 5 * 1024 * 1024;

export type OtaIntegrationFile = { path: string; url: string };

/** Where apps read the live release, with every file of it. */
export type OtaIntegration = {
  /** The URL in front of the hash. */
  baseUrl: string;
  /** Served by the Hyperlocalise CDN, not by the workspace's own storage. */
  hosted: boolean;
  publicHash: string;
  manifestUrl: string;
  sequence: number;
  releasedAt: string;
  /** The live manifest's `timestamp`. */
  timestamp: number;
  format: OtaPublicFormat;
  locales: { locale: string; files: OtaIntegrationFile[] }[];
};

/** Null while apps get nothing: the distribution is unpublished or revoked. */
export async function loadOtaIntegration(
  distribution: OtaDistribution,
): Promise<OtaIntegration | null> {
  if (distribution.revokedAt) {
    return null;
  }
  const release = await loadLiveRelease(distribution.id);
  if (!release) {
    return null;
  }
  const { destination, publicBaseUrl } = await resolveOtaSource(distribution, db);
  const { manifest } = release;
  return {
    baseUrl: publicBaseUrl.replace(/\/+$/, ""),
    hosted: destination === null,
    publicHash: distribution.publicHash,
    manifestUrl: otaManifestUrl(publicBaseUrl, distribution.publicHash),
    sequence: release.sequence,
    releasedAt: release.releasedAt.toISOString(),
    timestamp: manifest.timestamp,
    format: manifest.format,
    locales: manifest.languages.map((locale) => ({
      locale,
      files: (manifest.content[locale] ?? []).map((path) => ({
        path,
        url: otaContentUrl(publicBaseUrl, distribution.publicHash, path),
      })),
    })),
  };
}

export type OtaAccessStatus =
  | "ok"
  | "denied"
  | "not_found"
  | "http_error"
  /** No answer: a wrong address, a timeout, or a refused connection. */
  | "unreachable"
  /** The manifest answers, but it is not the live release's. */
  | "outdated";

export type OtaAccessResult = {
  url: string;
  status: OtaAccessStatus;
  /** Whether a web app on another origin may read the response. */
  allowsBrowsers: boolean;
};

export type OtaAccessCheck = { results: OtaAccessResult[] };

type PublicFetch = typeof withPublicHttpFetch;

function statusOf(response: Response): OtaAccessStatus {
  if (response.status === 200) {
    return "ok";
  }
  if (response.status === 401 || response.status === 403) {
    return "denied";
  }
  return response.status === 404 ? "not_found" : "http_error";
}

/** Reads the manifest and one locale's files from the public URL, as an app would. */
export async function checkOtaIntegrationAccess(
  integration: OtaIntegration,
  locale: string,
  publicFetch: PublicFetch = withPublicHttpFetch,
): Promise<OtaAccessCheck> {
  async function check(url: string, isManifest: boolean): Promise<OtaAccessResult> {
    try {
      return await publicFetch(
        `${url}?t=${integration.timestamp}`,
        {
          method: "GET",
          headers: { Origin: "https://app.example.com" },
          signal: AbortSignal.timeout(ACCESS_CHECK_TIMEOUT_MS),
        },
        async (response) => {
          const allowsBrowsers = response.headers.get("access-control-allow-origin") === "*";
          let status = statusOf(response);
          if (status === "ok" && isManifest) {
            const body = Buffer.from(await readBoundedResponseBody(response, MAX_MANIFEST_BYTES));
            if (parseStoredManifest(body)?.timestamp !== integration.timestamp) {
              status = "outdated";
            }
          } else {
            await response.body?.cancel();
          }
          return { url, status, allowsBrowsers };
        },
        { maxResponseSize: MAX_MANIFEST_BYTES },
      );
    } catch {
      return { url, status: "unreachable", allowsBrowsers: false };
    }
  }

  const files = integration.locales.find((item) => item.locale === locale)?.files ?? [];
  const urls = [
    integration.manifestUrl,
    ...files.slice(0, ACCESS_CHECK_MAX_FILES).map((file) => file.url),
  ];
  return {
    results: await mapWithConcurrency(urls, ACCESS_CHECK_CONCURRENCY, (url) =>
      check(url, url === integration.manifestUrl),
    ),
  };
}
