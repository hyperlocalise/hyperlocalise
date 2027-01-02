import { createDistribution, type Distribution } from "./distribution";
import { OtaError } from "./errors";
import {
  createExperiment,
  DEFAULT_EXPERIMENT_BASE_URL,
  DEFAULT_EXPERIMENT_FALLBACK_BASE_URLS,
  type ExperimentAnswer,
  type OtaAttributes,
  type OtaExperiment,
  type OtaExperimentOptions,
} from "./experiment";
import { resolveLocale } from "./locale";
import {
  namespaceFromPath,
  parseJsonMessages,
  type OtaManifest,
  type OtaMessages,
} from "./manifest";
import { toOtaError, trimSlash } from "./request";
import { createLocalStorage, type OtaStorage } from "./storage";

export const DEFAULT_BASE_URL = "https://public-api.hyperlocalise.com/ota";
export const DEFAULT_FALLBACK_BASE_URLS: readonly string[] = ["https://api.hyperlocalise.com/ota"];
/** The CDN caches for an hour; polling faster than this only adds load. */
export const MIN_POLL_INTERVAL_MS = 15 * 60 * 1000;
export const DEFAULT_TIMEOUT_MS = 10_000;

export interface OtaClientOptions {
  /** The distribution's 32-character public hash from Settings → CDN. */
  hash: string;
  /**
   * URL in front of the hash. Defaults to the Hyperlocalise CDN. For a custom
   * S3 destination, pass its public base URL (for example
   * `https://cdn.example.com`).
   */
  baseUrl?: string;
  /**
   * Tried in order when `baseUrl` is unreachable or returns a 5xx. Defaults to
   * the Hyperlocalise API host when `baseUrl` is not set, otherwise none.
   */
  fallbackBaseUrls?: readonly string[];
  /** Defaults to `globalThis.fetch`. */
  fetch?: typeof fetch;
  /**
   * Keeps the last release for offline starts. Defaults to `localStorage` in
   * browsers and memory elsewhere. Pass AsyncStorage in React Native.
   */
  storage?: OtaStorage;
  /** How long a manifest is reused, and the polling interval. Minimum 15 minutes. */
  pollIntervalMs?: number;
  /** Per-request timeout. Defaults to 10 seconds. */
  timeoutMs?: number;
  /**
   * Strings bundled with the app, by locale. Used when OTA is unreachable and
   * under OTA strings for keys the release does not have.
   */
  fallbackMessages?: Readonly<Record<string, OtaMessages>>;
  /**
   * Loads the distribution of the visitor's version in a Hyperlab experiment.
   * `hash` stays the distribution for everyone else.
   */
  experiment?: OtaExperimentOptions;
  /** Called for errors the client recovers from (stale cache or fallback served). */
  onError?: (error: OtaError) => void;
  /** Overridable clock for tests. */
  now?: () => number;
}

export interface OtaChangeEvent {
  /** The distribution now in use. An experiment can change it. */
  hash: string;
  previousHash: string;
  timestamp: number;
  previousTimestamp: number;
  manifest: OtaManifest;
}

export interface OtaContentFile {
  path: string;
  namespace: string;
  body: string;
}

export interface GetMessagesOptions {
  /** Only files with this basename (`messages` for `/messages.json`). */
  namespace?: string;
}

export interface OtaClient {
  /** The default distribution's hash. */
  readonly hash: string;
  getManifest(options?: { force?: boolean }): Promise<OtaManifest>;
  getLocales(): Promise<string[]>;
  resolveLocale(locale: string): Promise<string | undefined>;
  getMessages(locale: string, options?: GetMessagesOptions): Promise<OtaMessages>;
  getContent(locale: string): Promise<OtaContentFile[]>;
  /** The visitor's version, for your analytics. Nothing when Hyperlab gave no answer. */
  getExperiment(): Promise<OtaExperiment | undefined>;
  /** Asks again for another visitor, for example after sign-in. Resolves `true` when it changed the strings. */
  setVisitor(targetingKey: string, attributes?: OtaAttributes): Promise<boolean>;
  /**
   * Fetches the manifest, and the visitor's version, now. Resolves `true` when there is a new
   * release or another distribution.
   */
  refresh(): Promise<boolean>;
  subscribe(listener: (event: OtaChangeEvent) => void): () => void;
  startPolling(): void;
  stopPolling(): void;
}

