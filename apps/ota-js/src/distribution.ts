import { OtaError } from "./errors";
import { parseManifest, type OtaManifest } from "./manifest";
import { requestFirst, toOtaError, type OtaRequestOptions } from "./request";
import { readJson, writeJson, type OtaStorage } from "./storage";

export interface DistributionContext extends OtaRequestOptions {
  storage: OtaStorage;
  pollIntervalMs: number;
  now: () => number;
  report: (error: OtaError) => void;
}

/** One distribution's manifest and files, kept in storage under its hash. */
export interface Distribution {
  readonly hash: string;
  /** The release kept from an earlier request or app start. */
  saved(): Promise<OtaManifest | undefined>;
  getManifest(force: boolean): Promise<OtaManifest>;
  loadFile(path: string, timestamp: number): Promise<string>;
  forget(): Promise<void>;
}

interface StoredManifest {
  manifest: OtaManifest;
  fetchedAt: number;
}

interface StoredContent {
  timestamp: number;
  body: string;
}

export function createDistribution(
  hash: string,
  baseUrls: readonly string[],
  context: DistributionContext,
): Distribution {
  const { storage, pollIntervalMs, now, report } = context;
  const manifestKey = `hlota:v1:${hash}:manifest`;
  const contentKey = (path: string) => `hlota:v1:${hash}:content:${path}`;

  let current: StoredManifest | undefined;
  let restoring: Promise<void> | undefined;
  let manifestRequest: Promise<OtaManifest> | undefined;
  const contentRequests = new Map<string, Promise<string>>();

  async function request(path: string, query: string): Promise<string> {
    const urls = baseUrls.map((base) => `${base}/${hash}${path}?${query}`);
    try {
      return await requestFirst(urls, { method: "GET" }, context);
    } catch (error) {
      if (error instanceof OtaError && error.status === 404) {
        throw new OtaError("not_found", "OTA distribution not found or revoked", {
          status: 404,
          url: error.url,
        });
      }
      throw error;
    }
  }

  function restore(): Promise<void> {
    restoring ??= (async () => {
      const stored = await readJson<StoredManifest>(storage, manifestKey);
      if (!current && stored) {
        try {
          current = { manifest: parseManifest(stored.manifest), fetchedAt: stored.fetchedAt };
        } catch {
          await storage.removeItem(manifestKey);
        }
      }
    })();
    return restoring;
  }

  async function forget(): Promise<void> {
    await restore();
    const paths = current ? Object.values(current.manifest.content).flat() : [];
    current = undefined;
    await Promise.all(
      [manifestKey, ...paths.map(contentKey)].map((key) => storage.removeItem(key)),
    );
  }

  async function fetchManifest(): Promise<OtaManifest> {
    // Bucketed so clients share CDN cache entries while still seeing a
    // release within one poll interval of it going out.
    const bucket = Math.floor(now() / pollIntervalMs);
    const body = await request("/manifest.json", `t=${bucket}`);
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch (error) {
      throw new OtaError("invalid_manifest", "OTA manifest is not valid JSON", { cause: error });
    }
    const manifest = parseManifest(parsed);
    current = { manifest, fetchedAt: now() };
    await writeJson(storage, manifestKey, current);
    return manifest;
  }

  return {
    hash,
    async saved() {
      await restore();
      return current?.manifest;
    },
    async getManifest(force) {
      await restore();
      if (!force && current && now() - current.fetchedAt < pollIntervalMs) {
        return current.manifest;
      }
      manifestRequest ??= fetchManifest().finally(() => {
        manifestRequest = undefined;
      });
      try {
        return await manifestRequest;
      } catch (error) {
        const otaError = toOtaError(error, "manifest");
        if (otaError.code === "not_found") {
          await forget();
          throw otaError;
        }
        if (current) {
          report(otaError);
          return current.manifest;
        }
        throw otaError;
      }
    },
    async loadFile(path, timestamp) {
      const key = contentKey(path);
      const stored = await readJson<StoredContent>(storage, key);
      if (stored && stored.timestamp === timestamp) {
        return stored.body;
      }
      const inflightKey = `${path}@${timestamp}`;
      let pending = contentRequests.get(inflightKey);
      if (!pending) {
        pending = request(path, `t=${timestamp}`)
          .then(async (body) => {
            await writeJson(storage, key, { timestamp, body } satisfies StoredContent);
            return body;
          })
          .catch((error: unknown) => {
            const otaError = toOtaError(error, path);
            // An older release beats no strings at all.
            if (stored && otaError.code !== "not_found") {
              report(otaError);
              return stored.body;
            }
            throw otaError;
          })
          .finally(() => {
            contentRequests.delete(inflightKey);
          });
        contentRequests.set(inflightKey, pending);
      }
      return pending;
    },
    forget,
  };
}
