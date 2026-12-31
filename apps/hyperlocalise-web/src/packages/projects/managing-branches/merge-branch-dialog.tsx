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
import { useState, type ReactNode } from "react";
import { CheckCircleIcon, GitMergeIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { BranchesIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { OperationProgress } from "@/components/ui/operation-progress";
import { OptionCheckbox, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";

import { branchesPageMessages as messages } from "./branches-page.messages";
import {
  shortBranchLabel,
  type BranchMergeCounts,
  type BranchMergeStrategy,
  type ProjectBranch,
} from "./project-branch";
import { useOnOpen } from "./use-on-open";

const COUNTS = [
  { count: "added", intent: "success", message: messages.mergeAdded },
  { count: "changed", intent: "info", message: messages.mergeChanged },
  { count: "conflicted", intent: "warning", message: messages.mergeConflicted },
  { count: "removed", intent: "destructive", message: messages.mergeRemoved },
] as const;

export type BranchMerge = { strategy: BranchMergeStrategy; propagateRemovals: boolean };

/** Shows what a merge brings to the parent, and asks what to do where both changed a string. */
export function MergeBranchDialog({
  open,
  onOpenChange,
  branch,
  parent,
  counts,
  countsError,
  pending,
  failure,
  onMerge,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Stays set while the dialog closes. */
  branch: ProjectBranch | null;
  /** The branch it goes into. */
  parent: ProjectBranch | null;
  /** Null while they load. */
  counts: BranchMergeCounts | null;
  /** The counts didn't load. */
  countsError?: { reason?: string; onRetry: () => void };
  pending: boolean;
  failure?: ReactNode;
  onMerge: (merge: BranchMerge) => void;
}) {
  const intl = useIntl();
  const [strategy, setStrategy] = useState<BranchMergeStrategy>("use_base");
  const [propagateRemovals, setPropagateRemovals] = useState(false);
  useOnOpen(open, () => {
    setStrategy("use_base");
    setPropagateRemovals(false);
  });

  const names = {
    name: branch ? shortBranchLabel(branch) : "",
    parent: parent ? shortBranchLabel(parent) : "",
  };
  const hasConflicts = counts !== null && counts.conflicted > 0;
  const shownCounts = COUNTS.filter(({ count }) => counts && counts[count] > 0);

  return (
    <FormDialog
      open={open}
      // The dialog is where a merge that takes minutes says how it ended.
      onOpenChange={(nextOpen) => !pending && onOpenChange(nextOpen)}
      hasChanges={false}
      size="lg"
      title={<FormattedMessage {...messages.mergeTitle} values={names} />}
      description={<FormattedMessage {...messages.mergeKeepsNewerWork} values={names} />}
      showDescription
      failure={
        countsError ? (
          <FailureNotice
            title={intl.formatMessage(messages.previewFailed)}
            reason={countsError.reason}
            action={
              <Button type="button" size="sm" variant="outline" onClick={countsError.onRetry}>
                <FormattedMessage {...messages.tryAgain} />
              </Button>
            }
          />
        ) : (
          failure
        )
      }
      warning={
        hasConflicts ? (
          <FormattedMessage
            {...(strategy === "use_branch"
              ? messages.mergeConflictsUseBranch
              : messages.mergeConflictsUseBase)}
            values={{ ...names, count: counts?.conflicted ?? 0 }}
          />
        ) : null
      }
      submitIcon={<GitMergeIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.confirmMerge} />}
      submitDisabled={!counts}
      pending={pending}
      progress={
        pending ? (
          <OperationProgress
            label={<FormattedMessage {...messages.merging} />}
            slowHint={<FormattedMessage {...messages.mergingSlow} />}
          />
        ) : countsError || hasConflicts ? null : (
          // As tall as the warning, so that the buttons stay put when the counts arrive.
          <Alert intent={counts ? "success" : "neutral"} size="compact" announce="polite">
            {counts ? <CheckCircleIcon weight="fill" /> : <Spinner aria-hidden />}
            <AlertDescription>
              <FormattedMessage
                {...(counts ? messages.mergeNothingInConflict : messages.mergeComparing)}
                values={names}
              />
            </AlertDescription>
          </Alert>
        )
      }
      onSubmit={() => onMerge({ strategy, propagateRemovals })}
    >
      {countsError ? null : (
        <Box>
          <OptionRow label={<FormattedMessage {...messages.mergeChanges} />}>
            <Box paddingStart="1u">
              {!counts ? (
                <Skeleton shape="control" height={5} width={48} />
              ) : shownCounts.length > 0 ? (
                <Row spacing="0.5u" alignY="center" wrap="wrap" width="auto">
                  {shownCounts.map(({ count, intent, message }) => (
                    <Badge key={count} intent={intent} appearance="muted">
                      <FormattedMessage {...message} values={counts} />
                    </Badge>
                  ))}
                </Row>
              ) : (
                <Text size="small">
                  <FormattedMessage {...messages.mergeNoChanges} />
                </Text>
              )}
            </Box>
          </OptionRow>
          {/* Both rows are there from the start, so the buttons stay put when the counts arrive. */}
          <OptionRow label={<FormattedMessage {...messages.mergeStrategyRow} />}>
            {hasConflicts ? (
              <OptionSelect
                label={intl.formatMessage(messages.mergeStrategyRow)}
                value={strategy}
                disabled={pending}
                onValueChange={setStrategy}
                options={[
                  {
                    value: "use_base",
                    label: intl.formatMessage(messages.mergeUseBase, { name: names.parent }),
                    icon: <BranchesIcon aria-hidden className="size-4" />,
                  },
                  {
                    value: "use_branch",
                    label: intl.formatMessage(messages.mergeUseBranch, { name: names.name }),
                    icon: <BranchesIcon aria-hidden className="size-4" />,
                  },
                ]}
              />
            ) : (
              <NoneOrLoading loaded={counts !== null} />
            )}
          </OptionRow>
          <OptionRow label={<FormattedMessage {...messages.mergeRemovedRow} />}>
            {counts && counts.removed > 0 ? (
              <OptionCheckbox
                checked={propagateRemovals}
                disabled={pending}
                onCheckedChange={setPropagateRemovals}
              >
                <FormattedMessage {...messages.mergePropagateRemovals} values={names} />
              </OptionCheckbox>
            ) : (
              <NoneOrLoading loaded={counts !== null} />
            )}
          </OptionRow>
        </Box>
      )}
    </FormDialog>
  );
}

function NoneOrLoading({ loaded }: { loaded: boolean }) {
  return (
    <Box paddingStart="1u">
      {loaded ? (
        <Text size="small">
          <FormattedMessage {...messages.mergeNone} />
        </Text>
      ) : (
        <Skeleton shape="control" height={5} width={24} />
      )}
    </Box>
  );
}
