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
import { setTimeout as sleep } from "node:timers/promises";

import {
  APIError,
  LoopsClient as SdkLoopsClient,
  RateLimitExceededError,
  type CampaignResponse,
  type Component,
  type CreateCampaignResponse,
  type EmailMessageResponse,
  type SimplifiedWorkflow,
  type Theme,
  type TransactionalDraftResponse,
  type TransactionalEmailResource,
  type WorkflowSummary,
} from "loops";

import { LOOPS_LIST_PER_PAGE } from "./constants";

export class LoopsApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(input: { message: string; status: number; code?: string }) {
    super(input.message);
    this.name = "LoopsApiError";
    this.status = input.status;
    this.code = input.code ?? "loops_api_error";
  }
}

/** Thrown when an email message uses legacy MJML and cannot be read as LMX. */
export function isLoopsLegacyContentError(error: unknown): boolean {
  return error instanceof LoopsApiError && error.code === "loops_legacy_content";
}

/**
 * A Loops list item that can be matched to a locale copy by name.
 */
export type LoopsCopyCandidate = {
  id: string;
  name?: string | null;
  updatedAt?: string | null;
};

/**
 * Find locale copies with an exact name match. Loops allows duplicate names,
 * so when several copies share a name the newest (by `updatedAt`) wins and the
 * caller is told how many extras exist via `duplicateCount`.
 */
export function selectLoopsCopyByName<T extends LoopsCopyCandidate>(
  items: readonly T[],
  name: string,
): { match: T | null; duplicateCount: number } {
  const matches = items.filter((item) => item.id && item.name === name);
  if (matches.length === 0) {
    return { match: null, duplicateCount: 0 };
  }
  const sorted = [...matches].sort((a, b) =>
    String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")),
  );
  return { match: sorted[0] ?? null, duplicateCount: matches.length - 1 };
}

/**
 * The requested Loops object no longer exists — e.g. a locale copy deleted in
 * the Loops dashboard after a push recorded its id. Callers drop the stale id
 * and recreate the copy instead of failing.
 */
export function isLoopsNotFoundError(error: unknown): boolean {
  return error instanceof LoopsApiError && error.status === 404;
}

/**
 * Loops rejects `languageCode` when translations are not enabled for the team
 * (`400 - Translations are not enabled for this team.`). The translated content
 * still lands; only the language label is lost, so callers retry without it.
 */
export function isLoopsLanguageLabelUnsupportedError(error: unknown): boolean {
  if (!(error instanceof LoopsApiError)) {
    return false;
  }
  const message = error.message.toLowerCase();
  return message.includes("languagecode") || message.includes("translations are not enabled");
}

/**
 * A `SendEmailAction` node inside a workflow graph. The SDK has no dedicated
 * type for this derived read, so it stays local.
 */
export type LoopsWorkflowEmailNode = {
  nodeId: string;
  emailMessageId: string;
};

/** What an email has besides its texts. */
export type LoopsEmailSettings = Partial<
  Pick<
    EmailMessageResponse,
    | "fromName"
    | "fromEmail"
    | "replyToEmail"
    | "ccEmail"
    | "bccEmail"
    | "emailFormat"
    | "footerId"
    | "contactPropertiesFallbacks"
    | "eventPropertiesFallbacks"
    | "dataVariablesFallbacks"
  >
>;

export type LoopsClient = {
  listTransactionalEmails: () => Promise<TransactionalEmailResource[]>;
  getEmailMessage: (emailMessageId: string) => Promise<EmailMessageResponse>;
  listCampaigns: () => Promise<CampaignResponse[]>;
  listWorkflows: () => Promise<WorkflowSummary[]>;
  listWorkflowEmailNodes: (workflowId: string) => Promise<LoopsWorkflowEmailNode[]>;
  createTransactionalEmail: (name: string) => Promise<TransactionalDraftResponse>;
  updateEmailMessage: (input: {
    emailMessageId: string;
    expectedRevisionId: string;
    subject?: string;
    previewText?: string;
    languageCode?: string;
    lmx: string;
    settings?: LoopsEmailSettings;
  }) => Promise<EmailMessageResponse>;
  createCampaign: (name: string) => Promise<CreateCampaignResponse>;
  createWorkflow: (name: string) => Promise<SimplifiedWorkflow>;
  ensureTransactionalDraft: (transactionalId: string) => Promise<TransactionalDraftResponse>;
  getCampaign: (campaignId: string) => Promise<CampaignResponse>;
  listThemes: () => Promise<Theme[]>;
  getTheme: (themeId: string) => Promise<Theme>;
  listComponents: () => Promise<Component[]>;
};

