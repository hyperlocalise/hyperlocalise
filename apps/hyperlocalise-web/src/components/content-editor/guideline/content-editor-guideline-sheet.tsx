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
import { GuidelineIcon } from "@/components/ui/app-icons";
import { List } from "@/components/ui/list";
import { IconTile } from "@/components/ui/icon-tile";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CaretRightIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { LoadError } from "@/components/ui/load-error";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { GuidelineSourceSummary } from "@/components/guideline-source/guideline-source";
import { LocaleNameList } from "@/components/locale-name/locale-name";
import { MarkdownPreview } from "@/packages/editing-markdown/markdown-content";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import {
  guidelineDocumentLocales,
  type GuidelineDocument,
} from "@/lib/go-svc/go-svc-guidelines-api";
import { cn } from "@/lib/primitives/cn";

import { contentEditorGuidelineSheetMessages as messages } from "./content-editor-guideline-sheet.messages";
import { useContentEditorGuidance } from "./use-content-editor-guidance";

type GuidelineTab = "style-guide" | "guideline";

function isGuidelineTab(value: unknown): value is GuidelineTab {
  return value === "style-guide" || value === "guideline";
}

function GuidelineLink({
  href,
  label,
  onNavigate,
  variant,
}: {
  href: string;
  label: MessageDescriptor;
  onNavigate: () => void;
  variant: "default" | "outline";
}) {
  return (
    <Button variant={variant} size="sm" render={<Link href={href} />} onClick={onNavigate}>
      <FormattedMessage {...label} />
    </Button>
  );
}

function GuidelinePanel({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background shadow-raised">
      {children}
    </div>
  );
}

function GuidelineEmpty({
  emptyMessage,
  actionHref,
  actionLabel,
  onNavigate,
}: {
  emptyMessage: string;
  actionHref: string | null;
  actionLabel: MessageDescriptor | null;
  onNavigate: () => void;
}) {
  const action =
    actionHref && actionLabel ? (
      <GuidelineLink
        href={actionHref}
        label={actionLabel}
        onNavigate={onNavigate}
        variant="default"
      />
    ) : null;
  return (
    <GuidelinePanel>
      <Box
        display="flex"
        flexSize="grow"
        flexDirection="column"
        alignY="center"
        alignX="center"
        spacing="2u"
        paddingX="4u"
        paddingY="8u"
        textAlign="center"
      >
        <IconTile size="xl">
          <GuidelineIcon className="size-5" />
        </IconTile>
        <Text size="small" wrapStyle="pretty" tone="subtle" maxWidth="20rem">
          {emptyMessage}
        </Text>
        {action}
      </Box>
    </GuidelinePanel>
  );
}

function GuidelineError({
  actionHref,
  actionLabel,
  onNavigate,
  onRetry,
}: {
  actionHref: string | null;
  actionLabel: MessageDescriptor | null;
  onNavigate: () => void;
  onRetry: () => void;
}) {
  const action =
    actionHref && actionLabel ? (
      <GuidelineLink
        href={actionHref}
        label={actionLabel}
        onNavigate={onNavigate}
        variant="outline"
      />
    ) : null;
  return (
    <GuidelinePanel>
      <LoadError
        frame="none"
        title={<FormattedMessage {...messages.loadError} />}
        onRetry={onRetry}
        actions={action}
      />
    </GuidelinePanel>
  );
}

function GuidelineLoading() {
  return (
    <GuidelinePanel>
      <Box padding="2u" display="flex" flexDirection="column" spacing="1.5u" aria-busy="true">
        <VisuallyHidden>
          <FormattedMessage {...messages.loading} />
        </VisuallyHidden>
        <Skeleton height={4} width="2/5" />
        <Skeleton height={4} width="full" />
        <Skeleton height={4} width="11/12" />
        <Skeleton height={4} width="3/4" />
      </Box>
    </GuidelinePanel>
  );
}

function GuidelineStatusBadge({ status }: { status: GuidelineDocument["status"] }) {
  if (status === "ready") {
    return null;
  }
  if (status === "failed") {
    return (
      <Badge variant="destructive">
        <FormattedMessage {...messages.failed} />
      </Badge>
    );
  }
  return (
    <Badge variant="secondary">
      <FormattedMessage {...messages.processing} />
    </Badge>
  );
}

/**
 * One guideline in the sheet. The title links to the document page for people who
 * manage guidelines; the caret expands the extracted text translators and agents see.
 */
