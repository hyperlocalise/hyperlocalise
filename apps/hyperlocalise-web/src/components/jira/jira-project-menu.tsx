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
import { useIntl } from "react-intl";

import {
  errorCode,
  type IssueTrackerFailure,
} from "@/components/issue-tracker/use-issue-destinations";
import {
  useIssueTrackerMenu,
  type IssueTrackerMenuCopy,
} from "@/components/issue-tracker/use-issue-tracker-menu";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
} from "@/components/ui/command";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Text } from "@/components/ui/typography";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { JiraProjectOption } from "@/lib/go-svc/go-svc-dev-tools-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { JIRA_PIPES_SLUG } from "@/lib/jira/constants";

import { jiraProjectMenuMessages as messages } from "./jira-project-menu.messages";

function requiredFields(error: unknown): string[] {
  if (!(error instanceof GoSvcClientError)) return [];
  const { fields } = (error.details ?? {}) as { fields?: unknown };
  return Array.isArray(fields) ? fields.filter((field) => typeof field === "string") : [];
}

/**
 * Lists the Jira projects the person can create issues in, or offers to connect Jira, and sends
 * something to the project they pick. A company can have hundreds, so the list can be searched.
 * `onSend` tells the person when it worked; `failure` shows when it did not.
 */
export function JiraProjectMenu({
  organizationSlug,
  copy,
  notice,
  trigger,
  failure,
  onSend,
}: {
  organizationSlug: string;
  copy: IssueTrackerMenuCopy;
  /** Shown instead of the projects when nothing can be sent. */
  notice?: string;
  trigger: (state: { sending: boolean }) => ReactElement;
  /** The `useFailureNotice` of the place the menu is in, which shows its `notice`. */
  failure: IssueTrackerFailure;
  onSend: (project: JiraProjectOption) => Promise<void>;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const [query, setQuery] = useState("");
  const { open, setOpen, state, send, sending, connect } = useIssueTrackerMenu({
    organizationSlug,
    tracker: JIRA_PIPES_SLUG,
    load: async () => (await client.devTools.listJiraProjects(organizationSlug)).projects,
    paused: Boolean(notice),
    messages,
    copy,
    onSend,
    failure,
    sendErrorText: (error) => {
      const code = errorCode(error);
      if (code === "jira_required_fields") {
        return intl.formatMessage(messages.requiredFields, {
          fields: intl.formatList(requiredFields(error)),
        });
      }
      return code === "jira_project_unavailable"
        ? intl.formatMessage(messages.projectUnavailable)
        : null;
    },
  });

  const projects = state.kind === "ready" ? state.destinations : [];
  const severalSites = new Set(projects.map((project) => project.siteId)).size > 1;
  const text = notice
    ? notice
    : state.kind === "error"
      ? intl.formatMessage(messages.loadError)
      : state.kind === "not_connected"
        ? intl.formatMessage(copy.notConnected)
        : projects.length === 0
          ? intl.formatMessage(messages.noProjects)
          : null;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        // Reopened while it still fades out, it would keep the last search.
        if (next) setQuery("");
        setOpen(next);
      }}
    >
      <PopoverTrigger render={trigger({ sending })} />
      {!notice && state.kind === "loading" ? (
        <PopoverContent align="end" width="lg" padding="0.5u">
          <LoadingRows
            label={intl.formatMessage(messages.loadingProjects)}
            rows={5}
            density="compact"
          />
        </PopoverContent>
      ) : text ? (
        <PopoverContent align="end" width="md">
          <Text size="small" tone="subtle" role="status">
            {text}
          </Text>
          {!notice && state.kind === "not_connected" ? (
            <Button type="button" size="sm" onClick={connect}>
              {intl.formatMessage(messages.connect)}
            </Button>
          ) : null}
        </PopoverContent>
      ) : (
        <PopoverContent align="end" width="lg" padding="0">
          <Command query={query} onQueryChange={setQuery}>
            <CommandInput placeholder={intl.formatMessage(messages.searchProjects)} />
            <CommandList>
              <CommandGroup heading={intl.formatMessage(copy.chooseDestination)}>
                <CommandItems
                  items={projects}
                  search={({ key, name, siteName }) => ({ label: name, keywords: [key, siteName] })}
                >
                  {(project) => (
                    <CommandItem
                      key={`${project.siteId}:${project.id}`}
                      value={`${project.siteId}:${project.id}`}
                      onSelect={() => {
                        setOpen(false);
                        send(project);
                      }}
                    >
                      <Text tagName="span" font="mono" size="xsmall" tone="subtle">
                        {project.key}
                      </Text>
                      <Text tagName="span" size="small" lineClamp={1}>
                        {project.name}
                      </Text>
                      {severalSites ? (
                        <Text tagName="span" size="xsmall" tone="subtle" lineClamp={1}>
                          {project.siteName}
                        </Text>
                      ) : null}
                    </CommandItem>
                  )}
                </CommandItems>
              </CommandGroup>
            </CommandList>
            <CommandEmpty>{intl.formatMessage(messages.noMatches)}</CommandEmpty>
          </Command>
        </PopoverContent>
      )}
    </Popover>
  );
}
