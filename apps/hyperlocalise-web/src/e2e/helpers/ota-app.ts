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
import {
  createOtaClient,
  type OtaChangeEvent,
  type OtaError,
  type OtaMessages,
  type OtaStorage,
} from "../../../../ota-js/src/index";

/** The address in front of a distribution's hash, which is what an app sets as `baseUrl`. */
function baseUrlOf(manifestUrl: string, hash: string) {
  const suffix = `/${hash}/manifest.json`;
  if (!manifestUrl.endsWith(suffix)) {
    throw new Error(`${manifestUrl} does not end with ${suffix}`);
  }
  return manifestUrl.slice(0, -suffix.length);
}

/** What the SDK keeps on a device between two starts of the app. */
export function createDevice() {
  const items = new Map<string, string>();
  const storage: OtaStorage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
  return { items, storage };
}

/**
 * An app that reads a distribution with the JavaScript SDK, from this checkout. It reads the real
 * public address, and records its requests, the releases it hears about and the errors it recovers
 * from. Its clock and connection belong to the test: the SDK looks for a new release by itself
 * only every 15 minutes. Start a second app with the same `device` to open the app again.
 */
export function startOtaApp(
  release: { manifestUrl: string; hash: string },
  options: {
    device?: ReturnType<typeof createDevice>;
    bundled?: Record<string, OtaMessages>;
    isOnline?: boolean;
    /** How long after now the app's clock starts. */
    startsAfterMs?: number;
  } = {},
) {
  const requests: string[] = [];
  const changes: Pick<OtaChangeEvent, "timestamp" | "previousTimestamp">[] = [];
  const errors: OtaError["code"][] = [];
  let isOnline = options.isOnline ?? true;
  let clockOffset = options.startsAfterMs ?? 0;
  const baseUrl = baseUrlOf(release.manifestUrl, release.hash);

  const ota = createOtaClient({
    hash: release.hash,
    baseUrl,
    storage: (options.device ?? createDevice()).storage,
    fallbackMessages: options.bundled,
    onError: (error) => errors.push(error.code),
    now: () => Date.now() + clockOffset,
    fetch: async (input, init) => {
      if (!isOnline) {
        throw new TypeError("The app is offline");
      }
      requests.push(new URL(String(input)).pathname.split(`/${release.hash}`).at(-1)!);
      return fetch(input, init);
    },
  });
  ota.subscribe(({ timestamp, previousTimestamp }) => {
    changes.push({ timestamp, previousTimestamp });
  });

  return {
    ota,
    requests,
    changes,
    errors,
    /** Moves the app's clock on. */
    wait: (ms: number) => {
      clockOffset += ms;
    },
    goOnline: () => {
      isOnline = true;
    },
  };
}
