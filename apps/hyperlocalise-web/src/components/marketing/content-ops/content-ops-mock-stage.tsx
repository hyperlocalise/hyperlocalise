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
import { createElement, useCallback, useEffect, useMemo, useState } from "react";
import {
  FileIcon,
  TranslateIcon,
  PauseIcon,
  PlayIcon,
  RocketLaunchIcon,
} from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Image from "next/image";
import { useIntl } from "react-intl";

import {
  BLUSH_MESH_GRADIENT_SRC,
  MeshStage,
  MIST_MESH_GRADIENT_SRC,
  ROSE_MESH_GRADIENT_SRC,
} from "@/components/marketing/hero-frame-mesh-stage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Row } from "@/components/ui/layout/row";

import {
  ContentOpsAgentTerminal,
  type ContentOpsTerminalScene,
} from "./content-ops-agent-terminal";
import { ContentOpsBrandPanel } from "./content-ops-brand-panel";
import { ContentOpsEditorPanel } from "./content-ops-editor-panel";
import { ContentOpsFlowPanel } from "./content-ops-flow-panel";
import { ContentOpsMockAppShell } from "./content-ops-mock-app-shell";
import { ContentOpsInboxPanel } from "./content-ops-inbox-panel";
import {
  contentOpsMockStageMessages,
  type ContentOpsMockTabId,
} from "./content-ops-mock-stage.messages";

const TAB_HOLD_MS = 9000;
const TAB_ORDER: ContentOpsMockTabId[] = ["triage", "campaign", "seo-blog", "brand", "editor"];

const MESH_BY_TAB: Record<ContentOpsMockTabId, { src: string; mix: string }> = {
  triage: { src: MIST_MESH_GRADIENT_SRC, mix: ROSE_MESH_GRADIENT_SRC },
  campaign: { src: MIST_MESH_GRADIENT_SRC, mix: BLUSH_MESH_GRADIENT_SRC },
  "seo-blog": { src: ROSE_MESH_GRADIENT_SRC, mix: MIST_MESH_GRADIENT_SRC },
  brand: { src: ROSE_MESH_GRADIENT_SRC, mix: BLUSH_MESH_GRADIENT_SRC },
  editor: { src: BLUSH_MESH_GRADIENT_SRC, mix: MIST_MESH_GRADIENT_SRC },
};

type TabConfig = {
  id: ContentOpsMockTabId;
  labelKey: keyof typeof contentOpsMockStageMessages;
};

const TABS: TabConfig[] = [
  { id: "triage", labelKey: "tabTriage" },
  { id: "campaign", labelKey: "tabCampaign" },
  { id: "seo-blog", labelKey: "tabSeoBlog" },
  { id: "brand", labelKey: "tabBrand" },
  { id: "editor", labelKey: "tabEditor" },
];

