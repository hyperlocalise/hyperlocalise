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
import { useDeferredValue, useEffect, useState, type ReactNode } from "react";
import { ArrowsClockwiseIcon, PaperPlaneRightIcon, ShieldCheckIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { AutomationsIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { LoadError } from "@/components/ui/load-error";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { PickList, PickRow } from "@/components/ui/pick-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { SearchField } from "@/components/ui/search-field";
import { Spinner } from "@/components/ui/spinner";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";

import { canPushItem, defaultPushSelection } from "./push-candidates";
import type {
  ContentEditorPushCandidate,
  ContentEditorPushItem,
  ContentEditorPushTool,
} from "./push-tool";
import {
  ContentEditorPushLocaleProgressRows,
  ContentEditorPushProgressLegend,
  ContentEditorPushRefreshButton,
} from "./push-progress";
import { contentEditorPushProgressMessages as messages } from "./push-progress.messages";
import { useContentEditorPushDialogSelection } from "./use-push-selection";

/** Picks which files to send to a connected tool, such as Braze or Webflow. */
export function ContentEditorPushFilesDialog<
  Item extends ContentEditorPushItem,
  Candidate extends ContentEditorPushCandidate,
>({
  tool,
  open,
  sourcePath,
  candidates,
  automation,
  onAutomationChange,
  items: loadedItems,
  isLoading,
  failed,
  onRetry,
  isRefreshing,
  onRefresh,
  pending,
  failure,
  logo,
  onOpenChange,
  onConfirm,
}: {
  tool: ContentEditorPushTool<Item, Candidate>;
  open: boolean;
  /** The file that is open in the editor. It starts selected when it can be pushed. */
  sourcePath: string | null;
  /** The automations that can push. */
  candidates: readonly Candidate[];
  automation: Candidate | undefined;
  onAutomationChange: (automationId: string) => void;
  /** The files that the automation can push. Undefined until they load. */
  items: readonly Item[] | undefined;
  isLoading: boolean;
  failed: boolean;
  onRetry: () => void;
  isRefreshing: boolean;
  onRefresh: () => void;
  pending: boolean;
  failure: ReactNode;
  logo: ReactNode;
  onOpenChange: (open: boolean) => void;
  onConfirm: (input: { automationId: string; sourcePaths: string[] }) => void;
}) {
  const intl = useIntl();
  const { messages: own } = tool;
  const automationId = automation?.automationId ?? "";
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search).trim().toLowerCase();

  useEffect(() => {
    if (open) setSearch("");
  }, [open]);

  const items = loadedItems ?? [];
  const visibleItems = items.filter(
    (item) =>
      tool.itemTitle(item).toLowerCase().includes(query) ||
      item.sourcePath.toLowerCase().includes(query),
  );

  const { selectedSourcePaths, setSelectedSourcePaths } = useContentEditorPushDialogSelection({
    open,
    automationId,
    sourcePath,
    items: loadedItems,
    defaultSelectedSourcePaths: defaultPushSelection,
  });
  const selected = new Set(selectedSourcePaths);
  const selectedItems = items.filter((item) => selected.has(item.sourcePath) && canPushItem(item));
  const selectableItems = visibleItems.filter(canPushItem);
  const localeCount = new Set(selectedItems.flatMap((item) => item.eligibleLocales)).size;
  const nothingApproved = items.length > 0 && !items.some(canPushItem);

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!pending) onOpenChange(nextOpen);
      }}
      size="2xl"
      title={
        <Row tagName="span" spacing="1u" alignY="center">
          {logo}
          <FormattedMessage {...own.title} />
        </Row>
      }
      description={<FormattedMessage {...own.description} />}
      showDescription
      top={
        <>
          <Row spacing="1u" alignY="center">
            <Box minWidth="0" flexSize="grow">
              <SearchField
                value={search}
                onValueChange={setSearch}
                placeholder={intl.formatMessage(own.search)}
                label={intl.formatMessage(own.search)}
              />
            </Box>
            <ContentEditorPushRefreshButton
              fetching={isRefreshing}
              disabled={pending || automationId.length === 0}
              onRefresh={onRefresh}
            />
          </Row>
          <Row spacing="1.5u" alignY="center" wrap="wrap">
            <Button
              type="button"
              variant="link"
              size="xs"
              disabled={pending || selectableItems.every((item) => selected.has(item.sourcePath))}
              onClick={() =>
                setSelectedSourcePaths((current) => [
                  ...new Set([...current, ...selectableItems.map((item) => item.sourcePath)]),
                ])
              }
            >
              <FormattedMessage {...messages.selectAll} />
            </Button>
            <Button
              type="button"
              variant="link"
              size="xs"
              disabled={pending || selected.size === 0}
              onClick={() => setSelectedSourcePaths([])}
            >
              <FormattedMessage {...messages.clear} />
            </Button>
            <Box flexSize="grow" />
            <ContentEditorPushProgressLegend />
          </Row>
        </>
      }
      properties={
        <PushProperties
          tool={tool}
          candidates={candidates}
          automation={automation}
          disabled={pending}
          onAutomationChange={onAutomationChange}
        />
      }
      warning={
        nothingApproved ? (
          <FormattedMessage {...messages.approveHint} />
        ) : (
          tool.warning?.(selectedItems)
        )
      }
      failure={failure}
      note={
        selectedItems.length > 0 ? (
          <FormattedMessage {...messages.selectedLocales} values={{ count: localeCount }} />
        ) : (
          <FormattedMessage {...messages.nothingSelected} />
        )
      }
      submitIcon={<PaperPlaneRightIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...own.submit} values={{ count: selectedItems.length }} />}
      submitDisabled={selectedItems.length === 0 || isLoading}
      pending={pending}
      onSubmit={() =>
        onConfirm({ automationId, sourcePaths: selectedItems.map((item) => item.sourcePath) })
      }
    >
      {isLoading ? (
        <Box padding="4u" textTone="subtle">
          <Row spacing="1u" align="center" alignY="center">
            <Spinner />
            <FormattedMessage {...own.loading} />
          </Row>
        </Box>
      ) : failed ? (
        <LoadError
          title={<FormattedMessage {...own.loadFailed} />}
          onRetry={onRetry}
          frame="none"
        />
      ) : visibleItems.length === 0 ? (
        <Box padding="4u" textAlign="center">
          <Text tone="subtle">
            <FormattedMessage {...(items.length === 0 ? own.empty : own.noMatches)} />
          </Text>
        </Box>
      ) : (
        <PickList label={intl.formatMessage(own.title)}>
          {visibleItems.map((item) => (
            <PickRow
              key={item.sourcePath}
              checked={selected.has(item.sourcePath) && canPushItem(item)}
              disabled={pending || !canPushItem(item)}
              onCheckedChange={(checked) =>
                setSelectedSourcePaths((current) =>
                  checked
                    ? [...current, item.sourcePath]
                    : current.filter((path) => path !== item.sourcePath),
                )
              }
              title={tool.itemTitle(item)}
              detail={<MiddleCutText>{item.sourcePath}</MiddleCutText>}
              problem={item.status === "push_failed" ? item.lastError : null}
              trailing={<PushItemState item={item} />}
            >
              <ContentEditorPushLocaleProgressRows locales={item.locales ?? []} />
            </PickRow>
          ))}
        </PickList>
      )}
    </FormDialog>
  );
}

