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
import type { VisualWorkflowNodeExecutionResult } from "./execution-result";

export type PullRequestProvider = "github" | "gitlab" | "bitbucket";

export type PullRequestRecord = {
  provider: PullRequestProvider;
  pullRequestId: string;
  number: number;
  url: string;
  state: string;
  draft: boolean;
  headRef: string;
  headRevision: string;
  baseRef: string;
  baseRevision: string;
  repositoryId: string;
  createdAt: string;
  updatedAt: string;
};

export type PullRequestProviderError = {
  kind: "permission" | "invalid" | "rejected" | "unavailable" | "unknown_outcome";
  code: string;
};

export type PullRequestProviderResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: PullRequestProviderError };

export type CreatePullRequestProviderAdapter = {
  findExisting(input: {
    organizationId: string;
    connectionId: string;
    repositoryId: string;
    repositoryFullName: string;
    headRef: string;
    baseRef: string;
    signal?: AbortSignal;
  }): Promise<PullRequestProviderResult<PullRequestRecord | null>>;
  create(input: {
    organizationId: string;
    connectionId: string;
    repositoryId: string;
    repositoryFullName: string;
    headRef: string;
    baseRef: string;
    changeReference: string;
    title: string;
    description: string;
    draft: boolean;
    idempotencyKey?: string;
    signal?: AbortSignal;
  }): Promise<PullRequestProviderResult<PullRequestRecord>>;
  /**
   * Requests reviewers and adds labels on an open pull request. Both are safe to repeat, so a
   * retry after a partial failure finishes what the first attempt left out.
   */
  applyReviewersAndLabels(input: {
    organizationId: string;
    connectionId: string;
    repositoryFullName: string;
    number: number;
    reviewers: string[];
    labels: string[];
    signal?: AbortSignal;
  }): Promise<PullRequestProviderResult<void>>;
};

function providerFailure(error: PullRequestProviderError): VisualWorkflowNodeExecutionResult {
  const code =
    error.kind === "permission"
      ? "pull_request_permission_denied"
      : error.kind === "invalid"
        ? "pull_request_invalid"
        : error.kind === "rejected"
          ? "pull_request_rejected"
          : error.kind === "unknown_outcome"
            ? "pull_request_needs_attention"
            : "pull_request_provider_unavailable";
  return {
    ok: false,
    error: {
      code,
      providerCode: error.code,
      terminal: error.kind === "unknown_outcome",
      message:
        error.kind === "unknown_outcome"
          ? "The provider may have created the pull request. Check the repository before retrying."
          : "The pull request provider could not complete this request.",
    },
  };
}

function reviewersAndLabelsFailure(
  error: PullRequestProviderError,
): VisualWorkflowNodeExecutionResult {
  const failure = providerFailure(error);
  if (failure.ok || error.kind === "rejected") return failure;
  return {
    ok: false,
    error: {
      ...failure.error,
      // The pull request exists; only its reviewers or labels are missing, and a retry adds them.
      terminal: false,
      message: "The pull request was created, but its reviewers or labels could not be added.",
    },
  };
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function success(record: PullRequestRecord, existing: boolean): VisualWorkflowNodeExecutionResult {
  return { ok: true, output: { ...record, existing } };
}

export async function runCreatePullRequestAction(input: {
  adapter?: CreatePullRequestProviderAdapter;
  provider: PullRequestProvider;
  organizationId: string;
  connectionId: string;
  repositoryId: string;
  repositoryFullName: string;
  headRef: string;
  baseRef: string;
  changeReference: string;
  title: string;
  description: string;
  draft: boolean;
  reviewers: unknown;
  labels: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
}): Promise<VisualWorkflowNodeExecutionResult> {
  if (input.signal?.aborted) {
    return {
      ok: false,
      error: { code: "execution_cancelled", message: "The workflow was cancelled." },
    };
  }
  const adapter: CreatePullRequestProviderAdapter =
    input.adapter ??
    (await import("./create-pull-request-provider-adapter").then(({ createPullRequestAdapter }) =>
      createPullRequestAdapter(input.provider),
    ));
  const common = {
    organizationId: input.organizationId,
    connectionId: input.connectionId,
    repositoryId: input.repositoryId,
    repositoryFullName: input.repositoryFullName,
    headRef: input.headRef,
    baseRef: input.baseRef,
    signal: input.signal,
  };
  const reviewers = stringList(input.reviewers);
  const labels = stringList(input.labels);
  const finish = async (
    record: PullRequestRecord,
    existing: boolean,
  ): Promise<VisualWorkflowNodeExecutionResult> => {
    // A closed or merged pull request found on replay is reported as it is, without new requests.
    if ((reviewers.length === 0 && labels.length === 0) || record.state !== "open") {
      return success(record, existing);
    }
    const applied = await adapter.applyReviewersAndLabels({
      organizationId: input.organizationId,
      connectionId: input.connectionId,
      repositoryFullName: input.repositoryFullName,
      number: record.number,
      reviewers,
      labels,
      signal: input.signal,
    });
    return applied.ok ? success(record, existing) : reviewersAndLabelsFailure(applied.error);
  };
  const existing = await adapter.findExisting(common);
  if (!existing.ok) return providerFailure(existing.error);
  if (existing.value) return finish(existing.value, true);
  if (input.signal?.aborted) {
    return {
      ok: false,
      error: { code: "execution_cancelled", message: "The workflow was cancelled." },
    };
  }
  const created = await adapter.create({
    ...common,
    changeReference: input.changeReference,
    title: input.title,
    description: input.description,
    draft: input.draft,
    idempotencyKey: input.idempotencyKey,
  });
  return created.ok ? finish(created.value, false) : providerFailure(created.error);
}
