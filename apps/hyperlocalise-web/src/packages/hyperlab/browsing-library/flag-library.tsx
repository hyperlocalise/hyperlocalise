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
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, TypographyP } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { HyperlabCreateFlagDialog } from "@/packages/hyperlab/editing-flags/create-flag-dialog";
import {
  FLAG_KIND_MESSAGES,
  FlagKindBadge,
} from "@/packages/hyperlab/editing-flags/flag-kind-badge";
import {
  EXPERIMENT_STATES,
  experimentState,
} from "@/packages/hyperlab/running-experiments/experiment-state";
import { HyperlabStatusBadge } from "@/packages/hyperlab/running-experiments/status-badge";
import { HyperlabEmptyState } from "@/packages/hyperlab/showing-pages/empty-state";
import { HyperlabLoadError } from "@/packages/hyperlab/showing-pages/load-error";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { HyperlabLoadingRows } from "@/packages/hyperlab/showing-pages/loading-rows";
import { HyperlabTableCell, HyperlabTableRow } from "@/packages/hyperlab/showing-pages/table";
import { usageOf, type HyperlabUsage } from "@/packages/hyperlab/tracking-usage/usage";
import { createFlagDialogMessages } from "@/packages/hyperlab/editing-flags/create-flag-dialog.messages";

import { ChevronCell, HyperlabLibrary, UpdatedCell } from "./filtering-items/library";
import type { HyperlabFlagListItem } from "./library-item";
import { audienceLibraryMessages } from "./audience-library.messages";
import { flagLibraryMessages as messages } from "./flag-library.messages";

/** Every flag of the workspace, and what it does. */
export function HyperlabFlagLibrary({
  flags,
  projectId,
  onCreate,
  keysLink,
  renderFlagLink,
}: {
  flags: Loaded<readonly HyperlabFlagListItem[]>;
  /** Set inside a project's Releases. The library still lists the whole workspace. */
  projectId?: string;
  /** Null when this person can't create a flag. */
  onCreate: ComponentProps<typeof HyperlabCreateFlagDialog>["onCreate"] | null;
  /** A link without content, to the keys that apps connect with. */
  keysLink: ReactElement;
  renderFlagLink: (flag: { id: string; key: string }) => ReactNode;
}) {
  const createAction = onCreate ? <HyperlabCreateFlagDialog onCreate={onCreate} /> : null;

  if (flags.isPending) {
    return <HyperlabLoadingRows />;
  }
  if (!flags.data) {
    return <HyperlabLoadError error={flags.error} onRetry={flags.onRetry} />;
  }
  if (flags.data.length === 0) {
    return (
      <HyperlabEmptyState
        scene="memory"
        title={<FormattedMessage {...messages.flagsEmptyTitle} />}
        description={<FormattedMessage {...messages.flagsEmpty} />}
        action={createAction}
      />
    );
  }
  return (
    <HyperlabLibrary
      items={flags.data}
      projectId={projectId}
      nameOf={(flag) => flag.key}
      searchTextOf={(flag) => `${flag.key} ${flag.description ?? ""}`}
      kinds={{ labels: FLAG_KIND_MESSAGES, of: (flag) => flag.kind }}
      searchLabel={messages.searchFlags}
      createAction={createAction}
      headers={[
        <FormattedMessage key="key" {...createFlagDialogMessages.columnFlag} />,
        <FormattedMessage key="kind" {...createFlagDialogMessages.filterKind} />,
        <FormattedMessage key="use" {...messages.columnUse} />,
        <FormattedMessage key="updated" {...audienceLibraryMessages.columnUpdated} />,
        <VisuallyHidden>
          <FormattedMessage {...audienceLibraryMessages.actionsColumn} />
        </VisuallyHidden>,
      ]}
      renderRow={(flag) => (
        <HyperlabTableRow key={flag.id}>
          <HyperlabTableCell>
            {renderFlagLink(flag)}
            {flag.description ? (
              <Text
                tagName="span"
                display="block"
                size="xsmall"
                breakBehavior="word"
                tone="subtlest"
              >
                {flag.description}
              </Text>
            ) : null}
          </HyperlabTableCell>
          <HyperlabTableCell label={<FormattedMessage {...createFlagDialogMessages.filterKind} />}>
            <FlagKindBadge kind={flag.kind} />
          </HyperlabTableCell>
          <HyperlabTableCell label={<FormattedMessage {...messages.columnUse} />}>
            {flag.kind === "config" ? (
              flag.configPreview ? (
                <code className="block max-w-xs truncate font-mono text-xs">
                  {flag.configPreview}
                </code>
              ) : (
                <Text tagName="span" tone="subtlest" size="inherit">
                  <FormattedMessage {...messages.noValue} />
                </Text>
              )
            ) : (
              <FlagExperiments usage={usageOf(flag)} />
            )}
          </HyperlabTableCell>
          <UpdatedCell value={flag.updatedAt} />
          <ChevronCell />
        </HyperlabTableRow>
      )}
      footer={
        <>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.flagCount} values={{ count: flags.data.length }} />
          </TypographyP>
          <Button size="sm" variant="link" render={keysLink}>
            <FormattedMessage {...messages.manageKeys} />
          </Button>
        </>
      }
    />
  );
}

function FlagExperiments({ usage }: { usage: HyperlabUsage }) {
  // The one visitors see now says the most about the flag.
  const [first, ...others] = [...usage.experiments].sort(
    (left, right) =>
      EXPERIMENT_STATES.indexOf(experimentState(left)) -
      EXPERIMENT_STATES.indexOf(experimentState(right)),
  );
  if (!first) {
    return (
      <Text tagName="span" tone="subtlest" size="inherit">
        <FormattedMessage {...messages.unassigned} />
      </Text>
    );
  }
  return (
    <Rows spacing="0.25u">
      <Row tagName="span" spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        {first.name}
        <HyperlabStatusBadge experiment={first} />
      </Row>
      {others.length > 0 ? (
        <Text tagName="span" size="xsmall" tone="subtlest">
          <FormattedMessage {...messages.moreExperiments} values={{ count: others.length }} />
        </Text>
      ) : null}
    </Rows>
  );
}