export function ContentOpsMockStage({
  className,
  priority = false,
}: {
  className?: string;
  priority?: boolean;
}) {
  const intl = useIntl();
  const shouldReduceMotion = useReducedMotion() ?? false;
  const [activeTab, setActiveTab] = useState<ContentOpsMockTabId>("triage");
  const [autoplayEnabled, setAutoplayEnabled] = useState(true);
  const [triageHighlightIndex, setTriageHighlightIndex] = useState(0);

  const campaignScene: ContentOpsTerminalScene = useMemo(
    () => ({
      id: "campaign",
      automationName: intl.formatMessage(contentOpsMockStageMessages.campaignAutomationName),
      triggerIcon: <RocketLaunchIcon className="size-3.5" />,
      triggerLabel: intl.formatMessage(contentOpsMockStageMessages.triggerGtmBrief),
      instructions: intl.formatMessage(contentOpsMockStageMessages.campaignInstructions),
      tools: [
        {
          icon: <FileIcon className="size-3.5" />,
          label: intl.formatMessage(contentOpsMockStageMessages.toolCms),
          description: intl.formatMessage(contentOpsMockStageMessages.toolCmsDescription),
        },
        {
          icon: <TranslateIcon className="size-3.5" />,
          label: intl.formatMessage(contentOpsMockStageMessages.toolTranslate),
          description: intl.formatMessage(contentOpsMockStageMessages.toolTranslateDescription),
        },
        {
          icon: (
            <Image
              src="/images/slack-logo.svg"
              alt=""
              width={14}
              height={14}
              className="size-3.5"
            />
          ),
          label: intl.formatMessage(contentOpsMockStageMessages.toolSlack),
          description: intl.formatMessage(contentOpsMockStageMessages.toolSlackGtmDescription),
        },
      ],
      steps: [
        intl.formatMessage(contentOpsMockStageMessages.stepGtm1),
        intl.formatMessage(contentOpsMockStageMessages.stepGtm2),
        intl.formatMessage(contentOpsMockStageMessages.stepGtm3),
        intl.formatMessage(contentOpsMockStageMessages.stepGtm4),
      ],
    }),
    [intl],
  );

  const handleTabSelect = useCallback((tabId: ContentOpsMockTabId) => {
    setAutoplayEnabled(false);
    setActiveTab(tabId);
    setTriageHighlightIndex(0);
  }, []);

  const handleAutoplayToggle = useCallback(() => {
    setAutoplayEnabled((enabled) => !enabled);
  }, []);

  useEffect(() => {
    if (!autoplayEnabled || shouldReduceMotion) {
      return;
    }

    const timer = window.setTimeout(() => {
      setActiveTab((current) => {
        const index = TAB_ORDER.indexOf(current);
        return TAB_ORDER[(index + 1) % TAB_ORDER.length]!;
      });
      setTriageHighlightIndex(0);
    }, TAB_HOLD_MS);

    return () => window.clearTimeout(timer);
  }, [activeTab, autoplayEnabled, shouldReduceMotion]);

  const pauseAutoplay = !autoplayEnabled || shouldReduceMotion;
  const activeMesh = MESH_BY_TAB[activeTab];

  useEffect(() => {
    if (activeTab !== "triage" || pauseAutoplay) {
      return;
    }

    const timer = window.setInterval(() => {
      setTriageHighlightIndex((step) => step + 1);
    }, 2600);

    return () => window.clearInterval(timer);
  }, [activeTab, pauseAutoplay]);

  return (
    <div className={cn("space-y-4", className)}>
      <Row spacing="1u" alignY="center" width="auto">
        <div className="-mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1">
          {TABS.map((tab) => (
            <Button
              key={tab.id}
              type="button"
              variant="pill"
              data-active={activeTab === tab.id ? "" : undefined}
              onClick={() => handleTabSelect(tab.id)}
              className="cursor-pointer px-4 duration-200 data-active:text-foreground data-active:shadow-resting"
            >
              {intl.formatMessage(contentOpsMockStageMessages[tab.labelKey])}
            </Button>
          ))}
        </div>
        <Button
          type="button"
          variant="pill"
          size="icon"
          onClick={handleAutoplayToggle}
          className="cursor-pointer"
          aria-label={intl.formatMessage(
            autoplayEnabled && !shouldReduceMotion
              ? contentOpsMockStageMessages.autoplayPause
              : contentOpsMockStageMessages.autoplayResume,
          )}
        >
          {createElement(autoplayEnabled && !shouldReduceMotion ? PauseIcon : PlayIcon, {
            className: "size-3.5",
          })}
        </Button>
      </Row>

      <MeshStage
        meshSrc={activeMesh.src}
        mixSrc={activeMesh.mix}
        priority={priority}
        layout="breakout"
        entranceAnimation="none"
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={shouldReduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
            className="w-full"
          >
            <ContentOpsMockAppShell activeTab={activeTab}>
              {activeTab === "triage" ? (
                <ContentOpsInboxPanel highlightedIndex={triageHighlightIndex % 3} />
              ) : null}
              {activeTab === "campaign" ? <ContentOpsAgentTerminal scene={campaignScene} /> : null}
              {activeTab === "seo-blog" ? (
                <ContentOpsFlowPanel pauseAutoplay={pauseAutoplay} />
              ) : null}
              {activeTab === "brand" ? <ContentOpsBrandPanel /> : null}
              {activeTab === "editor" ? (
                <ContentOpsEditorPanel pauseAutoplay={pauseAutoplay} />
              ) : null}
            </ContentOpsMockAppShell>
          </motion.div>
        </AnimatePresence>
      </MeshStage>
    </div>
  );
}
