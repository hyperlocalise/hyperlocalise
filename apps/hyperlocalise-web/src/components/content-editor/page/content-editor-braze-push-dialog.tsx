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
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { LoadError } from "@/components/ui/load-error";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { SearchField } from "@/components/ui/search-field";

import { allSelectedPushRowsHaveEligibleLocales } from "./content-editor-integration-toolbar-visibility";
import {
  ContentEditorPushApproveHint,
  ContentEditorPushLocaleProgressRows,
  ContentEditorPushRefreshButton,
} from "./content-editor-push-progress";
import { contentEditorPushProgressMessages as pushProgressMessages } from "./content-editor-push-progress.messages";
import { useContentEditorPushDialogSelection } from "./use-content-editor-push-dialog-selection";
import { contentEditorBrazePushButtonMessages as messages } from "./content-editor-braze-push-button.messages";
import {
  brazeItemTitleFromSourcePath,
  contentEditorBrazePushItemsQueryKey,
  defaultSelectedBrazePushSourcePaths,
  fetchContentEditorBrazePushItems,
  type ContentEditorBrazePushCandidate,
  type ContentEditorBrazePushItem,
} from "./content-editor-braze-push-queries";
import { PaperPlaneRightIcon } from "@phosphor-icons/react";

export function ContentEditorBrazePushDialog({
  open,
  organizationSlug,
  sourcePath,
  candidates,
  pending,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  organizationSlug: string;
  sourcePath: string | null;
  candidates: ContentEditorBrazePushCandidate[];
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (input: { automationId: string; sourcePaths: string[] }) => void;
}) {
  const intl = useIntl();
  const [selectedAutomationId, setSelectedAutomationId] = useState(
    () => candidates[0]?.automationId ?? "",
  );
  const [search, setSearch] = useState("");

  const selectedAutomation =
    candidates.find((candidate) => candidate.automationId === selectedAutomationId) ??
    candidates[0] ??
    null;
  const automationId = selectedAutomation?.automationId ?? "";

  const itemsQuery = useQuery({
    queryKey: contentEditorBrazePushItemsQueryKey(organizationSlug, automationId),
    queryFn: () =>
      fetchContentEditorBrazePushItems({
        organizationSlug,
        automationId,
      }),
    enabled: open && automationId.length > 0,
  });

  const items = useMemo(() => itemsQuery.data ?? [], [itemsQuery.data]);
  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) {
      return items;
    }
    return items.filter((item) => {
      const title = brazeItemTitleFromSourcePath(item.sourcePath).toLowerCase();
      return title.includes(query) || item.sourcePath.toLowerCase().includes(query);
    });
  }, [items, search]);

  const firstAutomationId = candidates[0]?.automationId ?? "";

  useEffect(() => {
    if (!open) {
      return;
    }
    setSelectedAutomationId(firstAutomationId);
    setSearch("");
  }, [open, firstAutomationId]);

  const { selectedSourcePaths, setSelectedSourcePaths } = useContentEditorPushDialogSelection({
    open,
    automationId,
    sourcePath,
    items: itemsQuery.data,
    defaultSelectedSourcePaths: defaultSelectedBrazePushSourcePaths,
  });

  const toggleSourcePath = (nextSourcePath: string, checked: boolean) => {
    setSelectedSourcePaths((current) =>
      checked ? [...current, nextSourcePath] : current.filter((value) => value !== nextSourcePath),
    );
  };

  const canConfirmPush = selectedSourcePaths.length > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (pending) {
          return;
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent size="xl" scroll="body">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.selectItemsTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.selectItemsDescription} />
          </DialogDescription>
          <Text size="small" tone="subtle">
            <Text tagName="span" weight="medium" tone="content" size="inherit">
              <FormattedMessage {...messages.pushPolicyLabel} />
            </Text>
            {": "}
            <FormattedMessage
              {...(selectedAutomation?.overwriteWhenRemoteNewer
                ? messages.pushPolicyOverwrite
                : messages.pushPolicyKeepRemote)}
            />
          </Text>
          <ContentEditorPushApproveHint />
        </DialogHeader>
        {candidates.length > 1 ? (
          <Rows spacing="1u">
            <Label htmlFor="braze-push-automation">
              <FormattedMessage {...messages.automationLabel} />
            </Label>
            <Select
              value={automationId}
              onValueChange={(value) => {
                if (typeof value === "string") {
                  setSelectedAutomationId(value);
                }
              }}
            >
              <SelectTrigger id="braze-push-automation" width="full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {candidates.map((candidate) => (
                  <SelectItem key={candidate.automationId} value={candidate.automationId}>
                    {candidate.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Rows>
        ) : null}
        <Rows spacing="0.75u">
          <SearchField
            value={search}
            onValueChange={setSearch}
            placeholder={intl.formatMessage(messages.searchItemsPlaceholder)}
            label={intl.formatMessage(messages.searchItemsLabel)}
          />
          <Row spacing="0.75u" alignY="center">
            <Button
              type="button"
              variant="link"
              underline="always"
              size="xs"
              disabled={items.length === 0 || pending}
              onClick={() => setSelectedSourcePaths(items.map((item) => item.sourcePath))}
            >
              <FormattedMessage {...messages.selectAllItems} />
            </Button>
            <Button
              type="button"
              variant="link"
              underline="always"
              size="xs"
              disabled={selectedSourcePaths.length === 0 || pending}
              onClick={() => setSelectedSourcePaths([])}
            >
              <FormattedMessage {...messages.clearItemSelection} />
            </Button>
            <ContentEditorPushRefreshButton
              fetching={itemsQuery.isRefetching}
              disabled={pending || automationId.length === 0}
              onRefresh={() => {
                void itemsQuery.refetch();
              }}
            />
          </Row>
        </Rows>
        <ScrollArea overscroll="contain" height="fill" frame="outline">
          {itemsQuery.isLoading ? (
            <Box
              display="flex"
              alignY="center"
              alignX="center"
              spacing="1u"
              padding="4u"
              textTone="subtle"
            >
              <Spinner />
              <FormattedMessage {...messages.loadingItems} />
            </Box>
          ) : itemsQuery.isError ? (
            <LoadError
              title={<FormattedMessage {...messages.loadItemsError} />}
              onRetry={() => void itemsQuery.refetch()}
              frame="none"
            />
          ) : visibleItems.length === 0 ? (
            <Box tagName="p" padding="3u" textAlign="center" textSize="small" textTone="subtle">
              <FormattedMessage
                {...(items.length === 0 ? messages.noItems : messages.noMatchingItems)}
              />
            </Box>
          ) : (
            <Rows spacing="0" dividers>
              {visibleItems.map((item) => (
                <BrazePushItemRow
                  key={`${item.resourceKind}-${item.sourceId}`}
                  item={item}
                  checked={selectedSourcePaths.includes(item.sourcePath)}
                  disabled={pending}
                  onCheckedChange={(checked) => toggleSourcePath(item.sourcePath, checked)}
                />
              ))}
            </Rows>
          )}
        </ScrollArea>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            <FormattedMessage {...messages.cancelItemSelection} />
          </Button>
          <Button
            onClick={() => {
              if (!automationId || !canConfirmPush) {
                return;
              }
              if (!allSelectedPushRowsHaveEligibleLocales(items, selectedSourcePaths)) {
                toast.error(intl.formatMessage(pushProgressMessages.ineligibleSelectionError));
                return;
              }
              onConfirm({
                automationId,
                sourcePaths: selectedSourcePaths,
              });
            }}
            pending={pending}
            disabled={!canConfirmPush || itemsQuery.isLoading}
          >
            <PaperPlaneRightIcon data-icon="inline-start" />
            <FormattedMessage
              {...messages.pushSelectedItems}
              values={{ count: selectedSourcePaths.length }}
            />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BrazePushItemRow({
  item,
  checked,
  disabled,
  onCheckedChange,
}: {
  item: ContentEditorBrazePushItem;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const title = brazeItemTitleFromSourcePath(item.sourcePath);
  return (
    <label className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-accent-muted">
      <Checkbox
        align="text"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(nextChecked) => onCheckedChange(nextChecked === true)}
      />
      <Box tagName="span" minWidth="0" flexSize="grow">
        <Text tagName="span" display="block" lineClamp={1} weight="medium" size="inherit">
          {title}
        </Text>
        <Box tagName="span" display="block" paddingTop="0.25u">
          <Text
            tagName="span"
            display="block"
            lineClamp={1}
            font="mono"
            size="xsmall"
            tone="subtle"
          >
            {item.sourcePath}
          </Text>
        </Box>
        <ContentEditorPushLocaleProgressRows locales={item.locales ?? []} />
        {item.status === "push_failed" ? (
          <Box
            tagName="span"
            display="block"
            textSize="xsmall"
            textTone="critical"
            paddingTop="0.5u"
          >
            <FormattedMessage {...messages.lastPushFailed} />
            {item.lastError ? ` · ${item.lastError}` : null}
          </Box>
        ) : null}
      </Box>
    </label>
  );
}
