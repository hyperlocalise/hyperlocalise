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
import type { ComponentProps } from "react";

import { useIssueDestinations } from "@/components/issue-tracker/use-issue-destinations";
import { jiraProjectMenuMessages } from "@/components/jira/jira-project-menu.messages";
import { linearTeamMenuMessages } from "@/components/linear/linear-team-menu.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import type { JiraProjectOption, LinearTeamOption } from "@/lib/go-svc/go-svc-dev-tools-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { JIRA_PIPES_SLUG } from "@/lib/jira/constants";
import { LINEAR_PIPES_SLUG } from "@/lib/linear/constants";
import {
  StepIssueDestinationField,
  type IssueDestinationOption,
  type IssueDestinations,
} from "@/packages/workflows/setting-up-steps/step-issue-destination-field";

type FieldProps = Omit<
  ComponentProps<typeof StepIssueDestinationField>,
  "tracker" | "destinations" | "onConnect"
> & { organizationSlug: string };

function toDestinations<D>(
  state: ReturnType<typeof useIssueDestinations<D>>["state"],
  toOption: (destination: D) => IssueDestinationOption,
): IssueDestinations {
  return state.kind === "ready"
    ? { kind: "ready", options: state.destinations.map(toOption) }
    : state;
}

function LinearDestinationField({ organizationSlug, ...field }: FieldProps) {
  const { client } = useGoSvcClient();
  const failure = useFailureNotice();
  const { state, connect } = useIssueDestinations<LinearTeamOption>({
    organizationSlug,
    tracker: LINEAR_PIPES_SLUG,
    load: async () => (await client.devTools.listLinearTeams(organizationSlug)).teams,
    enabled: true,
    messages: linearTeamMenuMessages,
    failure,
  });
  return (
    <>
      <StepIssueDestinationField
        {...field}
        tracker="linear"
        destinations={toDestinations(state, (team) => ({
          value: team.id,
          key: team.key,
          name: team.name,
        }))}
        onConnect={connect}
      />
      {failure.notice}
    </>
  );
}

function JiraDestinationField({ organizationSlug, ...field }: FieldProps) {
  const { client } = useGoSvcClient();
  const failure = useFailureNotice();
  const { state, connect } = useIssueDestinations<JiraProjectOption>({
    organizationSlug,
    tracker: JIRA_PIPES_SLUG,
    load: async () => (await client.devTools.listJiraProjects(organizationSlug)).projects,
    enabled: true,
    messages: jiraProjectMenuMessages,
    failure,
  });
  const severalSites =
    state.kind === "ready" && new Set(state.destinations.map((project) => project.siteId)).size > 1;
  return (
    <>
      <StepIssueDestinationField
        {...field}
        tracker="jira"
        destinations={toDestinations(state, (project) => ({
          value: `${project.siteId}:${project.id}`,
          key: project.key,
          name: project.name,
          siteName: severalSites ? project.siteName : undefined,
        }))}
        onConnect={connect}
      />
      {failure.notice}
    </>
  );
}

/** Loads the person's Linear teams or Jira projects for the step that creates an issue. */
export function WorkspaceStepIssueDestinationField({
  tracker,
  organizationSlug,
  ...field
}: Omit<FieldProps, "organizationSlug"> & {
  tracker: "linear" | "jira";
  organizationSlug?: string;
}) {
  if (!organizationSlug) {
    return (
      <StepIssueDestinationField
        {...field}
        tracker={tracker}
        destinations={{ kind: "loading" }}
        onConnect={() => undefined}
      />
    );
  }
  return tracker === "linear" ? (
    <LinearDestinationField {...field} organizationSlug={organizationSlug} />
  ) : (
    <JiraDestinationField {...field} organizationSlug={organizationSlug} />
  );
}
