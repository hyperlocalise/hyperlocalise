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
import { CopyIcon, HeadsetIcon, MinusCircleIcon, TextTIcon } from "@phosphor-icons/react";
import { GlossariesIcon, GuidelineIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { useEffect, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { FormattedMessage, useIntl } from "react-intl";

import type { InboxCurrentUser } from "@/packages/inbox/following-conversations/conversation";
import {
  ChatDockBridge,
  ChatDockFooterControls,
  ChatDockPanelHost,
} from "@/components/app-shell/chat-dock/chat-dock";
import { FooterLabel } from "@/components/app-shell/footer-label";
import { ChatDockErrorBoundary } from "@/components/app-shell/chat-dock/chat-dock-error-boundary";
import { AiCreditFooterControl } from "@/components/billing/plan-usage-summary";
import {
  getCatGlossaryGuidanceServerSnapshot,
  getCatGlossaryGuidanceStatus,
  requestCatGlossaryGuidance,
  subscribeCatGlossaryGuidance,
} from "@/packages/content-editor/using-glossaries/glossary-guidance-event";
import {
  getCatIssueGuidanceServerSnapshot,
  getCatIssueGuidanceStatus,
  requestCatIssueGuidance,
  subscribeCatIssueGuidance,
} from "@/packages/content-editor/linking-queries/queries-panel-status";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import { SUPPORT_EMAIL } from "@/lib/support-contact";

import { WorkspaceWhatsNew } from "./whats-new/workspace-whats-new";
import { appShellFooterMessages } from "./app-shell-footer.messages";

const ContentEditorStyleGuideSheet = dynamic(
  () =>
    import("@/components/content-editor/style-guide/content-editor-style-guide-sheet").then(
      (module) => ({
        default: module.ContentEditorStyleGuideSheet,
      }),
    ),
  { ssr: false },
);

const ContentEditorGuidelineSheet = dynamic(
  () =>
    import("@/components/content-editor/guideline/content-editor-guideline-sheet").then(
      (module) => ({
        default: module.ContentEditorGuidelineSheet,
      }),
    ),
  { ssr: false },
);

export function AppShellFooter({
  organizationSlug,
  projectId = null,
  showPlan,
  showGlossaryGuidance = false,
  showIssueGuidance = false,
  showStyleGuide = false,
  showGuideline = false,
  canWriteProjects = false,
  canManageGuidelines = false,
  currentUser,
}: {
  organizationSlug: string;
  projectId?: string | null;
  showPlan: boolean;
  showGlossaryGuidance?: boolean;
  showIssueGuidance?: boolean;
  showStyleGuide?: boolean;
  showGuideline?: boolean;
  canWriteProjects?: boolean;
  canManageGuidelines?: boolean;
  currentUser?: InboxCurrentUser;
}) {
  const intl = useIntl();
  const showChatDock = Boolean(organizationSlug && currentUser);
  const [styleGuideOpen, setStyleGuideOpen] = useState(false);
  const [styleGuideMounted, setStyleGuideMounted] = useState(false);
  const [guidelineOpen, setGuidelineOpen] = useState(false);
  const [guidelineMounted, setGuidelineMounted] = useState(false);
  const canShowGuideline = showGuideline && Boolean(projectId);
  const canShowStyleGuide = showStyleGuide && Boolean(projectId) && !canShowGuideline;

  useEffect(() => {
    if (!canShowStyleGuide) {
      setStyleGuideOpen(false);
      setStyleGuideMounted(false);
    }
  }, [canShowStyleGuide]);

  useEffect(() => {
    if (!canShowGuideline) {
      setGuidelineOpen(false);
      setGuidelineMounted(false);
    }
  }, [canShowGuideline]);

  const glossaryGuidanceStatus = useSyncExternalStore(
    subscribeCatGlossaryGuidance,
    getCatGlossaryGuidanceStatus,
    getCatGlossaryGuidanceServerSnapshot,
  );
  const issueGuidanceStatus = useSyncExternalStore(
    subscribeCatIssueGuidance,
    getCatIssueGuidanceStatus,
    getCatIssueGuidanceServerSnapshot,
  );

  return (
    <footer className="fixed inset-x-0 bottom-0 z-docked flex flex-col bg-sidebar">
      {showChatDock ? <ChatDockBridge organizationSlug={organizationSlug} /> : null}
      {showChatDock && currentUser ? (
        <ChatDockErrorBoundary organizationSlug={organizationSlug}>
          <ChatDockPanelHost organizationSlug={organizationSlug} currentUser={currentUser} />
        </ChatDockErrorBoundary>
      ) : null}

      <div className="h-(--app-shell-plan-footer-height) shrink-0">
        <Box
          display="flex"
          height="full"
          width="full"
          alignY="center"
          paddingStart="2u"
          paddingEnd="1.5u"
        >
          <Columns spacing="1u" alignY="center" align={showPlan ? "spaceBetween" : "end"}>
            {showPlan ? (
              <Column width="content">
                <AiCreditFooterControl organizationSlug={organizationSlug} />
              </Column>
            ) : null}
            <Box minWidth="0">
              <Row spacing="0.5u" alignY="center" alignX="end">
                {canShowGuideline && projectId ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="compact"
                    onClick={() => {
                      setGuidelineMounted(true);
                      setGuidelineOpen(true);
                    }}
                    aria-label={intl.formatMessage(appShellFooterMessages.guidelineAriaLabel)}
                  >
                    <GuidelineIcon data-icon="inline-start" />
                    <FooterLabel hideBelow="large">
                      <FormattedMessage {...appShellFooterMessages.guidelineLabel} />
                    </FooterLabel>
                  </Button>
                ) : null}
                {canShowStyleGuide && projectId ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="compact"
                    onClick={() => {
                      setStyleGuideMounted(true);
                      setStyleGuideOpen(true);
                    }}
                    aria-label={intl.formatMessage(appShellFooterMessages.styleGuideAriaLabel)}
                  >
                    <TextTIcon data-icon="inline-start" />
                    <FooterLabel hideBelow="large">
                      <FormattedMessage {...appShellFooterMessages.styleGuideLabel} />
                    </FooterLabel>
                  </Button>
                ) : null}
                {showGlossaryGuidance ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="compact"
                    onClick={requestCatGlossaryGuidance}
                    aria-busy={glossaryGuidanceStatus.isLoading}
                  >
                    <GlossariesIcon data-icon="inline-start" />
                    <FooterLabel hideBelow="large">
                      <FormattedMessage {...appShellFooterMessages.glossaryGuidanceLabel} />
                    </FooterLabel>
                    {glossaryGuidanceStatus.isLoading ? (
                      <Spinner
                        size="sm"
                        tone="subtle"
                        aria-label={intl.formatMessage(
                          appShellFooterMessages.glossaryGuidanceLoading,
                        )}
                      />
                    ) : (
                      <>
                        {glossaryGuidanceStatus.matchCount > 0 ? (
                          <Badge
                            data-glossary-guidance-match-count
                            intent="warning"
                            appearance="muted"
                            numeric="tabular"
                          >
                            <Text tagName="span" size="inherit" aria-hidden="true">
                              {glossaryGuidanceStatus.matchCount}
                            </Text>
                            <VisuallyHidden>
                              <FormattedMessage
                                {...appShellFooterMessages.glossaryGuidanceMatchCount}
                                values={{ count: glossaryGuidanceStatus.matchCount }}
                              />
                            </VisuallyHidden>
                          </Badge>
                        ) : null}
                        {glossaryGuidanceStatus.notRecommendedCount > 0 ? (
                          <Badge
                            data-glossary-guidance-not-recommended-count
                            intent="destructive"
                            appearance="muted"
                            numeric="tabular"
                          >
                            <MinusCircleIcon className="size-3.5" aria-hidden="true" />
                            <Text tagName="span" size="inherit" aria-hidden="true">
                              {glossaryGuidanceStatus.notRecommendedCount}
                            </Text>
                            <VisuallyHidden>
                              <FormattedMessage
                                {...appShellFooterMessages.glossaryGuidanceNotRecommendedCount}
                                values={{ count: glossaryGuidanceStatus.notRecommendedCount }}
                              />
                            </VisuallyHidden>
                          </Badge>
                        ) : null}
                      </>
                    )}
                  </Button>
                ) : null}
                {showIssueGuidance && issueGuidanceStatus.available ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="compact"
                    onClick={requestCatIssueGuidance}
                    aria-label={intl.formatMessage(
                      issueGuidanceStatus.openIssueCount > 0
                        ? appShellFooterMessages.issueGuidanceAvailableAriaLabel
                        : appShellFooterMessages.issueGuidanceAriaLabel,
                      issueGuidanceStatus.openIssueCount > 0
                        ? { count: issueGuidanceStatus.openIssueCount }
                        : undefined,
                    )}
                  >
                    <CopyIcon data-icon="inline-start" />
                    <FooterLabel hideBelow="large">
                      <FormattedMessage {...appShellFooterMessages.issueGuidanceLabel} />
                    </FooterLabel>
                    {issueGuidanceStatus.openIssueCount > 0 ? (
                      <Text
                        tagName="span"
                        numeric="tabular"
                        size="xsmall"
                        weight="medium"
                        tone="critical"
                      >
                        {/* The space keeps "Queries" and the count two words. */}
                        {` ${issueGuidanceStatus.openIssueCount}`}
                      </Text>
                    ) : null}
                  </Button>
                ) : null}
                {showChatDock ? (
                  <ChatDockFooterControls organizationSlug={organizationSlug} />
                ) : null}
                {organizationSlug ? (
                  <WorkspaceWhatsNew organizationSlug={organizationSlug} />
                ) : null}
                <Button
                  variant="quiet"
                  size="compact"

                  render={<a href={`mailto:${SUPPORT_EMAIL}`} />}
                  aria-label={intl.formatMessage(appShellFooterMessages.emailSupportAriaLabel)}
                >
                  <HeadsetIcon data-icon="inline-start" />
                  <FooterLabel hideBelow="small">
                    <FormattedMessage {...appShellFooterMessages.supportLabel} />
                  </FooterLabel>
                </Button>
              </Row>
            </Box>
          </Columns>
        </Box>
      </div>
      {canShowGuideline && projectId && guidelineMounted ? (
        <ContentEditorGuidelineSheet
          organizationSlug={organizationSlug}
          projectId={projectId}
          open={guidelineOpen}
          onOpenChange={setGuidelineOpen}
          canWriteProjects={canWriteProjects}
          canManageGuidelines={canManageGuidelines}
        />
      ) : null}
      {canShowStyleGuide && projectId && styleGuideMounted ? (
        <ContentEditorStyleGuideSheet
          organizationSlug={organizationSlug}
          projectId={projectId}
          open={styleGuideOpen}
          onOpenChange={setStyleGuideOpen}
          canWriteProjects={canWriteProjects}
        />
      ) : null}
    </footer>
  );
}
