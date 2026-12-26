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
import { useState, type ReactElement, type ReactNode } from "react";
import { CaretRightIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { LoadError } from "@/components/ui/load-error";
import { GuidelineSourceSummary } from "@/packages/guidelines/linking-notion-pages/guideline-source-summary";
import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LanguageList } from "@/components/ui/language";
import { cn } from "@/lib/primitives/cn";

import { contentEditorGuidelinePanelMessages as messages } from "./guideline-panel.messages";

import type { GuidelineSource } from "@/packages/guidelines/linking-notion-pages/guideline-source";

/** A guideline of the project, as the panel shows it. */
export interface ProjectGuideline {
  id: string;
  title: string;
  /** Empty when it is for every language. */
  locales: string[];
  /** Always given to the AI, not only when it fits the text. */
  mandatory: boolean;
  status: "processing" | "ready" | "failed";
  source: GuidelineSource | null;
}

/** Reading something the panel shows. */
export interface GuidanceState {
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
}

export type GuidelineLinkRenderer = (
  documentId: string,
  link: { className: string; children: ReactNode },
) => ReactNode;

export type GuidelineTextRenderer = (documentId: string, row: { isOpen: boolean }) => ReactNode;

type GuidelineTab = "style-guide" | "guideline";

function isGuidelineTab(value: unknown): value is GuidelineTab {
  return value === "style-guide" || value === "guideline";
}

function GuidelineTabBody({ children }: { children: ReactNode }) {
  return (
    <Box
      display="flex"
      flexDirection="column"
      flexSize="grow"
      minHeight="0"
      overflow="hidden"
      border="top"
    >
      {children}
    </Box>
  );
}

function GuidelineEmpty({ emptyMessage, action }: { emptyMessage: string; action: ReactNode }) {
  return (
    <GuidelineTabBody>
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
    </GuidelineTabBody>
  );
}

function GuidelineError({ action, onRetry }: { action: ReactNode; onRetry: () => void }) {
  return (
    <GuidelineTabBody>
      <LoadError
        frame="none"
        title={<FormattedMessage {...messages.loadError} />}
        onRetry={onRetry}
        actions={action}
      />
    </GuidelineTabBody>
  );
}

function GuidelineLoading() {
  return (
    <GuidelineTabBody>
      <Box padding="2u" display="flex" flexDirection="column" spacing="1.5u" aria-busy="true">
        <VisuallyHidden>
          <FormattedMessage {...messages.loading} />
        </VisuallyHidden>
        <Skeleton height={4} width="2/5" />
        <Skeleton height={4} width="full" />
        <Skeleton height={4} width="11/12" />
        <Skeleton height={4} width="3/4" />
      </Box>
    </GuidelineTabBody>
  );
}

function GuidelineStatusBadge({ status }: { status: ProjectGuideline["status"] }) {
  if (status === "ready") {
    return null;
  }
  if (status === "failed") {
    return (
      <StatusBadge status="failed">
        <FormattedMessage {...messages.failed} />
      </StatusBadge>
    );
  }
  return (
    <StatusBadge status="running">
      <FormattedMessage {...messages.processing} />
    </StatusBadge>
  );
}

/**
 * One guideline. The title links to the document page for people who
 * manage guidelines; the caret expands the extracted text translators and agents see.
 */
