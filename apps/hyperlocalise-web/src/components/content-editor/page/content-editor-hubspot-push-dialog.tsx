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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";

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

  const items = itemsQuery.data ?? [];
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
          <div className="flex shrink-0 flex-col gap-1.5">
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
          </div>
        ) : null}
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={intl.formatMessage(messages.searchItemsPlaceholder)}
              aria-label={intl.formatMessage(messages.searchItemsLabel)}
              className="min-w-0 flex-1"
            />
            <div className="flex items-center gap-1.5">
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
            </div>
          </div>
          <ScrollArea
            overscroll="contain"
            className="min-h-48 flex-1 rounded-lg border border-border"
          >
            {itemsQuery.isLoading ? (
              <div className="flex items-center justify-center gap-2 p-8 text-muted-foreground">
                <Spinner />
                <FormattedMessage {...messages.loadingItems} />
              </div>
            ) : itemsQuery.isError ? (
              <LoadError
                title={<FormattedMessage {...messages.loadItemsError} />}
                onRetry={() => void itemsQuery.refetch()}
                frame="none"
              />
            ) : visibleItems.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                <FormattedMessage
                  {...(items.length === 0 ? messages.noItems : messages.noMatchingItems)}
                />
              </p>
            ) : (
              <div className="divide-y divide-border">
                {visibleItems.map((item) => (
                  <HubspotPushItemRow
                    key={`${item.resourceKind}-${item.sourceId}`}
                    item={item}
                    checked={selectedSourcePaths.includes(item.sourcePath)}
                    disabled={pending}
                    onCheckedChange={(checked) => toggleSourcePath(item.sourcePath, checked)}
                  />
                ))}
              </div>
            )}
          </ScrollArea>
        </div>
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
            disabled={!canConfirmPush || pending || itemsQuery.isLoading}
          >
            {pending ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <PaperPlaneRightIcon data-icon="inline-start" />
            )}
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
    <div className="flex shrink-0 flex-col gap-2">
      <p className="text-xs leading-5 text-muted-foreground">
        <span className="font-medium text-foreground">
          <FormattedMessage {...messages.pushPolicyLabel} />
        </span>
        {": "}
        <FormattedMessage
          {...(overwriteWhenRemoteNewer
            ? messages.pushPolicyOverwrite
            : messages.pushPolicyKeepRemote)}
        />
      </p>
      <div className="flex items-start gap-2 rounded-lg border border-warning-border bg-warning-muted px-3 py-2 text-sm">
        <WarningIcon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="text-foreground">
            <FormattedMessage {...pushProgressMessages.approveHint} />
          </p>
          {showBlogLanguageReminder ? (
            <p className="text-foreground">
              <span className="font-medium">
                <FormattedMessage {...messages.blogLanguageReminderTitle} />
              </span>{" "}
              <span className="text-muted-foreground">
                <FormattedMessage {...messages.blogLanguageReminder} />
              </span>
            </p>
          ) : null}
        </div>
      </div>
    </div>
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
    <label className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-muted/50">
      <Checkbox
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(nextChecked) => onCheckedChange(nextChecked === true)}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{item.name}</span>
        <span className="mt-0.5 block truncate font-mono text-xs text-muted-foreground">
          {item.sourcePath}
        </span>
        <ContentEditorPushLocaleProgressRows locales={item.locales ?? []} />
        {item.status === "push_failed" ? (
          <span className="mt-1 block text-xs text-destructive">
            <FormattedMessage {...messages.lastPushFailed} />
            {item.lastError ? ` · ${item.lastError}` : null}
          </span>
        ) : null}
      </span>
    </label>
  );
}
