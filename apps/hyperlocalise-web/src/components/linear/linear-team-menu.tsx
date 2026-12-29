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

import type { ReactElement } from "react";
import { useIntl } from "react-intl";

import { type IssueTrackerFailure } from "@/components/issue-tracker/use-issue-destinations";
import {
  useIssueTrackerMenu,
  type IssueTrackerMenuCopy,
} from "@/components/issue-tracker/use-issue-tracker-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LoadingValue } from "@/components/ui/loading-shapes";
import { Text } from "@/components/ui/typography";
import type { LinearTeamOption } from "@/lib/go-svc/go-svc-dev-tools-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { LINEAR_PIPES_SLUG } from "@/lib/linear/constants";

import { linearTeamMenuMessages as messages } from "./linear-team-menu.messages";

/**
 * Lists the person's Linear teams, or offers to connect Linear, and sends something to the team
 * they pick. `onSend` tells the person when it worked; `failure` shows when it did not.
 */
export function LinearTeamMenu({
  organizationSlug,
  copy,
  notice,
  trigger,
  failure,
  onSend,
}: {
  organizationSlug: string;
  copy: IssueTrackerMenuCopy;
  /** Shown instead of the teams when nothing can be sent. */
  notice?: string;
  trigger: (state: { sending: boolean }) => ReactElement;
  /** The `useFailureNotice` of the place the menu is in, which shows its `notice`. */
  failure: IssueTrackerFailure;
  onSend: (team: LinearTeamOption) => Promise<void>;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const { open, setOpen, state, send, sending, connect } = useIssueTrackerMenu({
    organizationSlug,
    tracker: LINEAR_PIPES_SLUG,
    load: async () => (await client.devTools.listLinearTeams(organizationSlug)).teams,
    paused: Boolean(notice),
    messages,
    copy,
    onSend,
    failure,
  });

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger render={trigger({ sending })} />
      <DropdownMenuContent align="end" minWidth="xs">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{intl.formatMessage(copy.chooseDestination)}</DropdownMenuLabel>
          {notice ? (
            <DropdownMenuItem disabled>{notice}</DropdownMenuItem>
          ) : state.kind === "loading" ? (
            <DropdownMenuItem disabled>
              <LoadingValue label={intl.formatMessage(messages.loadingTeams)} />
            </DropdownMenuItem>
          ) : state.kind === "error" ? (
            <DropdownMenuItem disabled>{intl.formatMessage(messages.loadError)}</DropdownMenuItem>
          ) : state.kind === "not_connected" ? (
            <>
              <DropdownMenuItem disabled>{intl.formatMessage(copy.notConnected)}</DropdownMenuItem>
              <DropdownMenuItem onClick={connect}>
                {intl.formatMessage(messages.connect)}
              </DropdownMenuItem>
            </>
          ) : state.destinations.length === 0 ? (
            <DropdownMenuItem disabled>{intl.formatMessage(messages.noTeams)}</DropdownMenuItem>
          ) : (
            state.destinations.map((team) => (
              <DropdownMenuItem key={team.id} onClick={() => send(team)}>
                <Text tagName="span" font="mono" size="xsmall" tone="subtle">
                  {team.key}
                </Text>
                {team.name}
              </DropdownMenuItem>
            ))
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
