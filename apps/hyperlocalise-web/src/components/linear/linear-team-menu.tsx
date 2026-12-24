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

import { useState, type ReactElement } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Text } from "@/components/ui/typography";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { LinearTeamOption } from "@/lib/go-svc/go-svc-dev-tools-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { LINEAR_PIPES_SLUG } from "@/lib/linear/constants";
import { openPipesSignInWindow, waitForSignInWindowToClose } from "@/lib/pipes/sign-in-window";

import { linearTeamMenuMessages as messages } from "./linear-team-menu.messages";

type TeamsState =
  | { kind: "ready"; teams: LinearTeamOption[] }
  | { kind: "not_connected" }
  | { kind: "error" };

function errorCode(error: unknown) {
  return error instanceof GoSvcClientError ? error.code : null;
}

/** Signing in to Linear again helps with these. The last one: access was removed in Linear. */
const CONNECT_AGAIN_CODES = new Set([
  "linear_not_connected",
  "linear_pipes_needs_reauthorization",
  "linear_credentials_invalid",
]);

function isNotConnectedCode(code: string | null) {
  return code !== null && CONNECT_AGAIN_CODES.has(code);
}

/**
 * Lists the person's Linear teams, or offers to connect Linear, and sends something to the team
 * they pick. `onSend` tells the person when it worked; the menu tells them when it did not.
 */
export function LinearTeamMenu({
  organizationSlug,
  copy,
  notice,
  trigger,
  onSend,
}: {
  organizationSlug: string;
  /** What is sent has its own words for these. */
  copy: Record<"chooseTeam" | "notConnected" | "sendError", MessageDescriptor>;
  /** Shown instead of the teams when nothing can be sent. */
  notice?: string;
  trigger: (state: { sending: boolean }) => ReactElement;
  onSend: (team: LinearTeamOption) => Promise<void>;
}) {
  const intl = useIntl();
  const { client: goSvcClient, loading } = useGoSvcClient();
  const [open, setOpen] = useState(false);

  const teamsQuery = useQuery({
    queryKey: ["linear-teams", organizationSlug],
    enabled: open && !loading && !notice,
    // Anything but a list of teams is asked for again: the person may have connected since.
    staleTime: (query) => (query.state.data?.kind === "ready" ? 5 * 60_000 : 0),
    queryFn: async (): Promise<TeamsState> => {
      try {
        const body = await goSvcClient.devTools.listLinearTeams(organizationSlug);
        return { kind: "ready", teams: body.teams };
      } catch (error) {
        return isNotConnectedCode(errorCode(error)) ? { kind: "not_connected" } : { kind: "error" };
      }
    },
  });

  const send = useMutation({
    mutationFn: onSend,
    onError: (error) => {
      const notConnected = isNotConnectedCode(errorCode(error));
      toast.error(intl.formatMessage(notConnected ? copy.notConnected : copy.sendError));
      // The teams the menu has kept may be why: access ended, or the team is gone.
      void teamsQuery.refetch();
    },
  });

  const connect = useMutation({
    mutationFn: async (signInWindow: Window) => {
      try {
        const { url } = await goSvcClient.pipes.authorizeUrl(organizationSlug, LINEAR_PIPES_SLUG);
        signInWindow.location.href = url;
      } catch (error) {
        signInWindow.close();
        throw error;
      }
      await waitForSignInWindowToClose(signInWindow);
    },
    onSuccess: async () => {
      const { data } = await teamsQuery.refetch();
      // Back to where the person was, now with teams to choose from.
      if (data?.kind === "ready") setOpen(true);
    },
    onError: () => {
      toast.error(intl.formatMessage(messages.connectError));
    },
  });

  function connectLinear() {
    const signInWindow = openPipesSignInWindow(LINEAR_PIPES_SLUG);
    if (signInWindow) {
      connect.mutate(signInWindow);
    } else {
      toast.error(intl.formatMessage(messages.connectBlocked));
    }
  }

  const state = teamsQuery.data;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger render={trigger({ sending: send.isPending })} />
      <DropdownMenuContent align="end" minWidth="xs">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{intl.formatMessage(copy.chooseTeam)}</DropdownMenuLabel>
          {notice ? (
            <DropdownMenuItem disabled>{notice}</DropdownMenuItem>
          ) : teamsQuery.isPending ? (
            <DropdownMenuItem disabled>
              {intl.formatMessage(messages.loadingTeams)}
            </DropdownMenuItem>
          ) : teamsQuery.isError || state?.kind === "error" ? (
            <DropdownMenuItem disabled>{intl.formatMessage(messages.loadError)}</DropdownMenuItem>
          ) : state?.kind === "not_connected" ? (
            <>
              <DropdownMenuItem disabled>{intl.formatMessage(copy.notConnected)}</DropdownMenuItem>
              <DropdownMenuItem onClick={connectLinear}>
                {intl.formatMessage(messages.connect)}
              </DropdownMenuItem>
            </>
          ) : state?.kind === "ready" && state.teams.length === 0 ? (
            <DropdownMenuItem disabled>{intl.formatMessage(messages.noTeams)}</DropdownMenuItem>
          ) : state?.kind === "ready" ? (
            state.teams.map((team) => (
              <DropdownMenuItem key={team.id} onClick={() => send.mutate(team)}>
                <Text tagName="span" font="mono" size="xsmall" tone="subtle">
                  {team.key}
                </Text>
                {team.name}
              </DropdownMenuItem>
            ))
          ) : null}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