export function createOtaClient(options: OtaClientOptions): OtaClient {
  const hash = options.hash.trim();
  if (!/^[A-Za-z0-9_-]+$/.test(hash)) {
    throw new TypeError("createOtaClient: `hash` must be the distribution's public hash");
  }

  const baseUrls = [
    trimSlash(options.baseUrl ?? DEFAULT_BASE_URL),
    ...(options.fallbackBaseUrls ?? (options.baseUrl ? [] : DEFAULT_FALLBACK_BASE_URLS)).map(
      trimSlash,
    ),
  ];
  const fetchImpl = options.fetch ?? globalThis.fetch?.bind(globalThis);
  if (!fetchImpl) {
    throw new TypeError("createOtaClient: no global fetch; pass `fetch` in options");
  }
  const storage = options.storage ?? createLocalStorage();
  const pollIntervalMs = Math.max(
    options.pollIntervalMs ?? MIN_POLL_INTERVAL_MS,
    MIN_POLL_INTERVAL_MS,
  );
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fallbackMessages = options.fallbackMessages ?? {};
  const now = options.now ?? Date.now;
  const report = (error: OtaError) => options.onError?.(error);

  const context = { fetch: fetchImpl, timeoutMs, storage, pollIntervalMs, now, report };
  const main = createDistribution(hash, baseUrls, context);
  const listeners = new Set<(event: OtaChangeEvent) => void>();
  let inUse: { hash: string; timestamp: number } | undefined;
  let pollTimer: ReturnType<typeof setInterval> | undefined;

  const origins = (
    options.experiment?.baseUrl
      ? [options.experiment.baseUrl]
      : [DEFAULT_EXPERIMENT_BASE_URL, ...DEFAULT_EXPERIMENT_FALLBACK_BASE_URLS]
  ).map(trimSlash);
  const packs = new Map<string, Distribution>();
  function packDistribution(pack: NonNullable<ExperimentAnswer["pack"]>): Distribution {
    if (pack.hash === hash) {
      return main;
    }
    const key = `${pack.baseUrl ?? ""} ${pack.hash}`;
    let distribution = packs.get(key);
    if (!distribution) {
      const bases = pack.baseUrl
        ? [trimSlash(pack.baseUrl)]
        : origins.map((origin) => `${origin}/ota`);
      distribution = createDistribution(pack.hash, bases, context);
      packs.set(key, distribution);
    }
    return distribution;
  }
  const experiment = options.experiment
    ? createExperiment(
        options.experiment,
        origins,
        `hlota:v1:${hash}:experiment`,
        context,
        async (pack) => {
          const distribution = packDistribution(pack);
          if (distribution !== main) {
            await distribution.forget();
          }
        },
      )
    : undefined;

  /** Tells listeners when the release or the distribution in use is another one. */
  function announce(
    before: { hash: string; timestamp: number } | undefined,
    distribution: Distribution,
    manifest: OtaManifest,
  ): boolean {
    const previous = inUse ?? before;
    inUse = { hash: distribution.hash, timestamp: manifest.timestamp };
    if (!previous || (previous.hash === inUse.hash && previous.timestamp === inUse.timestamp)) {
      return false;
    }
    const event = {
      ...inUse,
      previousHash: previous.hash,
      previousTimestamp: previous.timestamp,
      manifest,
    };
    for (const listener of listeners) {
      try {
        listener(event);
      } catch {
        // A broken listener must not stop the others.
      }
    }
    return true;
  }

  interface Loaded {
    distribution: Distribution;
    manifest: OtaManifest;
    changed: boolean;
  }

  async function loadManifest(distribution: Distribution, force: boolean): Promise<Loaded> {
    const saved = await distribution.saved();
    const before = saved && { hash: distribution.hash, timestamp: saved.timestamp };
    const start = inUse ?? before;
    const manifest = await distribution.getManifest(force);
    const announced = announce(before, distribution, manifest);
    // Another call may have announced this release while this one waited for it.
    const changed =
      announced ||
      (start !== undefined &&
        (start.hash !== distribution.hash || start.timestamp !== manifest.timestamp));
    return { distribution, manifest, changed };
  }

  /** The distribution of the visitor's version when it can be read, else the default one. */
  async function load(force: boolean): Promise<Loaded> {
    const pack = (await experiment?.get(force))?.pack;
    const chosen = pack ? packDistribution(pack) : main;
    if (chosen !== main) {
      try {
        return await loadManifest(chosen, force);
      } catch (error) {
        report(toOtaError(error, chosen.hash));
      }
    }
    try {
      return await loadManifest(main, force);
    } catch (error) {
      if (toOtaError(error, "manifest").code === "not_found") {
        inUse = undefined;
      }
      throw error;
    }
  }

  /** Reads from the distribution in use, then from the default one. */
  async function read<T>(
    use: (distribution: Distribution, manifest: OtaManifest) => Promise<T>,
  ): Promise<T> {
    const { distribution, manifest } = await load(false);
    try {
      return await use(distribution, manifest);
    } catch (error) {
      if (distribution === main) {
        throw error;
      }
      report(toOtaError(error, distribution.hash));
      return use(main, await main.getManifest(false));
    }
  }

  async function getManifest({ force = false }: { force?: boolean } = {}): Promise<OtaManifest> {
    return (await load(force)).manifest;
  }

  async function readContent(
    distribution: Distribution,
    manifest: OtaManifest,
    locale: string,
  ): Promise<OtaContentFile[]> {
    const resolved = resolveLocale(manifest, locale);
    if (!resolved) {
      throw new OtaError("unknown_locale", `Locale ${locale} is not in this distribution`);
    }
    return Promise.all(
      (manifest.content[resolved] ?? []).map(async (path) => ({
        path,
        namespace: namespaceFromPath(path),
        body: await distribution.loadFile(path, manifest.timestamp),
      })),
    );
  }

  function getContent(locale: string): Promise<OtaContentFile[]> {
    return read((distribution, manifest) => readContent(distribution, manifest, locale));
  }

  function fallbackFor(locale: string): OtaMessages | undefined {
    if (fallbackMessages[locale]) {
      return fallbackMessages[locale];
    }
    const language = locale.split(/[-_]/)[0];
    const key = Object.keys(fallbackMessages).find(
      (candidate) => candidate.split(/[-_]/)[0] === language,
    );
    return key ? fallbackMessages[key] : undefined;
  }

  async function getMessages(
    locale: string,
    { namespace }: GetMessagesOptions = {},
  ): Promise<OtaMessages> {
    const fallback = fallbackFor(locale);
    let files: OtaContentFile[];
    try {
      files = await read(async (distribution, manifest) => {
        if (manifest.format !== "json") {
          throw new OtaError(
            "unsupported_format",
            `getMessages reads the json format; this distribution is ${manifest.format}. Use getContent.`,
          );
        }
        return readContent(distribution, manifest, locale);
      });
    } catch (error) {
      const otaError = toOtaError(error, "content");
      if (fallback && otaError.code !== "unsupported_format") {
        report(otaError);
        return { ...fallback };
      }
      throw otaError;
    }

    const messages: OtaMessages = { ...fallback };
    for (const file of files) {
      if (namespace !== undefined && file.namespace !== namespace) {
        continue;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(file.body);
      } catch (error) {
        throw new OtaError("invalid_content", `OTA file ${file.path} is not valid JSON`, {
          cause: error,
        });
      }
      Object.assign(messages, parseJsonMessages(parsed, file.path));
    }
    return messages;
  }

  return {
    hash,
    getManifest,
    async getLocales() {
      // The languages the app offers do not depend on the visitor's version.
      return [...(await main.getManifest(false)).languages];
    },
    async resolveLocale(locale) {
      return resolveLocale(await getManifest(), locale);
    },
    getMessages,
    getContent,
    async getExperiment() {
      const answer = await experiment?.get(false);
      if (!answer) {
        return undefined;
      }
      const { pack: _pack, ...visible } = answer;
      return visible;
    },
    async setVisitor(targetingKey, attributes) {
      experiment?.setVisitor(targetingKey, attributes);
      return (await load(false)).changed;
    },
    async refresh() {
      return (await load(true)).changed;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    startPolling() {
      if (pollTimer) {
        return;
      }
      pollTimer = setInterval(() => {
        getManifest({ force: true }).catch((error: unknown) =>
          report(toOtaError(error, "manifest")),
        );
      }, pollIntervalMs);
      // Do not keep Node processes alive just to poll.
      (pollTimer as { unref?: () => void }).unref?.();
    },
    stopPolling() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = undefined;
      }
    },
  };
}
