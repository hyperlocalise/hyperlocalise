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
import { LINEAR_QA_FINDING_ISSUES_MAX } from "@/lib/linear/qa-finding-issues-limits";

import { qaSendToLinearMenuMessages as messages } from "./qa-send-to-linear-menu.messages";

type TeamsState =
  | { kind: "ready"; teams: LinearTeamOption[] }
  | { kind: "not_connected" }
  | { kind: "error" };

function errorCode(error: unknown) {
  return error instanceof GoSvcClientError ? error.code : null;
}

function isNotConnectedCode(code: string | null) {
  return code === "linear_not_connected" || code === "linear_pipes_needs_reauthorization";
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
    staleTime: 5 * 60_000,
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
    onSuccess: ({ team, issues, failedCount, skippedCount }) => {
      const missed = failedCount + skippedCount;
      const first = issues[0];
      const values = { count: issues.length, total: issues.length + missed, team: team.name };
      toast.success(
        intl.formatMessage(missed > 0 ? messages.partlySent : messages.sent, values),
        first
          ? {
              action: {
                label: intl.formatMessage(messages.openIssue, { identifier: first.identifier }),
                onClick: () => window.open(first.url, "_blank", "noopener,noreferrer"),
              },
            }
          : undefined,
      );
      onSent(issues.map((issue) => issue.findingId));
    },
    onError: (error) => {
      toast.error(
        intl.formatMessage(
          isNotConnectedCode(errorCode(error)) ? messages.notConnected : messages.sendError,
        ),
      );
    },
  });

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
      <DropdownMenuContent align="end" className="w-auto min-w-56">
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
            <DropdownMenuItem disabled>
              {intl.formatMessage(messages.notConnected)}
            </DropdownMenuItem>
          ) : state?.kind === "ready" && state.teams.length === 0 ? (
            <DropdownMenuItem disabled>{intl.formatMessage(messages.noTeams)}</DropdownMenuItem>
          ) : state?.kind === "ready" ? (
            state.teams.map((team) => (
              <DropdownMenuItem key={team.id} onClick={() => send.mutate(team)}>
                <span className="font-mono text-xs text-muted-foreground">{team.key}</span>
                {team.name}
              </DropdownMenuItem>
            ))
          ) : null}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
