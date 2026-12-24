import type { DistributionContext } from "./distribution";
import { OtaError } from "./errors";
import { requestFirst, toOtaError } from "./request";
import { readJson, writeJson } from "./storage";

export const DEFAULT_EXPERIMENT_BASE_URL = "https://public-api.hyperlocalise.com";
export const DEFAULT_EXPERIMENT_FALLBACK_BASE_URLS: readonly string[] = [
  "https://api.hyperlocalise.com",
];

export type OtaAttributes = Readonly<Record<string, unknown>>;

export interface OtaExperimentOptions {
  /** A Hyperlab API key (`hlk_...`). It can only read flags, so it can ship in an app. */
  apiKey: string;
  /** The flag the experiment's versions turn on. */
  flagKey: string;
  /** A stable visitor or user ID. The same ID always gets the same version. */
  targetingKey: string;
  /** What the experiment's audience rules read, such as `country` or `plan`. */
  attributes?: OtaAttributes;
  /** Origin that evaluates flags. Defaults to the Hyperlocalise API. */
  baseUrl?: string;
}

/** What Hyperlab answered for the visitor. */
export interface OtaExperiment {
  flagKey: string;
  /** Not set when the visitor is not in the experiment. */
  variant?: string;
  value: unknown;
  reason?: string;
}

export interface ExperimentAnswer extends OtaExperiment {
  /** The version's distribution. Not set when the version uses the default one. */
  pack?: { hash: string; baseUrl?: string };
}

interface StoredAnswer {
  answer: ExperimentAnswer;
  targetingKey: string;
  context: string;
  answeredAt: number;
}

const HASH = /^[A-Za-z0-9_-]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function evaluationPath(flagKey: string): string {
  return `/ofrep/v1/evaluate/flags/${encodeURIComponent(flagKey)}`;
}

/** The request body, with sorted attributes so equal visitors give equal text. */
export function evaluationBody(targetingKey: string, attributes: OtaAttributes = {}): string {
  const context: Record<string, unknown> = {};
  for (const key of Object.keys(attributes).sort()) {
    context[key] = attributes[key];
  }
  context.targetingKey = targetingKey;
  return JSON.stringify({ context });
}

export function parseEvaluation(flagKey: string, value: unknown): ExperimentAnswer {
  if (!isRecord(value) || !("value" in value)) {
    throw new OtaError("invalid_content", "Hyperlab's answer has no flag value");
  }
  const ota = isRecord(value.metadata) ? value.metadata.ota : undefined;
  const hash = isRecord(ota) && typeof ota.hash === "string" ? ota.hash : "";
  const baseUrl = isRecord(ota) && typeof ota.baseUrl === "string" ? ota.baseUrl : undefined;
  return {
    flagKey,
    value: value.value,
    ...(typeof value.variant === "string" ? { variant: value.variant } : {}),
    ...(typeof value.reason === "string" ? { reason: value.reason } : {}),
    ...(HASH.test(hash) ? { pack: { hash, ...(baseUrl ? { baseUrl } : {}) } } : {}),
  };
}

/** Hyperlab said no, so asking again soon or keeping an old answer would be wrong. */
function isRefusal({ code, status = 0 }: OtaError): boolean {
  return code === "http_error" && status >= 400 && status < 500 && status !== 408 && status !== 429;
}

export function createExperiment(
  options: OtaExperimentOptions,
  origins: readonly string[],
  storageKey: string,
  context: DistributionContext,
  /** Called when the visitor stops using a version's distribution. */
  onPackLeft: (pack: NonNullable<ExperimentAnswer["pack"]>) => Promise<void>,
) {
  const { storage, pollIntervalMs, now, report } = context;
  const { apiKey, flagKey } = options;
  let targetingKey = options.targetingKey;
  let body = evaluationBody(targetingKey, options.attributes);
  let saved: StoredAnswer | undefined;
  let refused: { context: string; at: number } | undefined;
  let restoring: Promise<void> | undefined;
  let pending: { context: string; answer: Promise<ExperimentAnswer> } | undefined;

  function restore(): Promise<void> {
    restoring ??= readJson<StoredAnswer>(storage, storageKey).then((stored) => {
      if (!saved && isRecord(stored?.answer) && stored.answer.flagKey === flagKey) {
        saved = stored;
      }
    });
    return restoring;
  }

  async function replace(next: StoredAnswer | undefined): Promise<void> {
    const left = saved?.answer.pack;
    saved = next;
    if (next) {
      await writeJson(storage, storageKey, next);
    } else {
      await storage.removeItem(storageKey);
    }
    if (left && left.hash !== next?.answer.pack?.hash) {
      await onPackLeft(left);
    }
  }

  async function ask(asked: string): Promise<ExperimentAnswer> {
    const urls = origins.map((origin) => `${origin}${evaluationPath(flagKey)}`);
    const text = await requestFirst(
      urls,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": apiKey },
        body: asked,
      },
      context,
    );
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      throw new OtaError("invalid_content", "Hyperlab's answer is not valid JSON", {
        cause: error,
      });
    }
    return parseEvaluation(flagKey, parsed);
  }

  return {
    setVisitor(nextTargetingKey: string, attributes?: OtaAttributes) {
      targetingKey = nextTargetingKey;
      body = evaluationBody(targetingKey, attributes);
    },
    /** The visitor's answer, or nothing when Hyperlab gave none. Never rejects. */
    async get(force: boolean): Promise<ExperimentAnswer | undefined> {
      await restore();
      const asked = body;
      const askedFor = targetingKey;
      const isFresh = (at: number) => !force && now() - at < pollIntervalMs;
      if (saved?.context === asked && isFresh(saved.answeredAt)) {
        return saved.answer;
      }
      if (refused?.context === asked && isFresh(refused.at)) {
        return undefined;
      }
      if (pending?.context !== asked) {
        const request = { context: asked, answer: ask(asked) };
        pending = request;
        const settle = () => {
          if (pending === request) {
            pending = undefined;
          }
        };
        request.answer.then(settle, settle);
      }
      try {
        const answer = await pending.answer;
        // Someone else may have signed in while Hyperlab answered.
        if (body === asked && saved?.answer !== answer) {
          refused = undefined;
          await replace({ answer, targetingKey: askedFor, context: asked, answeredAt: now() });
        }
        return answer;
      } catch (error) {
        const otaError = toOtaError(error, "experiment");
        report(otaError);
        if (isRefusal(otaError)) {
          if (body === asked) {
            refused = { context: asked, at: now() };
            await replace(undefined);
          }
          return undefined;
        }
        return saved?.targetingKey === askedFor ? saved.answer : undefined;
      }
    },
  };
}
