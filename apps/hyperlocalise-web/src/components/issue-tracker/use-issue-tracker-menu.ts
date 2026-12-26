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
import { useMutation } from "@tanstack/react-query";
import { useIntl, type MessageDescriptor } from "react-intl";

import {
  isTrackerNotConnected,
  useIssueDestinations,
  type IssueTrackerFailure,
} from "@/components/issue-tracker/use-issue-destinations";

/** What is sent has its own words for these. */
export type IssueTrackerMenuCopy = Record<
  "chooseDestination" | "notConnected" | "sendError",
  MessageDescriptor
>;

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
  failure: IssueTrackerFailure;
  /** The reason, for an error the tracker explains. */
  sendErrorText?: (error: unknown) => string | null;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const { state, refetch, connect } = useIssueDestinations({
    organizationSlug,
    tracker,
    load,
    enabled: open && !paused,
    messages,
    failure,
    // Back to where the person was, now with places to choose from.
    onConnected: () => setOpen(true),
  });

  const send = useMutation({
    onMutate: failure.clear,
    mutationFn: onSend,
    onError: (error) => {
      failure.show(
        intl.formatMessage(copy.sendError),
        isTrackerNotConnected(tracker, error)
          ? intl.formatMessage(copy.notConnected)
          : (sendErrorText?.(error) ?? undefined),
      );
      // The list the menu has kept may be why: access ended, or the place is gone.
      void refetch();
    },
  });

  return { open, setOpen, state, send: send.mutate, sending: send.isPending, connect };
}
