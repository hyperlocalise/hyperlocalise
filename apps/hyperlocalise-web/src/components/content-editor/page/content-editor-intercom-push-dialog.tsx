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
import { contentEditorIntercomPushButtonMessages as messages } from "./content-editor-intercom-push-button.messages";
import {
  contentEditorIntercomPushArticlesQueryKey,
  defaultSelectedIntercomPushSourcePaths,
  fetchContentEditorIntercomPushArticles,
  intercomArticleTitleFromSourcePath,
  type ContentEditorIntercomPushArticle,
  type ContentEditorIntercomPushCandidate,
} from "./content-editor-intercom-push-queries";
import { PaperPlaneRightIcon } from "@phosphor-icons/react";

export function ContentEditorIntercomPushDialog({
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
  candidates: ContentEditorIntercomPushCandidate[];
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

  const articlesQuery = useQuery({
    queryKey: contentEditorIntercomPushArticlesQueryKey(organizationSlug, automationId),
    queryFn: () =>
      fetchContentEditorIntercomPushArticles({
        organizationSlug,
        automationId,
      }),
    enabled: open && automationId.length > 0,
  });

  const articles = useMemo(() => articlesQuery.data ?? [], [articlesQuery.data]);
  const visibleArticles = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) {
      return articles;
    }
    return articles.filter((article) => {
      const title = intercomArticleTitleFromSourcePath(article.sourcePath).toLowerCase();
      return title.includes(query) || article.sourcePath.toLowerCase().includes(query);
    });
  }, [articles, search]);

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
    items: articlesQuery.data,
    defaultSelectedSourcePaths: defaultSelectedIntercomPushSourcePaths,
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
            <FormattedMessage {...messages.selectArticlesTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.selectArticlesDescription} />
          </DialogDescription>
          <Text size="small" tone="subtle">
            <Text tagName="span" weight="medium" tone="content" size="inherit">
              <FormattedMessage {...messages.pushPolicyLabel} />
            </Text>
            {": "}
            <FormattedMessage
              {...(selectedAutomation?.overwriteIntercomDrafts
                ? messages.pushPolicyOverwrite
                : messages.pushPolicyKeepRemote)}
            />
          </Text>
          <ContentEditorPushApproveHint />
        </DialogHeader>
        {candidates.length > 1 ? (
          <Rows spacing="1u">
            <Label htmlFor="intercom-push-automation">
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
              <SelectTrigger id="intercom-push-automation" width="full">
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
            placeholder={intl.formatMessage(messages.searchArticlesPlaceholder)}
            label={intl.formatMessage(messages.searchArticlesLabel)}
          />
          <Row spacing="0.75u" alignY="center">
            <Button
              type="button"
              variant="link"
              underline="always"
              size="xs"
              disabled={articles.length === 0 || pending}
              onClick={() => setSelectedSourcePaths(articles.map((article) => article.sourcePath))}
            >
              <FormattedMessage {...messages.selectAllArticles} />
            </Button>
            <Button
              type="button"
              variant="link"
              underline="always"
              size="xs"
              disabled={selectedSourcePaths.length === 0 || pending}
              onClick={() => setSelectedSourcePaths([])}
            >
              <FormattedMessage {...messages.clearArticleSelection} />
            </Button>
            <ContentEditorPushRefreshButton
              fetching={articlesQuery.isRefetching}
              disabled={pending || automationId.length === 0}
              onRefresh={() => {
                void articlesQuery.refetch();
              }}
            />
          </Row>
        </Rows>
        <ScrollArea overscroll="contain" height="fill" frame="outline">
          {articlesQuery.isLoading ? (
            <Box
              display="flex"
              alignY="center"
              alignX="center"
              spacing="1u"
              padding="4u"
              textTone="subtle"
            >
              <Spinner />
              <FormattedMessage {...messages.loadingArticles} />
            </Box>
          ) : articlesQuery.isError ? (
            <LoadError
              title={<FormattedMessage {...messages.loadArticlesError} />}
              onRetry={() => void articlesQuery.refetch()}
              frame="none"
            />
          ) : visibleArticles.length === 0 ? (
            <Box tagName="p" padding="3u" textAlign="center" textSize="small" textTone="subtle">
              <FormattedMessage
                {...(articles.length === 0 ? messages.noArticles : messages.noMatchingArticles)}
              />
            </Box>
          ) : (
            <Rows spacing="0" dividers>
              {visibleArticles.map((article) => (
                <IntercomPushArticleRow
                  key={article.articleId}
                  article={article}
                  checked={selectedSourcePaths.includes(article.sourcePath)}
                  disabled={pending}
                  onCheckedChange={(checked) => toggleSourcePath(article.sourcePath, checked)}
                />
              ))}
            </Rows>
          )}
        </ScrollArea>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            <FormattedMessage {...messages.cancelArticleSelection} />
          </Button>
          <Button
            onClick={() => {
              if (!automationId || !canConfirmPush) {
                return;
              }
              if (!allSelectedPushRowsHaveEligibleLocales(articles, selectedSourcePaths)) {
                toast.error(intl.formatMessage(pushProgressMessages.ineligibleSelectionError));
                return;
              }
              onConfirm({
                automationId,
                sourcePaths: selectedSourcePaths,
              });
            }}
            pending={pending}
            disabled={!canConfirmPush || articlesQuery.isLoading}
          >
            <PaperPlaneRightIcon data-icon="inline-start" />
            <FormattedMessage
              {...messages.pushSelectedArticles}
              values={{ count: selectedSourcePaths.length }}
            />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function IntercomPushArticleRow({
  article,
  checked,
  disabled,
  onCheckedChange,
}: {
  article: ContentEditorIntercomPushArticle;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const title = intercomArticleTitleFromSourcePath(article.sourcePath);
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
            {article.sourcePath}
          </Text>
        </Box>
        <ContentEditorPushLocaleProgressRows locales={article.locales ?? []} />
        {article.status === "push_failed" ? (
          <Box
            tagName="span"
            display="block"
            textSize="xsmall"
            textTone="critical"
            paddingTop="0.5u"
          >
            <FormattedMessage {...messages.lastPushFailed} />
            {article.lastError ? ` · ${article.lastError}` : null}
          </Box>
        ) : null}
      </Box>
    </label>
  );
}
