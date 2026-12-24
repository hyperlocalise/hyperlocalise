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
import { useIntl } from "react-intl";
import { toast } from "sonner";
import { CaretDownIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { LinearTeamOption } from "@/lib/go-svc/go-svc-dev-tools-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { LINEAR_PIPES_SLUG } from "@/lib/linear/constants";
import { LINEAR_QA_FINDING_ISSUES_MAX } from "@/lib/linear/qa-finding-issues-limits";
import { openPipesSignInWindow, waitForSignInWindowToClose } from "@/lib/pipes/sign-in-window";
import { Text } from "@/components/ui/typography";

import { qaSendToLinearMenuMessages as messages } from "./qa-send-to-linear-menu.messages";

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

/** Files the selected QA findings as Linear issues in a team the person picks. */
export function QaSendToLinearMenu({
  organizationSlug,
  findingIds,
  disabled,
  onSent,
}: {
  organizationSlug: string;
  findingIds: readonly string[];
  disabled: boolean;
  /** The findings that now have a Linear issue. */
  onSent: (findingIds: string[]) => void;
}) {
  const intl = useIntl();
  const { client: goSvcClient, loading } = useGoSvcClient();
  const [open, setOpen] = useState(false);
  const tooMany = findingIds.length > LINEAR_QA_FINDING_ISSUES_MAX;

  const teamsQuery = useQuery({
    queryKey: ["linear-teams", organizationSlug],
    enabled: open && !loading && !tooMany,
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
    mutationFn: async (team: LinearTeamOption) => ({
      team,
      ...(await goSvcClient.devTools.createLinearQaFindingIssues(organizationSlug, {
        teamId: team.id,
        findingIds: [...findingIds],
      })),
    }),
    onSuccess: ({ team, issues, alreadySent = [], failedCount, skippedCount }) => {
      const missed = failedCount + skippedCount;
      const first = issues[0] ?? alreadySent[0];
      const values = { count: issues.length, total: issues.length + missed, team: team.name };
      toast.success(
        issues.length === 0 && missed === 0
          ? intl.formatMessage(messages.alreadySent, { count: alreadySent.length })
          : intl.formatMessage(missed > 0 ? messages.partlySent : messages.sent, values),
        first
          ? {
              action: {
                label: intl.formatMessage(messages.openIssue, { identifier: first.identifier }),
                onClick: () => window.open(first.url, "_blank", "noopener,noreferrer"),
              },
            }
          : undefined,
      );
      onSent([...issues, ...alreadySent].map((issue) => issue.findingId));
    },
    onError: (error) => {
      const notConnected = isNotConnectedCode(errorCode(error));
      toast.error(intl.formatMessage(notConnected ? messages.notConnected : messages.sendError));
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
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || send.isPending || findingIds.length === 0}
          />
        }
      >
        {intl.formatMessage(messages.trigger)}
        <CaretDownIcon data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" minWidth="xs">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{intl.formatMessage(messages.chooseTeam)}</DropdownMenuLabel>
          {tooMany ? (
            <DropdownMenuItem disabled>
              {intl.formatMessage(messages.tooMany, { max: LINEAR_QA_FINDING_ISSUES_MAX })}
            </DropdownMenuItem>
          ) : teamsQuery.isPending ? (
            <DropdownMenuItem disabled>
              {intl.formatMessage(messages.loadingTeams)}
            </DropdownMenuItem>
          ) : teamsQuery.isError || state?.kind === "error" ? (
            <DropdownMenuItem disabled>{intl.formatMessage(messages.loadError)}</DropdownMenuItem>
          ) : state?.kind === "not_connected" ? (
            <>
              <DropdownMenuItem disabled>
                {intl.formatMessage(messages.notConnected)}
              </DropdownMenuItem>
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