type LoopsFetch = typeof fetch;

type PaginatedResponse<T> = {
  pagination: { nextCursor: string | null };
  data: T[];
};

/**
 * The official Loops SDK reads the global `fetch`, so tests inject a stub by
 * swapping it for the duration of one SDK call. Production always uses the
 * real global fetch.
 */
async function withFetchImpl<T>(
  fetchImpl: LoopsFetch | undefined,
  run: () => Promise<T>,
): Promise<T> {
  if (!fetchImpl || fetchImpl === globalThis.fetch) {
    return run();
  }
  const previous = globalThis.fetch;
  globalThis.fetch = fetchImpl as typeof globalThis.fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = previous;
  }
}

function toLoopsApiError(error: unknown): unknown {
  if (error instanceof LoopsApiError) {
    return error;
  }
  if (error instanceof RateLimitExceededError) {
    return new LoopsApiError({
      message: error.message,
      status: 429,
      code: "loops_rate_limited",
    });
  }
  if (error instanceof APIError) {
    if (error.statusCode === 401) {
      return new LoopsApiError({
        message:
          "Loops did not accept the API key. Reconnect Loops in Integrations, then try again.",
        status: 401,
        code: "loops_credentials_rejected",
      });
    }
    return new LoopsApiError({
      message: error.message || `Loops request failed with status ${error.statusCode}.`,
      status: error.statusCode,
    });
  }
  return error;
}

function readWorkflowEmailNodes(workflow: SimplifiedWorkflow): LoopsWorkflowEmailNode[] {
  return Object.entries(workflow.nodes ?? {}).flatMap(([nodeId, node]) => {
    const fields = node as unknown as Record<string, unknown>;
    const config = fields.config as Record<string, unknown> | undefined;
    const emailMessageId = fields.emailMessageId ?? config?.emailMessageId;
    if (typeof emailMessageId !== "string" || emailMessageId.length === 0 || !nodeId) {
      return [];
    }
    return [{ nodeId, emailMessageId }];
  });
}

async function listPaginated<T>(
  run: (args: { perPage: number; cursor?: string }) => Promise<PaginatedResponse<T>>,
): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 100; page += 1) {
    const response = await run({ perPage: LOOPS_LIST_PER_PAGE, ...(cursor ? { cursor } : {}) });
    out.push(...response.data);
    const next = response.pagination?.nextCursor;
    if (typeof next !== "string" || next.length === 0) {
      break;
    }
    cursor = next;
  }
  return out;
}

/** How often a call is tried when Loops is busy or has an error of its own. */
const LOOPS_ATTEMPTS = 3;
const LOOPS_RETRY_DELAY_MS = 1_000;

function requireId(item: { id: string }, resource: string): void {
  if (!item.id) {
    throw new LoopsApiError({
      message: `Loops returned a ${resource} without an id.`,
      status: 200,
    });
  }
}

