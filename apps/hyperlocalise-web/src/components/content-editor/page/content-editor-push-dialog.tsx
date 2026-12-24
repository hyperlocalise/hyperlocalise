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
import { useQuery } from "@tanstack/react-query";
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

import { canPushItem, defaultPushSelection } from "./content-editor-integration-toolbar-visibility";
import type {
  ContentEditorPushCandidate,
  ContentEditorPushConnector,
  ContentEditorPushItem,
} from "./content-editor-push-connector";
import {
  ContentEditorPushLocaleProgressRows,
  ContentEditorPushProgressLegend,
  ContentEditorPushRefreshButton,
} from "./content-editor-push-progress";
import { contentEditorPushProgressMessages as messages } from "./content-editor-push-progress.messages";
import { useContentEditorPushDialogSelection } from "./use-content-editor-push-dialog-selection";

/** Picks which files to send to a connected tool, such as Braze or Webflow. */
export function ContentEditorPushDialog<
  Item extends ContentEditorPushItem,
  Candidate extends ContentEditorPushCandidate,
>({
  connector,
  open,
  organizationSlug,
  sourcePath,
  candidates,
  pending,
  failure,
  logo,
  onOpenChange,
  onConfirm,
}: {
  connector: ContentEditorPushConnector<Item, Candidate>;
  open: boolean;
  organizationSlug: string;
  /** The file that is open in the editor. It starts selected when it can be pushed. */
  sourcePath: string | null;
  candidates: readonly Candidate[];
  pending: boolean;
  failure: ReactNode;
  logo: ReactNode;
  onOpenChange: (open: boolean) => void;
  onConfirm: (input: { automationId: string; sourcePaths: string[] }) => void;
}) {
  const intl = useIntl();
  const { messages: own } = connector;
  const firstAutomationId = candidates[0]?.automationId ?? "";
  const [selectedAutomationId, setSelectedAutomationId] = useState(firstAutomationId);
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search).trim().toLowerCase();

  useEffect(() => {
    if (!open) {
      return;
    }
    setSelectedAutomationId(firstAutomationId);
    setSearch("");
  }, [open, firstAutomationId]);

  const automation =
    candidates.find((candidate) => candidate.automationId === selectedAutomationId) ??
    candidates[0];
  const automationId = automation?.automationId ?? "";

  const itemsQuery = useQuery({
    queryKey: connector.items.queryKey(organizationSlug, automationId),
    queryFn: () => connector.items.fetch({ organizationSlug, automationId }),
    enabled: open && automationId.length > 0,
  });
  const items = itemsQuery.data ?? [];
  const visibleItems = items.filter(
    (item) =>
      connector.itemTitle(item).toLowerCase().includes(query) ||
      item.sourcePath.toLowerCase().includes(query),
  );

  const { selectedSourcePaths, setSelectedSourcePaths } = useContentEditorPushDialogSelection({
    open,
    automationId,
    sourcePath,
    items: itemsQuery.data,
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
              fetching={itemsQuery.isRefetching}
              disabled={pending || automationId.length === 0}
              onRefresh={() => {
                void itemsQuery.refetch();
              }}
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
          connector={connector}
          candidates={candidates}
          automation={automation}
          disabled={pending}
          onAutomationChange={setSelectedAutomationId}
        />
      }
      warning={
        nothingApproved ? (
          <FormattedMessage {...messages.approveHint} />
        ) : (
          connector.warning?.(selectedItems)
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
      submitDisabled={selectedItems.length === 0 || itemsQuery.isLoading}
      pending={pending}
      onSubmit={() =>
        onConfirm({ automationId, sourcePaths: selectedItems.map((item) => item.sourcePath) })
      }
    >
      {itemsQuery.isLoading ? (
        <Box padding="4u" textTone="subtle">
          <Row spacing="1u" align="center" alignY="center">
            <Spinner />
            <FormattedMessage {...own.loading} />
          </Row>
        </Box>
      ) : itemsQuery.isError ? (
        <LoadError
          title={<FormattedMessage {...own.loadFailed} />}
          onRetry={() => void itemsQuery.refetch()}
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
              title={connector.itemTitle(item)}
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
  connector,
  candidates,
  automation,
  disabled,
  onAutomationChange,
}: {
  connector: ContentEditorPushConnector<Item, Candidate>;
  candidates: readonly Candidate[];
  automation: Candidate | undefined;
  disabled: boolean;
  onAutomationChange: (automationId: string) => void;
}) {
  const intl = useIntl();
  const { newerCopies } = connector;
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
                description: newerCopiesText(intl, connector, candidate),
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
  { newerCopies }: ContentEditorPushConnector<Item, Candidate>,
  candidate: Candidate,
): string | undefined {
  if (!newerCopies) return undefined;
  const message: MessageDescriptor = newerCopies.overwrites(candidate)
    ? newerCopies.overwrite
    : newerCopies.keep;
  return intl.formatMessage(message);
}