function GuidelineDocumentRow({
  document,
  organizationSlug,
  projectId,
  loadDocument,
  enabled,
  canOpenGuidelinePages,
  defaultOpen,
  onNavigate,
}: {
  document: GuidelineDocument;
  organizationSlug: string;
  projectId: string;
  loadDocument: (documentId: string, signal: AbortSignal) => Promise<string>;
  enabled: boolean;
  canOpenGuidelinePages: boolean;
  defaultOpen: boolean;
  onNavigate: () => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(defaultOpen);
  const contentQuery = useQuery({
    queryKey: ["guideline-sheet-document", organizationSlug, projectId, document.id],
    enabled: enabled && open,
    queryFn: ({ signal }) => loadDocument(document.id, signal),
  });
  const locales = guidelineDocumentLocales(document);
  const detailHref = buildProjectPath(
    organizationSlug,
    projectId,
    `knowledge/${encodeURIComponent(document.id)}`,
  );

  return (
    <Box tagName="li">
      <Collapsible open={open} onOpenChange={setOpen}>
        <Box display="flex" alignY="start" spacing="0.5u" paddingX="1.5u" paddingY="1u">
          <CollapsibleTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={intl.formatMessage(
                  open ? messages.hideDocument : messages.showDocument,
                  { title: document.title },
                )}
              />
            }
          >
            <CaretRightIcon
              aria-hidden="true"
              className={cn("size-4 transition-transform", open && "rotate-90")}
            />
          </CollapsibleTrigger>
          <Box minWidth="0" flexSize="grow" paddingY="0.5u">
            {canOpenGuidelinePages ? (
              <Link
                href={detailHref}
                className="block truncate text-sm font-medium text-foreground underline-offset-4 hover:underline"
                onClick={onNavigate}
              >
                {document.title}
              </Link>
            ) : (
              <Text
                tagName="span"
                display="block"
                lineClamp={1}
                size="small"
                weight="medium"
                tone="content"
              >
                {document.title}
              </Text>
            )}
            <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u" paddingTop="0.5u">
              <LocaleNameList
                locales={locales}
                className="text-xs text-muted-foreground"
                empty={
                  <Text tagName="span" size="xsmall" tone="subtle">
                    {intl.formatMessage(messages.allLocales)}
                  </Text>
                }
              />
              {document.mandatory ? (
                <Badge variant="outline">
                  <FormattedMessage {...messages.alwaysApply} />
                </Badge>
              ) : null}
              <GuidelineStatusBadge status={document.status} />
            </Box>
            {document.source ? (
              <Box paddingTop="0.5u">
                <GuidelineSourceSummary source={document.source} />
              </Box>
            ) : null}
          </Box>
        </Box>
        <CollapsibleContent>
          <Box paddingX="2u" paddingBottom="2u" paddingStart="6u">
            {contentQuery.isPending ? (
              <Rows spacing="1.5u" aria-busy="true">
                <VisuallyHidden>
                  <FormattedMessage {...messages.loading} />
                </VisuallyHidden>
                <Skeleton height={4} width="2/5" />
                <Skeleton height={4} width="full" />
                <Skeleton height={4} width="11/12" />
              </Rows>
            ) : null}
            {contentQuery.isError ? (
              <LoadError
                size="compact"
                title={<FormattedMessage {...messages.loadError} />}
                onRetry={() => void contentQuery.refetch()}
              />
            ) : null}
            {contentQuery.data != null && !contentQuery.data.trim() ? (
              <Text size="small" wrapStyle="pretty" tone="subtle">
                <FormattedMessage {...messages.previewUnavailable} />
              </Text>
            ) : null}
            {contentQuery.data?.trim() ? (
              <MarkdownPreview
                value={contentQuery.data}
                variant="minimal"
                className="bg-transparent"
              />
            ) : null}
          </Box>
        </CollapsibleContent>
      </Collapsible>
    </Box>
  );
}

function GuidelineDocumentList({
  documents,
  organizationSlug,
  projectId,
  loadDocument,
  enabled,
  canOpenGuidelinePages,
  emptyMessage,
  actionHref,
  actionLabel,
  onNavigate,
}: {
  documents: GuidelineDocument[];
  organizationSlug: string;
  projectId: string;
  loadDocument: (documentId: string, signal: AbortSignal) => Promise<string>;
  enabled: boolean;
  canOpenGuidelinePages: boolean;
  emptyMessage: string;
  actionHref: string | null;
  actionLabel: MessageDescriptor | null;
  onNavigate: () => void;
}) {
  if (documents.length === 0) {
    return (
      <GuidelineEmpty
        emptyMessage={emptyMessage}
        actionHref={actionHref}
        actionLabel={actionLabel}
        onNavigate={onNavigate}
      />
    );
  }

  const action =
    actionHref && actionLabel ? (
      <GuidelineLink
        href={actionHref}
        label={actionLabel}
        onNavigate={onNavigate}
        variant="outline"
      />
    ) : null;

  return (
    <GuidelinePanel>
      <ScrollArea overscroll="contain" height="fill">
        <List variant="divided">
          {documents.map((document) => (
            <GuidelineDocumentRow
              key={document.id}
              document={document}
              organizationSlug={organizationSlug}
              projectId={projectId}
              loadDocument={loadDocument}
              enabled={enabled}
              canOpenGuidelinePages={canOpenGuidelinePages}
              defaultOpen={documents.length === 1}
              onNavigate={onNavigate}
            />
          ))}
        </List>
      </ScrollArea>
      {action ? (
        <Box
          display="flex"
          alignX="end"
          border="top"
          background="faint"
          paddingX="2u"
          paddingY="1.5u"
        >
          {action}
        </Box>
      ) : null}
    </GuidelinePanel>
  );
}

