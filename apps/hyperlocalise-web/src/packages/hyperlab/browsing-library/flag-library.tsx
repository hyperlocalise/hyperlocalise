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
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { CellText } from "@/components/ui/cell-text";
import type { GroupedTableColumn } from "@/components/ui/grouped-table";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { RowName } from "@/components/ui/row-name";
import { Text } from "@/components/ui/typography";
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
import { usageOf, type HyperlabUsage } from "@/packages/hyperlab/tracking-usage/usage";
import { createFlagDialogMessages } from "@/packages/hyperlab/editing-flags/create-flag-dialog.messages";

import { HyperlabLibrary, useUpdatedColumn } from "./filtering-items/library";
import type { HyperlabFlagListItem } from "./library-item";
import { flagLibraryMessages as messages } from "./flag-library.messages";

/** Every flag of the workspace, and what it does. */
export function HyperlabFlagLibrary({
  flags,
  projectId,
  views,
  note,
  onCreate,
  keysLink,
  renderFlagLink,
}: {
  flags: Loaded<readonly HyperlabFlagListItem[]>;
  /** Set inside a project's Releases. The library still lists the whole workspace. */
  projectId?: string;
  /** The views of the page around it. The library's own views are then in the filter menu. */
  views?: ReactNode;
  /** Below the line above the list, such as who else uses it. */
  note?: ReactNode;
  /** Null when this person can't create a flag. */
  onCreate: ComponentProps<typeof HyperlabCreateFlagDialog>["onCreate"] | null;
  /** A link without content, to the keys that apps connect with. */
  keysLink: ReactElement;
  renderFlagLink: (flag: { id: string; key: string }) => ReactNode;
}) {
  const intl = useIntl();
  const updated = useUpdatedColumn<HyperlabFlagListItem>();
  const createAction = onCreate ? <HyperlabCreateFlagDialog onCreate={onCreate} /> : null;

  let instead: ReactNode;
  if (flags.isPending) {
    instead = <HyperlabLoadingRows />;
  } else if (!flags.data) {
    instead = <HyperlabLoadError error={flags.error} onRetry={flags.onRetry} />;
  } else if (flags.data.length === 0) {
    instead = (
      <HyperlabEmptyState
        scene="memory"
        title={<FormattedMessage {...messages.flagsEmptyTitle} />}
        description={<FormattedMessage {...messages.flagsEmpty} />}
        action={createAction}
      />
    );
  }

  const columns: GroupedTableColumn<HyperlabFlagListItem>[] = [
    {
      id: "flag",
      label: intl.formatMessage(createFlagDialogMessages.columnFlag),
      primary: true,
      sortValue: (flag) => flag.key,
      cell: (flag) => (
        <RowName name={renderFlagLink(flag)} fullName={flag.key} detail={flag.description} />
      ),
    },
    {
      id: "kind",
      label: intl.formatMessage(createFlagDialogMessages.filterKind),
      kind: "choice",
      width: "compact",
      sortValue: (flag) => intl.formatMessage(FLAG_KIND_MESSAGES[flag.kind]),
      cell: (flag) => <FlagKindBadge kind={flag.kind} />,
    },
    {
      id: "use",
      label: intl.formatMessage(messages.columnUse),
      kind: "number",
      width: "text",
      minRem: 13,
      sortValue: (flag) => usageOf(flag).experiments.length,
      cell: (flag) =>
        flag.kind !== "config" ? (
          <FlagExperiments usage={usageOf(flag)} />
        ) : flag.configPreview ? (
          <CellText font="mono">{flag.configPreview}</CellText>
        ) : (
          <Text tagName="span" tone="subtlest" size="inherit">
            <FormattedMessage {...messages.noValue} />
          </Text>
        ),
    },
    updated,
  ];
  return (
    <HyperlabLibrary
      listId="hyperlab-flags"
      things="flags"
      ariaLabel={intl.formatMessage(messages.tableLabel)}
      items={flags.data ?? []}
      views={views}
      note={note}
      instead={instead}
      projectId={projectId}
      searchTextOf={(flag) => `${flag.key} ${flag.description ?? ""}`}
      kinds={{ labels: FLAG_KIND_MESSAGES, of: (flag) => flag.kind }}
      searchLabel={messages.searchFlags}
      createAction={createAction}
      columns={columns}
      footer={
        <Button size="sm" variant="link" render={keysLink}>
          <FormattedMessage {...messages.manageKeys} />
        </Button>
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
    <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
      <Box tagName="span" minWidth="0">
        <CellText>
          {first.name}
          {others.length > 0 ? (
            <Text tagName="span" size="xsmall" tone="subtlest">
              {" · "}
              <FormattedMessage {...messages.moreExperiments} values={{ count: others.length }} />
            </Text>
          ) : null}
        </CellText>
      </Box>
      <HyperlabStatusBadge experiment={first} />
    </Row>
  );
}
