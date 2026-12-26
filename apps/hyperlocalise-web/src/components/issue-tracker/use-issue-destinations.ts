"use client";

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
import { useMutation, useQuery } from "@tanstack/react-query";
import { useIntl, type MessageDescriptor } from "react-intl";

import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { openPipesSignInWindow, waitForSignInWindowToClose } from "@/lib/pipes/sign-in-window";

export type IssueTrackerFailure = Pick<FailureNoticeState, "show" | "clear">;

export type IssueDestinationsState<D> =
  | { kind: "ready"; destinations: D[] }
  | { kind: "not_connected" }
  | { kind: "error" };

export function errorCode(error: unknown) {
  return error instanceof GoSvcClientError ? error.code : null;
}

/** Signing in again helps with these. The last one: access was removed in the tracker. */
export function isTrackerNotConnected(tracker: "linear" | "jira", error: unknown) {
  const code = errorCode(error);
  return (
    code === `${tracker}_not_connected` ||
    code === `${tracker}_pipes_needs_reauthorization` ||
    code === `${tracker}_credentials_invalid`
  );
}

/**
 * Lists where the person can create issues in a tracker, and connects their account when there is
 * none or its access ended.
 */
export function useIssueDestinations<D>({
  organizationSlug,
  tracker,
  load,
  enabled,
  messages,
  failure,
  onConnected,
}: {
  organizationSlug: string;
  /** Also the tracker's name in WorkOS Pipes and at the start of go-svc's error codes. */
  tracker: "linear" | "jira";
  /** Every caller shares one kept list per tracker, so it must load the same options. */
  load: () => Promise<D[]>;
  enabled: boolean;
  messages: Record<"connectBlocked" | "connectError", MessageDescriptor>;
  /** The `useFailureNotice` of the place this is in, which shows its `notice`. */
  failure: IssueTrackerFailure;
  /** The person signed in and there are places to choose from. */
  onConnected?: () => void;
}) {
  const intl = useIntl();
  const { client: goSvcClient, loading } = useGoSvcClient();

  const query = useQuery({
    queryKey: ["issue-tracker-destinations", tracker, organizationSlug],
    enabled: enabled && !loading,
    // Anything but a list is asked for again: the person may have connected since.
    staleTime: (query) => (query.state.data?.kind === "ready" ? 5 * 60_000 : 0),
    queryFn: async (): Promise<IssueDestinationsState<D>> => {
      try {
        return { kind: "ready", destinations: await load() };
      } catch (error) {
        return isTrackerNotConnected(tracker, error)
          ? { kind: "not_connected" }
          : { kind: "error" };
      }
    },
  });

  const connectMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (signInWindow: Window) => {
      try {
        const { url } = await goSvcClient.pipes.authorizeUrl(organizationSlug, tracker);
        signInWindow.location.href = url;
      } catch (error) {
        signInWindow.close();
        throw error;
      }
      await waitForSignInWindowToClose(signInWindow);
    },
    onSuccess: async () => {
      const { data } = await query.refetch();
      if (data?.kind === "ready") onConnected?.();
    },
    onError: () => {
      failure.show(intl.formatMessage(messages.connectError));
    },
  });

  function connect() {
    const signInWindow = openPipesSignInWindow(tracker);
    if (signInWindow) {
      connectMutation.mutate(signInWindow);
    } else {
      failure.show(
        intl.formatMessage(messages.connectError),
        intl.formatMessage(messages.connectBlocked),
      );
    }
  }

  const state: IssueDestinationsState<D> | { kind: "loading" } = query.isError
    ? { kind: "error" }
    : (query.data ?? { kind: "loading" });

  return { state, refetch: query.refetch, connect };
}