export function ContentEditorGuidelineSheet({
  organizationSlug,
  projectId,
  open,
  onOpenChange,
  canWriteProjects = false,
  canManageGuidelines = false,
  client,
}: {
  organizationSlug: string;
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canWriteProjects?: boolean;
  /** The Guideline pages are closed to people who do not manage guidelines. */
  canManageGuidelines?: boolean;
  client?: GoSvcClient;
}) {
  const intl = useIntl();
  const [tab, setTab] = useState<GuidelineTab>("guideline");
  const guidance = useContentEditorGuidance({
    organizationSlug,
    projectId,
    open,
    withDocuments: true,
    client,
  });
  const { styleGuide, documents } = guidance;
  // Someone here only through a task cannot open the project's own pages.
  const canOpenProjectPages = !guidance.taskScoped;
  const canOpenGuidelinePages = canManageGuidelines && canOpenProjectPages;
  const canEditStyleGuide = canWriteProjects && canOpenProjectPages && styleGuide.isNative;
  const settingsHref = buildProjectPath(organizationSlug, projectId, "settings");
  const projectKnowledgeHref = canOpenGuidelinePages
    ? buildProjectPath(organizationSlug, projectId, "knowledge")
    : null;

  const close = () => onOpenChange(false);
  const descriptionByTab = {
    "style-guide": messages.descriptionStyleGuide,
    guideline: messages.descriptionGuideline,
  } satisfies Record<GuidelineTab, MessageDescriptor>;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="4xl" aria-busy={guidance.isFetching}>
        <SheetHeader divider>
          <SheetTitle>
            <FormattedMessage {...messages.title} />
          </SheetTitle>
          <SheetDescription>
            <FormattedMessage {...descriptionByTab[tab]} />
          </SheetDescription>
        </SheetHeader>

        <Box display="flex" flexDirection="column" flexSize="grow" minHeight="0" background="muted">
          <Tabs
            value={tab}
            onValueChange={(value) => {
              if (isGuidelineTab(value)) {
                setTab(value);
              }
            }}
            spacing="0"
            height="fill"
          >
            <Box paddingX="2u" paddingTop="2u">
              <TabsList width="fill">
                <TabsTrigger value="guideline">
                  <FormattedMessage {...messages.tabGuideline} />
                </TabsTrigger>
                <TabsTrigger value="style-guide">
                  <FormattedMessage {...messages.tabStyleGuide} />
                </TabsTrigger>
              </TabsList>
            </Box>

            <TabsContent value="style-guide" spacing="0" padding="2u">
              {styleGuide.isPending ? (
                <GuidelineLoading />
              ) : styleGuide.isError ? (
                <GuidelineError
                  onRetry={styleGuide.refetch}
                  actionHref={canEditStyleGuide ? settingsHref : null}
                  actionLabel={canEditStyleGuide ? messages.editStyleGuide : null}
                  onNavigate={close}
                />
              ) : styleGuide.content.trim() ? (
                <GuidelinePanel>
                  <ScrollArea overscroll="contain" height="fill">
                    <Box paddingX="2u" paddingY="2u">
                      <MarkdownPreview
                        value={styleGuide.content}
                        variant="minimal"
                        className="bg-transparent"
                      />
                    </Box>
                  </ScrollArea>
                  {canEditStyleGuide ? (
                    <Box
                      display="flex"
                      alignX="end"
                      border="top"
                      background="faint"
                      paddingX="2u"
                      paddingY="1.5u"
                    >
                      <GuidelineLink
                        href={settingsHref}
                        label={messages.editStyleGuide}
                        onNavigate={close}
                        variant="outline"
                      />
                    </Box>
                  ) : null}
                </GuidelinePanel>
              ) : (
                <GuidelineEmpty
                  emptyMessage={intl.formatMessage(messages.emptyStyleGuide)}
                  actionHref={canEditStyleGuide ? settingsHref : null}
                  actionLabel={canEditStyleGuide ? messages.editStyleGuide : null}
                  onNavigate={close}
                />
              )}
            </TabsContent>
            <TabsContent value="guideline" spacing="0" padding="2u">
              {documents.isPending ? (
                <GuidelineLoading />
              ) : documents.isError ? (
                <GuidelineError
                  onRetry={documents.refetch}
                  actionHref={projectKnowledgeHref}
                  actionLabel={messages.openKnowledge}
                  onNavigate={close}
                />
              ) : (
                <GuidelineDocumentList
                  key={documents.items.map((document) => document.id).join("|")}
                  documents={documents.items}
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  loadDocument={guidance.loadDocument}
                  enabled={guidance.enabled}
                  canOpenGuidelinePages={canOpenGuidelinePages}
                  emptyMessage={intl.formatMessage(messages.emptyGuideline)}
                  actionHref={projectKnowledgeHref}
                  actionLabel={messages.openKnowledge}
                  onNavigate={close}
                />
              )}
            </TabsContent>
          </Tabs>
        </Box>
      </SheetContent>
    </Sheet>
  );
}
