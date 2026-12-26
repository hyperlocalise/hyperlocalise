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
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { env } from "@/lib/env";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

import { gitlabJson } from "./client";
import type { GitLabAccess, GitLabApiError } from "./types";

/** GitLab's event name for a push to a branch; tags have their own. */
export const GITLAB_PUSH_EVENT = "Push Hook";

const WEBHOOK_NAME = "Hyperlocalise content sync";
const BRANCH_REF_PREFIX = "refs/heads/";

type WebhookAddress = {
  projectId: string;
  /** Tells a project's webhooks apart: a delivery doesn't name the webhook as the API does. */
  key: string;
};

/**
 * The secret GitLab sends with a webhook's deliveries. Derived from the server key, the project
 * and the webhook's own key, so nothing is stored and what one GitLab server is told never
 * verifies a delivery for another webhook.
 */
export function gitlabWebhookSecret({ projectId, key }: WebhookAddress): string {
  return createHmac("sha256", env.PROVIDER_CREDENTIALS_MASTER_KEY)
    .update(`gitlab-content-sync-webhook:${projectId}:${key}`)
    .digest("hex");
}

/** Where GitLab delivers a webhook's push events. */
export function gitlabWebhookUrl(origin: string, { projectId, key }: WebhookAddress): string {
  return `${origin}/api/webhooks/gitlab/content-sync/${encodeURIComponent(projectId)}/${encodeURIComponent(key)}`;
}

/**
 * Checks `X-Gitlab-Token`, which carries the secret as it is, in constant time. Every GitLab
 * version sends it; signed deliveries came only with GitLab 19.
 */
export function verifyGitLabWebhookToken(token: string | undefined, secret: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return Boolean(token) && timingSafeEqual(digest(token!), digest(secret));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export type GitLabPush = {
  repositoryId: string;
  branch: string;
  defaultBranch: string | null;
};

/** The push a payload describes, or null when it isn't one to a branch that still exists. */
export function parseGitLabPush(payload: unknown): GitLabPush | null {
  const push = asRecord(payload);
  const project = asRecord(push?.project);
  if (
    typeof push?.project_id !== "number" ||
    typeof push.ref !== "string" ||
    !push.ref.startsWith(BRANCH_REF_PREFIX) ||
    // A deleted branch ends at a commit of zeros.
    typeof push.after !== "string" ||
    /^0+$/.test(push.after)
  ) {
    return null;
  }
  return {
    repositoryId: String(push.project_id),
    branch: push.ref.slice(BRANCH_REF_PREFIX.length),
    defaultBranch: typeof project?.default_branch === "string" ? project.default_branch : null,
  };
}

/**
 * Adds a push webhook to the repository; answers its id. Needs the api scope and the Maintainer
 * role on the repository.
 */
export async function registerGitLabPushWebhook(
  input: GitLabAccess & { repositoryId: string; url: string; secret: string },
): Promise<Result<number, GitLabApiError>> {
  const result = await gitlabJson({
    accessToken: input.accessToken,
    baseUrl: input.baseUrl,
    method: "POST",
    path: `/api/v4/projects/${encodeURIComponent(input.repositoryId)}/hooks`,
    body: {
      // Servers before GitLab 17.1 have no name for a webhook and ignore it.
      name: WEBHOOK_NAME,
      url: input.url,
      token: input.secret,
      push_events: true,
      tag_push_events: false,
      enable_ssl_verification: true,
    },
  });
  if (isErr(result)) {
    return result;
  }
  const id = asRecord(result.value)?.id;
  return typeof id === "number"
    ? ok(id)
    : err({ code: "gitlab_request_failed", message: "GitLab request failed.", status: 200 });
}

/** Removes a webhook; one already gone counts as removed. */
export async function deleteGitLabWebhook(
  input: GitLabAccess & { repositoryId: string; webhookId: number },
): Promise<Result<void, GitLabApiError>> {
  const result = await gitlabJson({
    accessToken: input.accessToken,
    baseUrl: input.baseUrl,
    method: "DELETE",
    path: `/api/v4/projects/${encodeURIComponent(input.repositoryId)}/hooks/${input.webhookId}`,
  });
  return isErr(result) && result.error.code !== "gitlab_not_found" ? result : ok(undefined);
}
