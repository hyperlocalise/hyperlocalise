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
"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { distributionsMessages } from "@/packages/releases/browsing-distributions/distributions.messages";
import {
  emptiedLocales,
  type PublishPhase,
  type ReleaseReceipt,
  type ReleaseReview,
} from "@/packages/releases/reviewing-releases/release-review";
import { releaseReviewDialogMessages as messages } from "@/packages/releases/reviewing-releases/release-review-dialog.messages";

import {
  DistributionRequestError,
  distributionsApi,
  requireOk,
  type DistributionsScope,
} from "./distributions-api";
import {
  parseReleaseCachePurge,
  PUBLISH_TIMEOUT_MS,
  publishFailureKind,
  settlePublishFromLiveRelease,
  STATUS_TIMEOUT_MS,
} from "./release-publishing";

type ReleaseResponseBody = {
  receipt: ReleaseReceipt;
  cachePurge?: unknown;
  alreadyPublished?: boolean;
};

export function releaseReviewQueryKey(scope: DistributionsScope, distributionId: string) {
  return ["ota-distribution-review", scope.organizationSlug, scope.projectId, distributionId];
}

export function useReleaseReviewQuery(
  scope: DistributionsScope,
  distributionId: string,
  loadFailed: string,
  /** The page of a distribution keeps the first answer while it is open: it costs a whole release. */
  options: { enabled?: boolean; refetchOnWindowFocus?: boolean } = {},
) {
  return useQuery({
    queryKey: releaseReviewQueryKey(scope, distributionId),
    // A review is a snapshot of changing content: always compare afresh when it opens.
    staleTime: 0,
    ...options,
    queryFn: async (): Promise<ReleaseReview> => {
      const response = await requireOk(
        await distributionsApi()[":distributionId"].review.$get({
          param: { ...scope, distributionId },
        }),
        loadFailed,
      );
      return ((await response.json()) as { review: ReleaseReview }).review;
    },
  });
}

/** Publishes a reviewed release, and finds out how it went when no answer comes back. */
export function useReleasePublishing({
  scope,
  distributionId,
  onStale,
  onPublished,
}: {
  scope: DistributionsScope;
  distributionId: string;
  /** Reloads the review: the reviewed content moved on. */
  onStale: () => Promise<unknown>;
  /** Called once a release is confirmed live, to refresh what the page shows. */
  onPublished: () => Promise<void>;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<PublishPhase>({ kind: "idle" });
  // A ref, not state: a second click in the same frame must see the first one.
  const inFlight = useRef(false);
  const param = { ...scope, distributionId };
  const actionFailed = intl.formatMessage(distributionsMessages.actionFailed);

  /** What apps get now; throws when it can't be read. */
  async function loadLiveRelease(): Promise<ReleaseReceipt | null> {
    const response = await requireOk(
      await distributionsApi()[":distributionId"]["live-release"].$get(
        { param },
        // The dialog stays locked while it waits: give up so the reviewer can close or check again.
        { init: { signal: AbortSignal.timeout(STATUS_TIMEOUT_MS) } },
      ),
      actionFailed,
    );
    return ((await response.json()) as { liveRelease: ReleaseReceipt | null }).liveRelease;
  }

  async function settle(next: PublishPhase) {
    setPhase(next);
    if (next.kind === "published") {
      await onPublished();
      await queryClient.invalidateQueries({
        queryKey: releaseReviewQueryKey(scope, distributionId),
      });
    }
  }

  /** After an answer that never came back: is the reviewed release live? */
  async function checkStatus(previewId: string) {
    setPhase({ kind: "checking", previewId });
    try {
      const live = await loadLiveRelease();
      await settle(
        settlePublishFromLiveRelease(previewId, live, intl.formatMessage(messages.notLive)),
      );
    } catch {
      setPhase({ kind: "unconfirmed", previewId });
    }
  }

  /** The published release, or null when the answer got lost on the way. */
  async function requestRelease(review: ReleaseReview, acknowledged: boolean) {
    try {
      const response = await requireOk(
        await distributionsApi()[":distributionId"].release.$post(
          {
            param,
            json: {
              previewId: review.previewId,
              acknowledgeEmptiedLocales:
                emptiedLocales(review).length > 0 ? acknowledged : undefined,
            },
          },
          { init: { signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS) } },
        ),
        actionFailed,
      );
      return (await response.json()) as ReleaseResponseBody;
    } catch (error) {
      if (error instanceof DistributionRequestError) {
        throw error;
      }
      return null;
    }
  }

  async function publish(review: ReleaseReview, acknowledged: boolean) {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    const { previewId } = review;
    setPhase({ kind: "publishing", previewId });
    try {
      const body = await requestRelease(review, acknowledged);
      if (!body) {
        // Timed out, dropped or cut off: the release may have landed.
        await checkStatus(previewId);
        return;
      }
      await settle({
        kind: "published",
        receipt: body.receipt,
        cachePurge: parseReleaseCachePurge(body.cachePurge),
        alreadyPublished: body.alreadyPublished === true,
      });
    } catch (error) {
      if (!(error instanceof DistributionRequestError)) {
        throw error;
      }
      switch (publishFailureKind(error.status, error.code)) {
        case "stale":
          setPhase({ kind: "stale" });
          await onStale();
          return;
        case "unknown":
          await checkStatus(previewId);
          return;
        case "failed": {
          const liveRelease = await loadLiveRelease().catch(() => undefined);
          setPhase({ kind: "failed", message: error.message, liveRelease });
          return;
        }
      }
    } finally {
      inFlight.current = false;
    }
  }

  return { phase, publish, checkStatus };
}
