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
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Text, TypographyP } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  countRules,
  criterionToRuleGroup,
  summarizeCriterion,
} from "@/packages/hyperlab/building-audiences/audience-criterion";
import { HyperlabEmptyState } from "@/packages/hyperlab/showing-pages/empty-state";
import { HyperlabLoadError } from "@/packages/hyperlab/showing-pages/load-error";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { HyperlabLoadingRows } from "@/packages/hyperlab/showing-pages/loading-rows";
import { HyperlabTableCell, HyperlabTableRow } from "@/packages/hyperlab/showing-pages/table";
import {
  usageOf,
  usageProjects,
  type HyperlabUsage,
} from "@/packages/hyperlab/tracking-usage/usage";
import { audiencePageMessages } from "@/packages/hyperlab/building-audiences/audience-page.messages";

import { ChevronCell, HyperlabLibrary, UpdatedCell } from "./filtering-items/library";
import type { HyperlabAudienceListItem } from "./library-item";
import { audienceLibraryMessages as messages } from "./audience-library.messages";

/** Every audience of the workspace, and where it is used. */
export function HyperlabAudienceLibrary({
  audiences,
  projectId,
  createLink,
  renderAudienceLink,
}: {
  audiences: Loaded<readonly HyperlabAudienceListItem[]>;
  /** Set inside a project's Releases. The library still lists the whole workspace. */
  projectId?: string;
  /** A link without content, or null when this person can't create an audience. */
  createLink: ReactElement | null;
  renderAudienceLink: (audience: { id: string; name: string }) => ReactNode;
}) {
  const createAction = createLink ? (
    <Button size="sm" render={createLink}>
      <PlusIcon data-icon="inline-start" />
      <FormattedMessage {...audiencePageMessages.newAudienceTitle} />
    </Button>
  ) : null;

  if (audiences.isPending) {
    return <HyperlabLoadingRows />;
  }
  if (!audiences.data) {
    return <HyperlabLoadError error={audiences.error} onRetry={audiences.onRetry} />;
  }
  if (audiences.data.length === 0) {
    return (
      <HyperlabEmptyState
        scene="memory"
        title={<FormattedMessage {...messages.audiencesEmptyTitle} />}
        description={<FormattedMessage {...messages.audiencesEmpty} />}
        action={createAction}
      />
    );
  }
  return (
    <HyperlabLibrary
      items={audiences.data}
      projectId={projectId}
      nameOf={(audience) => audience.name}
      searchTextOf={(audience) =>
        `${audience.name} ${audience.description ?? ""} ${summarizeCriterion(audience.criterion)}`
      }
      searchLabel={messages.searchAudiences}
      createAction={createAction}
      headers={[
        <FormattedMessage key="name" {...messages.columnAudience} />,
        <FormattedMessage key="rules" {...messages.columnRules} />,
        <FormattedMessage key="usage" {...messages.columnUsedBy} />,
        <FormattedMessage key="updated" {...messages.columnUpdated} />,
        <VisuallyHidden>
          <FormattedMessage {...messages.actionsColumn} />
        </VisuallyHidden>,
      ]}
      renderRow={(audience) => (
        <HyperlabTableRow key={audience.id}>
          <HyperlabTableCell>{renderAudienceLink(audience)}</HyperlabTableCell>
          <HyperlabTableCell>
            <div className="flex max-w-md flex-col">
              <Text tagName="span" breakBehavior="word" size="inherit">
                {summarizeCriterion(audience.criterion) || (
                  <FormattedMessage {...audiencePageMessages.everyone} />
                )}
              </Text>
              <Text tagName="span" size="xsmall" tone="subtlest">
                <RuleCount criterion={audience.criterion} />
              </Text>
            </div>
          </HyperlabTableCell>
          <HyperlabTableCell label={<FormattedMessage {...messages.columnUsedBy} />}>
            <UsedBy usage={usageOf(audience)} />
          </HyperlabTableCell>
          <UpdatedCell value={audience.updatedAt} />
          <ChevronCell />
        </HyperlabTableRow>
      )}
      footer={
        <>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage
              {...messages.audienceCount}
              values={{ count: audiences.data.length }}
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
    <Rows spacing="0">
      <FormattedMessage
        {...messages.usedByExperiments}
        values={{ count: usage.experiments.length }}
      />
      <Text tagName="span" size="xsmall" tone="subtlest">
        {projects.length > 0 ? (
          <FormattedMessage {...messages.usedByProjects} values={{ count: projects.length }} />
        ) : hasHidden ? null : (
          <FormattedMessage {...messages.usedByNoProject} />
        )}
        {hasHidden ? (
          <Text tagName="span" display="block" size="inherit">
            <FormattedMessage {...messages.usedByHidden} />
          </Text>
        ) : null}
      </Text>
    </Rows>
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
  return <FormattedMessage {...message} values={{ count }} />;
}