function PushItemState({ item }: { item: ContentEditorPushItem }) {
  if (item.status === "push_failed") {
    return (
      <StatusBadge status="failed">
        <FormattedMessage {...messages.failed} />
      </StatusBadge>
    );
  }
  if (!canPushItem(item)) {
    return (
      <StatusBadge status="queued">
        <FormattedMessage {...messages.notApproved} />
      </StatusBadge>
    );
  }
  const isReady =
    item.eligibleLocaleCount >= item.targetLocaleCount &&
    (item.locales ?? []).every((locale) => locale.approvalProgress >= 100);
  return isReady ? (
    <StatusBadge status="done">
      <FormattedMessage {...messages.ready} />
    </StatusBadge>
  ) : (
    <StatusBadge status="running">
      <FormattedMessage {...messages.partlyApproved} />
    </StatusBadge>
  );
}

/** Which automation pushes, when there are several, and what it does with newer copies. */
function PushProperties<
  Item extends ContentEditorPushItem,
  Candidate extends ContentEditorPushCandidate,
>({
  tool,
  candidates,
  automation,
  disabled,
  onAutomationChange,
}: {
  tool: ContentEditorPushTool<Item, Candidate>;
  candidates: readonly Candidate[];
  automation: Candidate | undefined;
  disabled: boolean;
  onAutomationChange: (automationId: string) => void;
}) {
  const intl = useIntl();
  const { newerCopies } = tool;
  const overwrites = automation ? newerCopies?.overwrites(automation) : undefined;
  return (
    <>
      {candidates.length > 1 && automation ? (
        <PropertyMenu
          name={intl.formatMessage(messages.automation)}
          value={automation.name}
          icon={<AutomationsIcon />}
          searchPlaceholder={intl.formatMessage(messages.changeAutomation)}
          disabled={disabled}
          width="md"
          groups={[
            {
              id: "automations",
              options: candidates.map((candidate) => ({
                value: candidate.automationId,
                label: candidate.name,
                icon: <AutomationsIcon />,
                description: newerCopiesText(intl, tool, candidate),
                checked: candidate.automationId === automation.automationId,
                onSelect: () => onAutomationChange(candidate.automationId),
              })),
            },
          ]}
        />
      ) : null}
      {newerCopies ? (
        <Box paddingX="1u">
          <Row spacing="1u" alignY="baseline" textSize="small">
            {overwrites ? (
              <ArrowsClockwiseIcon size={14} aria-hidden />
            ) : (
              <ShieldCheckIcon size={14} aria-hidden />
            )}
            <Text>
              <FormattedMessage {...(overwrites ? newerCopies.overwrite : newerCopies.keep)} />
            </Text>
          </Row>
        </Box>
      ) : null}
    </>
  );
}

function newerCopiesText<
  Item extends ContentEditorPushItem,
  Candidate extends ContentEditorPushCandidate,
>(
  intl: IntlShape,
  { newerCopies }: ContentEditorPushTool<Item, Candidate>,
  candidate: Candidate,
): string | undefined {
  if (!newerCopies) return undefined;
  const message: MessageDescriptor = newerCopies.overwrites(candidate)
    ? newerCopies.overwrite
    : newerCopies.keep;
  return intl.formatMessage(message);
}
