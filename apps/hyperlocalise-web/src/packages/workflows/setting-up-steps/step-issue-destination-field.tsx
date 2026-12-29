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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { LoadingValue } from "@/components/ui/loading-shapes";
import { Text } from "@/components/ui/typography";
import type { VisualIssueTracker } from "@/lib/visual-workflows/schema/types";
import type { BoundPort } from "@/packages/workflows/using-earlier-steps/bound-field";

import { ListedValueField } from "./choosing-from-a-list/listed-value-field";
import { stepIssueDestinationFieldMessages as messages } from "./step-issue-destination-field.messages";

/** A Linear team or a Jira project. */
export type IssueDestinationOption = {
  /** What the step stores: a team's ID, or `<site ID>:<project ID>`. */
  value: string;
  key: string;
  name: string;
  /** The Jira site, where the person has projects in several. */
  siteName?: string;
};

export type IssueDestinations =
  | { kind: "ready"; options: readonly IssueDestinationOption[] }
  | { kind: "loading" }
  | { kind: "not_connected" }
  | { kind: "error" };

type DestinationMessage =
  | "label"
  | "typedLabel"
  | "choose"
  | "search"
  | "noMatch"
  | "typeInstead"
  | "pickInstead"
  | "loading"
  | "none"
  | "loadError"
  | "notConnected"
  | "connect";

const TRACKER_MESSAGES: Record<
  VisualIssueTracker,
  Record<DestinationMessage, MessageDescriptor>
> = {
  linear: {
    label: messages.linearLabel,
    typedLabel: messages.linearTypedLabel,
    choose: messages.linearChoose,
    search: messages.linearSearch,
    noMatch: messages.linearNoMatch,
    typeInstead: messages.linearTypeInstead,
    pickInstead: messages.linearPickInstead,
    loading: messages.linearLoading,
    none: messages.linearNone,
    loadError: messages.linearLoadError,
    notConnected: messages.linearNotConnected,
    connect: messages.linearConnect,
  },
  jira: {
    label: messages.jiraLabel,
    typedLabel: messages.jiraTypedLabel,
    choose: messages.jiraChoose,
    search: messages.jiraSearch,
    noMatch: messages.jiraNoMatch,
    typeInstead: messages.jiraTypeInstead,
    pickInstead: messages.jiraPickInstead,
    loading: messages.jiraLoading,
    none: messages.jiraNone,
    loadError: messages.jiraLoadError,
    notConnected: messages.jiraNotConnected,
    connect: messages.jiraConnect,
  },
};

/**
 * Where a Create Linear or Jira issue step creates its issue: one of the person's Linear teams or
 * Jira projects by name, or a typed key.
 */
export function StepIssueDestinationField({
  tracker,
  destinations,
  onConnect,
  ...field
}: {
  id: string;
  tracker: VisualIssueTracker;
  /** One of the options' values, a key, or text that reads one from an earlier step. */
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  destinations: IssueDestinations;
  /** Opens the tracker's sign-in. */
  onConnect: () => void;
  port: BoundPort;
}) {
  const intl = useIntl();
  const words = TRACKER_MESSAGES[tracker];
  const options = destinations.kind === "ready" ? destinations.options : [];
  const status =
    destinations.kind === "loading"
      ? words.loading
      : destinations.kind === "error"
        ? words.loadError
        : destinations.kind === "not_connected"
          ? words.notConnected
          : options.length === 0
            ? words.none
            : null;

  return (
    <Box display="grid" spacing="1u">
      <ListedValueField
        {...field}
        typedLabel={intl.formatMessage(words.typedLabel)}
        options={options.map((option) => ({
          value: option.value,
          alias: option.key,
          searchText: [option.key, option.name, option.siteName ?? ""].join(" "),
          content: (
            <>
              <Text tagName="span" font="mono" size="xsmall" tone="subtle">
                {option.key}
              </Text>
              <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
                {option.name}
              </Text>
              {option.siteName ? (
                <Text tagName="span" size="xsmall" tone="subtle" lineClamp={1}>
                  {option.siteName}
                </Text>
              ) : null}
            </>
          ),
        }))}
        words={{
          label: <FormattedMessage {...words.label} />,
          choose: <FormattedMessage {...words.choose} />,
          search: intl.formatMessage(words.search),
          noMatch: <FormattedMessage {...words.noMatch} />,
          typeInstead: <FormattedMessage {...words.typeInstead} />,
          pickInstead: <FormattedMessage {...words.pickInstead} />,
        }}
      />
      {status ? (
        <Text size="xsmall" tone="subtle" role="status">
          {destinations.kind === "loading" ? (
            <LoadingValue label={<FormattedMessage {...status} />} width="lg" />
          ) : (
            <FormattedMessage {...status} />
          )}
        </Text>
      ) : null}
      {destinations.kind === "not_connected" ? (
        <Button type="button" variant="outline" size="sm" width="content" onClick={onConnect}>
          <FormattedMessage {...words.connect} />
        </Button>
      ) : null}
    </Box>
  );
}