function GuidelineDocumentRow({
  document,
  renderDocumentText,
  renderDocumentLink,
  defaultOpen,
}: {
  document: ProjectGuideline;
  renderDocumentText: GuidelineTextRenderer;
  renderDocumentLink?: GuidelineLinkRenderer;
  defaultOpen: boolean;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(defaultOpen);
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
            {renderDocumentLink ? (
              renderDocumentLink(document.id, {
                className:
                  "block truncate text-sm font-medium text-foreground underline-offset-4 hover:underline",
                children: document.title,
              })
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
              <Text tagName="span" size="xsmall" tone="subtle">
                <LanguageList
                  locales={document.locales}
                  empty={intl.formatMessage(messages.allLocales)}
                />
              </Text>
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
            {renderDocumentText(document.id, { isOpen: open })}
          </Box>
        </CollapsibleContent>
      </Collapsible>
    </Box>
  );
}

function GuidelineDocumentList({
  documents,
  renderDocumentText,
  renderDocumentLink,
  emptyMessage,
  action,
}: {
  documents: readonly ProjectGuideline[];
  renderDocumentText: GuidelineTextRenderer;
  renderDocumentLink?: GuidelineLinkRenderer;
  emptyMessage: string;
  action: ReactNode;
}) {
  if (documents.length === 0) {
    return <GuidelineEmpty emptyMessage={emptyMessage} action={action} />;
  }

  return (
    <GuidelineTabBody>
      <ScrollArea overscroll="contain" height="fill">
        <List variant="divided">
          {documents.map((document) => (
            <GuidelineDocumentRow
              key={document.id}
              document={document}
              renderDocumentText={renderDocumentText}
              renderDocumentLink={renderDocumentLink}
              defaultOpen={documents.length === 1}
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
    </GuidelineTabBody>
  );
}

/** The text of one guideline, once its row is open. */
export function GuidelineText({
  state,
}: {
  state: GuidanceState & { content: string | null | undefined };
}) {
  return (
    <>
      {state.isPending ? (
        <Rows spacing="1.5u" aria-busy="true">
          <VisuallyHidden>
            <FormattedMessage {...messages.loading} />
          </VisuallyHidden>
          <Skeleton height={4} width="2/5" />
          <Skeleton height={4} width="full" />
          <Skeleton height={4} width="11/12" />
        </Rows>
      ) : null}
      {state.isError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadError} />}
          onRetry={() => state.refetch()}
        />
      ) : null}
      {state.content != null && !state.content.trim() ? (
        <Text size="small" wrapStyle="pretty" tone="subtle">
          <FormattedMessage {...messages.previewUnavailable} />
        </Text>
      ) : null}
      {state.content?.trim() ? (
        <MarkdownPreview value={state.content} variant="minimal" className="bg-transparent" />
      ) : null}
    </>
  );
}

/** The style guide and the guidelines of a project, to read beside the translation. */
export function GuidelinePanel({
  isRefreshing,
  styleGuide,
  documents,
  styleGuideLink,
  guidelinesLink,
  renderDocumentLink,
  renderDocumentText,
}: {
  /** The panel shows what it has while it reads again. */
  isRefreshing: boolean;
  styleGuide: GuidanceState & { content: string };
  documents: GuidanceState & { items: readonly ProjectGuideline[] };
  /** A link to where the style guide is edited, for people who can. */
  styleGuideLink?: ReactElement;
  /** A link to the project's guidelines, for people who manage them. */
  guidelinesLink?: ReactElement;
  /** A link to the page of one guideline, for people who manage them. */
  renderDocumentLink?: GuidelineLinkRenderer;
  /** The text of one guideline, which the app loads. See `GuidelineText`. */
  renderDocumentText: GuidelineTextRenderer;
}) {
  const intl = useIntl();
  const [tab, setTab] = useState<GuidelineTab>("guideline");

  const linkButton = (link: ReactElement | undefined, label: MessageDescriptor, isMain = false) =>
    link ? (
      <Button variant={isMain ? "default" : "outline"} size="sm" render={link}>
        <FormattedMessage {...label} />
      </Button>
    ) : null;

  return (
    <Box display="flex" flexDirection="column" height="full" minHeight="0" aria-busy={isRefreshing}>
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
        <Box paddingX="2u" paddingY="1.5u">
          <TabsList width="fill">
            <TabsTrigger value="guideline">
              <FormattedMessage {...messages.tabGuideline} />
            </TabsTrigger>
            <TabsTrigger value="style-guide">
              <FormattedMessage {...messages.tabStyleGuide} />
            </TabsTrigger>
          </TabsList>
        </Box>

        <TabsContent value="style-guide" spacing="0">
          {styleGuide.isPending ? (
            <GuidelineLoading />
          ) : styleGuide.isError ? (
            <GuidelineError
              onRetry={styleGuide.refetch}
              action={linkButton(styleGuideLink, messages.editStyleGuide)}
            />
          ) : styleGuide.content.trim() ? (
            <GuidelineTabBody>
              <ScrollArea overscroll="contain" height="fill">
                <Box paddingX="2u" paddingY="2u">
                  <MarkdownPreview
                    value={styleGuide.content}
                    variant="minimal"
                    className="bg-transparent"
                  />
                </Box>
              </ScrollArea>
              {styleGuideLink ? (
                <Box
                  display="flex"
                  alignX="end"
                  border="top"
                  background="faint"
                  paddingX="2u"
                  paddingY="1.5u"
                >
                  {linkButton(styleGuideLink, messages.editStyleGuide)}
                </Box>
              ) : null}
            </GuidelineTabBody>
          ) : (
            <GuidelineEmpty
              emptyMessage={intl.formatMessage(messages.emptyStyleGuide)}
              action={linkButton(styleGuideLink, messages.editStyleGuide, true)}
            />
          )}
        </TabsContent>
        <TabsContent value="guideline" spacing="0">
          {documents.isPending ? (
            <GuidelineLoading />
          ) : documents.isError ? (
            <GuidelineError
              onRetry={documents.refetch}
              action={linkButton(guidelinesLink, messages.openKnowledge)}
            />
          ) : (
            <GuidelineDocumentList
              key={documents.items.map((document) => document.id).join("|")}
              documents={documents.items}
              renderDocumentText={renderDocumentText}
              renderDocumentLink={renderDocumentLink}
              emptyMessage={intl.formatMessage(messages.emptyGuideline)}
              action={linkButton(
                guidelinesLink,
                messages.openKnowledge,
                documents.items.length === 0,
              )}
            />
          )}
        </TabsContent>
      </Tabs>
    </Box>
  );
}
