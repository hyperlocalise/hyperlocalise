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
import { PaperPlaneRightIcon, WarningIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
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
import { contentEditorHubspotPushButtonMessages as messages } from "./content-editor-hubspot-push-button.messages";
import {
  contentEditorHubspotPushItemsQueryKey,
  defaultSelectedHubspotPushSourcePaths,
  fetchContentEditorHubspotPushItems,
  type ContentEditorHubspotPushCandidate,
  type ContentEditorHubspotPushItem,
} from "./content-editor-hubspot-push-queries";
import {
  ContentEditorPushLocaleProgressRows,
  ContentEditorPushRefreshButton,
} from "./content-editor-push-progress";
import { contentEditorPushProgressMessages as pushProgressMessages } from "./content-editor-push-progress.messages";
import { useContentEditorPushDialogSelection } from "./use-content-editor-push-dialog-selection";

export function ContentEditorHubspotPushDialog({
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
  candidates: ContentEditorHubspotPushCandidate[];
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
    queryKey: contentEditorHubspotPushItemsQueryKey(organizationSlug, automationId),
    queryFn: () =>
      fetchContentEditorHubspotPushItems({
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
      return (
        item.name.toLowerCase().includes(query) || item.sourcePath.toLowerCase().includes(query)
      );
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
    defaultSelectedSourcePaths: defaultSelectedHubspotPushSourcePaths,
  });

  const toggleSourcePath = (nextSourcePath: string, checked: boolean) => {
    setSelectedSourcePaths((current) =>
      checked ? [...current, nextSourcePath] : current.filter((value) => value !== nextSourcePath),
    );
  };

  const canConfirmPush = selectedSourcePaths.length > 0;
  const hasBlogItems = items.some((item) => item.resourceKind === "blog");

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
      <DialogContent size="xl" scroll="body" spacing="2u">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.selectItemsTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.selectItemsDescription} />
          </DialogDescription>
        </DialogHeader>
        <HubspotPushNotes
          overwriteWhenRemoteNewer={selectedAutomation?.overwriteWhenRemoteNewer === true}
          showBlogLanguageReminder={hasBlogItems}
        />
        {candidates.length > 1 ? (
          <Box display="flex" flexSize="fixed" flexDirection="column" spacing="0.75u">
            <Label htmlFor="hubspot-push-automation">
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
              <SelectTrigger id="hubspot-push-automation" width="full">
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
          </Box>
        ) : null}
        <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column" spacing="1u">
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
            <Box minWidth="0" flexSize="grow">
              <SearchField
                value={search}
                onValueChange={setSearch}
                placeholder={intl.formatMessage(messages.searchItemsPlaceholder)}
                label={intl.formatMessage(messages.searchItemsLabel)}
              />
            </Box>
            <Row spacing="0.75u" alignY="center" width="auto">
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
          </div>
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
                  <HubspotPushItemRow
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
        </Box>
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

function HubspotPushNotes({
  overwriteWhenRemoteNewer,
  showBlogLanguageReminder,
}: {
  overwriteWhenRemoteNewer: boolean;
  showBlogLanguageReminder: boolean;
}) {
  return (
    <Box display="flex" flexSize="fixed" flexDirection="column" spacing="1u">
      <Text lineHeight="loose" size="xsmall" tone="subtle">
        <Text tagName="span" weight="medium" tone="content" size="inherit">
          <FormattedMessage {...messages.pushPolicyLabel} />
        </Text>
        {": "}
        <FormattedMessage
          {...(overwriteWhenRemoteNewer
            ? messages.pushPolicyOverwrite
            : messages.pushPolicyKeepRemote)}
        />
      </Text>
      <div className="flex items-start gap-2 rounded-lg border border-warning-border bg-warning-muted px-3 py-2 text-sm">
        <WarningIcon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="0.75u">
          <Text tone="content" size="inherit">
            <FormattedMessage {...pushProgressMessages.approveHint} />
          </Text>
          {showBlogLanguageReminder ? (
            <Text tone="content" size="inherit">
              <Text tagName="span" weight="medium" size="inherit">
                <FormattedMessage {...messages.blogLanguageReminderTitle} />
              </Text>{" "}
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage {...messages.blogLanguageReminder} />
              </Text>
            </Text>
          ) : null}
        </Box>
      </div>
    </Box>
  );
}

function HubspotPushItemRow({
  item,
  checked,
  disabled,
  onCheckedChange,
}: {
  item: ContentEditorHubspotPushItem;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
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
          {item.name}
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