export function createLoopsClient(input: {
  apiKey: string;
  fetchImpl?: LoopsFetch;
  retryDelayMs?: number;
}): LoopsClient {
  const sdk = new SdkLoopsClient(input.apiKey.trim());
  const { fetchImpl, retryDelayMs = LOOPS_RETRY_DELAY_MS } = input;
  const attempt = async <T>(
    run: (sdk: SdkLoopsClient) => Promise<T>,
    canRetry: (status: number) => boolean,
  ): Promise<T> => {
    for (let count = 1; ; count += 1) {
      try {
        return await withFetchImpl(fetchImpl, () => run(sdk));
      } catch (caught) {
        const error = toLoopsApiError(caught);
        const retry = error instanceof LoopsApiError && canRetry(error.status);
        if (!retry || count === LOOPS_ATTEMPTS) {
          throw error;
        }
        await sleep(retryDelayMs * count);
      }
    }
  };
  const call = <T>(run: (sdk: SdkLoopsClient) => Promise<T>) =>
    attempt(run, (status) => status === 429 || status >= 500);
  // After an error of its own, Loops may have made the email.
  const create = <T>(run: (sdk: SdkLoopsClient) => Promise<T>) =>
    attempt(run, (status) => status === 429);
  return {
    async listTransactionalEmails() {
      const items = await listPaginated((args) => call((sdk) => sdk.listTransactionalEmails(args)));
      for (const item of items) {
        requireId(item, "transactional email");
      }
      return items;
    },
    async getEmailMessage(emailMessageId: string) {
      const message = await call((sdk) => sdk.getEmailMessage(emailMessageId)).catch(
        (error: unknown) => {
          if (error instanceof LoopsApiError && error.status === 409) {
            throw new LoopsApiError({
              message: "Loops content is stored in a legacy format and cannot be read as LMX.",
              status: 409,
              code: "loops_legacy_content",
            });
          }
          throw error;
        },
      );
      requireId(message, "email message");
      return message;
    },
    async listCampaigns() {
      const items = await listPaginated((args) => call((sdk) => sdk.listCampaigns(args)));
      for (const item of items) {
        requireId(item, "campaign");
      }
      return items;
    },
    async listWorkflows() {
      const items = await listPaginated((args) => call((sdk) => sdk.listWorkflows(args)));
      for (const item of items) {
        requireId(item, "workflow");
      }
      return items;
    },
    async listWorkflowEmailNodes(workflowId: string) {
      const workflow = await call((sdk) => sdk.getWorkflow(workflowId));
      return readWorkflowEmailNodes(workflow);
    },
    async createTransactionalEmail(name: string) {
      const created = await create((sdk) => sdk.createTransactionalEmail({ name }));
      requireId(created, "transactional email");
      return created;
    },
    async updateEmailMessage(update) {
      return call((sdk) =>
        sdk.updateEmailMessage(update.emailMessageId, {
          ...update.settings,
          expectedRevisionId: update.expectedRevisionId,
          ...(update.subject !== undefined ? { subject: update.subject } : {}),
          ...(update.previewText !== undefined ? { previewText: update.previewText } : {}),
          ...(update.languageCode !== undefined ? { languageCode: update.languageCode } : {}),
          lmx: update.lmx,
        }),
      );
    },
    async createCampaign(name: string) {
      const created = await create((sdk) => sdk.createCampaign({ name }));
      requireId(created, "campaign");
      return created;
    },
    async createWorkflow(name: string) {
      const created = await create((sdk) => sdk.createWorkflow({ name }));
      requireId(created, "workflow");
      return created;
    },
    async ensureTransactionalDraft(transactionalId: string) {
      return call((sdk) => sdk.ensureTransactionalEmailDraft(transactionalId));
    },
    async getCampaign(campaignId: string) {
      const campaign = await call((sdk) => sdk.getCampaign(campaignId));
      return { ...campaign, id: campaign.id || campaignId };
    },
    async listThemes() {
      const items = await listPaginated((args) => call((sdk) => sdk.listThemes(args)));
      for (const item of items) {
        requireId(item, "theme");
      }
      return items;
    },
    async getTheme(themeId: string) {
      const theme = await call((sdk) => sdk.getTheme(themeId));
      requireId(theme, "theme");
      return theme;
    },
    async listComponents() {
      const items = await listPaginated((args) => call((sdk) => sdk.listComponents(args)));
      for (const item of items) {
        requireId(item, "component");
      }
      return items;
    },
  };
}
