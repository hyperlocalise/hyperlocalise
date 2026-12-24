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

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useIntl, type MessageDescriptor } from "react-intl";

import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { openPipesSignInWindow, waitForSignInWindowToClose } from "@/lib/pipes/sign-in-window";

export type IssueTrackerMenuFailure = Pick<FailureNoticeState, "show" | "clear">;

/** What is sent has its own words for these. */
export type IssueTrackerMenuCopy = Record<
  "chooseDestination" | "notConnected" | "sendError",
  MessageDescriptor
>;

type Destinations<D> =
  | { kind: "ready"; destinations: D[] }
  | { kind: "not_connected" }
  | { kind: "error" };

export function errorCode(error: unknown) {
  return error instanceof GoSvcClientError ? error.code : null;
}

/**
 * Lists where the person can create issues in a tracker, sends something to the place they pick,
 * and connects their account when there is none or its access ended. `onSend` tells the person when
 * it worked; `failure` shows when it did not.
 */
export function useIssueTrackerMenu<D>({
  organizationSlug,
  tracker,
  load,
  paused = false,
  messages,
  copy,
  onSend,
  failure,
  sendErrorText,
}: {
  organizationSlug: string;
  /** Also the tracker's name in WorkOS Pipes and at the start of go-svc's error codes. */
  tracker: "linear" | "jira";
  load: () => Promise<D[]>;
  /** Nothing can be sent now, so nothing is loaded. */
  paused?: boolean;
  messages: Record<"connectBlocked" | "connectError", MessageDescriptor>;
  copy: IssueTrackerMenuCopy;
  onSend: (destination: D) => Promise<void>;
  /** The `useFailureNotice` of the place the menu is in, which shows its `notice`. */
  failure: IssueTrackerMenuFailure;
  /** The reason, for an error the tracker explains. */
  sendErrorText?: (error: unknown) => string | null;
}) {
  const intl = useIntl();
  const { client: goSvcClient, loading } = useGoSvcClient();
  const [open, setOpen] = useState(false);

  /** Signing in again helps with these. The last one: access was removed in the tracker. */
  function isNotConnected(error: unknown) {
    const code = errorCode(error);
    return (
      code === `${tracker}_not_connected` ||
      code === `${tracker}_pipes_needs_reauthorization` ||
      code === `${tracker}_credentials_invalid`
    );
  }

  const destinationsQuery = useQuery({
    queryKey: ["issue-tracker-destinations", tracker, organizationSlug],
    enabled: open && !loading && !paused,
    // Anything but a list is asked for again: the person may have connected since.
    staleTime: (query) => (query.state.data?.kind === "ready" ? 5 * 60_000 : 0),
    queryFn: async (): Promise<Destinations<D>> => {
      try {
        return { kind: "ready", destinations: await load() };
      } catch (error) {
        return isNotConnected(error) ? { kind: "not_connected" } : { kind: "error" };
      }
    },
  });

  const send = useMutation({
    onMutate: failure.clear,
    mutationFn: onSend,
    onError: (error) => {
      failure.show(
        intl.formatMessage(copy.sendError),
        isNotConnected(error)
          ? intl.formatMessage(copy.notConnected)
          : (sendErrorText?.(error) ?? undefined),
      );
      // The list the menu has kept may be why: access ended, or the place is gone.
      void destinationsQuery.refetch();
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
      const { data } = await destinationsQuery.refetch();
      // Back to where the person was, now with places to choose from.
      if (data?.kind === "ready") setOpen(true);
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

  const state: Destinations<D> | { kind: "loading" } = destinationsQuery.isError
    ? { kind: "error" }
    : (destinationsQuery.data ?? { kind: "loading" });

  return { open, setOpen, state, send: send.mutate, sending: send.isPending, connect };
}
