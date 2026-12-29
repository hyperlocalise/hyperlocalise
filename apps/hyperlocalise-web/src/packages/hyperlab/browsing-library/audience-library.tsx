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
import { PlusIcon } from "@phosphor-icons/react";
import type { ReactElement, ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { CellText } from "@/components/ui/cell-text";
import type { GroupedTableColumn } from "@/components/ui/grouped-table";
import { RowName } from "@/components/ui/row-name";
import { Text, TypographyP } from "@/components/ui/typography";
import {
  countRules,
  criterionToRuleGroup,
  summarizeCriterion,
} from "@/packages/hyperlab/building-audiences/audience-criterion";
import { HyperlabEmptyState } from "@/packages/hyperlab/showing-pages/empty-state";
import { HyperlabLoadError } from "@/packages/hyperlab/showing-pages/load-error";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { HyperlabLoadingRows } from "@/packages/hyperlab/showing-pages/loading-rows";
import {
  usageOf,
  usageProjects,
  type HyperlabUsage,
} from "@/packages/hyperlab/tracking-usage/usage";
import { audiencePageMessages } from "@/packages/hyperlab/building-audiences/audience-page.messages";

import { HyperlabLibrary, useUpdatedColumn } from "./filtering-items/library";
import type { HyperlabAudienceListItem } from "./library-item";
import { audienceLibraryMessages as messages } from "./audience-library.messages";

/** Every audience of the workspace, and where it is used. */
export function HyperlabAudienceLibrary({
  audiences,
  projectId,
  views,
  note,
  createLink,
  renderAudienceLink,
}: {
  audiences: Loaded<readonly HyperlabAudienceListItem[]>;
  /** Set inside a project's Releases. The library still lists the whole workspace. */
  projectId?: string;
  /** The views of the page around it. The library's own views are then in the filter menu. */
  views?: ReactNode;
  /** Below the line above the list, such as who else uses it. */
  note?: ReactNode;
  /** A link without content, or null when this person can't create an audience. */
  createLink: ReactElement | null;
  renderAudienceLink: (audience: { id: string; name: string }) => ReactNode;
}) {
  const intl = useIntl();
  const updated = useUpdatedColumn<HyperlabAudienceListItem>();
  const createAction = createLink ? (
    <Button size="sm" render={createLink}>
      <PlusIcon data-icon="inline-start" />
      <FormattedMessage {...audiencePageMessages.newAudienceTitle} />
    </Button>
  ) : null;

  let instead: ReactNode;
  if (audiences.isPending) {
    instead = <HyperlabLoadingRows />;
  } else if (!audiences.data) {
    instead = <HyperlabLoadError error={audiences.error} onRetry={audiences.onRetry} />;
  } else if (audiences.data.length === 0) {
    instead = (
      <HyperlabEmptyState
        scene="memory"
        title={<FormattedMessage {...messages.audiencesEmptyTitle} />}
        description={<FormattedMessage {...messages.audiencesEmpty} />}
        action={createAction}
      />
    );
  }

  const columns: GroupedTableColumn<HyperlabAudienceListItem>[] = [
    {
      id: "audience",
      label: intl.formatMessage(messages.columnAudience),
      primary: true,
      sortValue: (audience) => audience.name,
      cell: (audience) => <RowName name={renderAudienceLink(audience)} fullName={audience.name} />,
    },
    {
      id: "rules",
      label: intl.formatMessage(messages.columnRules),
      kind: "number",
      width: "text",
      minRem: 13,
      sortValue: (audience) => countRules(audience.criterion),
      cell: (audience) => (
        <CellText>
          {summarizeCriterion(audience.criterion) || (
            <FormattedMessage {...audiencePageMessages.everyone} />
          )}
          <RuleCount criterion={audience.criterion} />
        </CellText>
      ),
    },
    {
      id: "used-by",
      label: intl.formatMessage(messages.columnUsedBy),
      kind: "number",
      width: "text",
      minRem: 9,
      sortValue: (audience) => usageOf(audience).experiments.length,
      cell: (audience) => <UsedBy usage={usageOf(audience)} />,
    },
    updated,
  ];
  return (
    <HyperlabLibrary
      listId="hyperlab-audiences"
      things="audiences"
      ariaLabel={intl.formatMessage(messages.tableLabel)}
      items={audiences.data ?? []}
      views={views}
      note={note}
      instead={instead}
      projectId={projectId}
      searchTextOf={(audience) =>
        `${audience.name} ${audience.description ?? ""} ${summarizeCriterion(audience.criterion)}`
      }
      searchLabel={messages.searchAudiences}
      createAction={createAction}
      columns={columns}
      footer={
        <>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage
              {...messages.audienceCount}
              values={{ count: audiences.data?.length ?? 0 }}
            />
          </TypographyP>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.audienceNote} />
          </TypographyP>
        </>
      }
    />
  );
}

function UsedBy({ usage }: { usage: HyperlabUsage }) {
  if (usage.experiments.length === 0) {
    return (
      <Text tagName="span" tone="subtlest" size="inherit">
        <FormattedMessage {...messages.unused} />
      </Text>
    );
  }
  const { projects, hasHidden } = usageProjects(usage);
  return (
    <CellText>
      <FormattedMessage
        {...messages.usedByExperiments}
        values={{ count: usage.experiments.length }}
      />
      {projects.length > 0 || !hasHidden ? (
        <Text tagName="span" size="xsmall" tone="subtlest">
          {" · "}
          {projects.length > 0 ? (
            <FormattedMessage {...messages.usedByProjects} values={{ count: projects.length }} />
          ) : (
            <FormattedMessage {...messages.usedByNoProject} />
          )}
        </Text>
      ) : null}
      {hasHidden ? (
        <Text tagName="span" size="xsmall" tone="subtlest">
          {" · "}
          <FormattedMessage {...messages.usedByHidden} />
        </Text>
      ) : null}
    </CellText>
  );
}

function RuleCount({ criterion }: { criterion: unknown }) {
  const count = countRules(criterion);
  if (count === 0) {
    return null;
  }
  const { type, rules, nested } = criterionToRuleGroup(criterion);
  const message =
    rules.length + nested.length < 2
      ? messages.rulesOne
      : type === "and"
        ? messages.rulesAll
        : messages.rulesAny;
  return (
    <Text tagName="span" size="xsmall" tone="subtlest">
      {" · "}
      <FormattedMessage {...message} values={{ count }} />
    </Text>
  );
}
