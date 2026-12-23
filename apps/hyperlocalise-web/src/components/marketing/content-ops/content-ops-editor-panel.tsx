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
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { HeroFrameLoadingShell } from "@/components/marketing/hero-frame-mesh-stage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Title } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";

import {
  CONTENT_OPS_EDITOR_WORKSPACE_CLASSNAME,
  CONTENT_OPS_MOCK_INNER_CLASSNAME,
} from "./content-ops-mock-stage.constants";
import { contentOpsMockStageMessages } from "./content-ops-mock-stage.messages";

const ClientHeroFrame = dynamic(
  () => import("@/components/marketing/hero-frame").then((module) => module.HeroFrame),
  {
    loading: HeroFrameLoadingShell,
    ssr: false,
  },
);

type EditorSceneId = "file-content" | "glossary" | "issues" | "intelligence";

const EDITOR_SCENE_ORDER: EditorSceneId[] = ["file-content", "glossary", "issues", "intelligence"];

const SCENE_SEGMENT: Record<EditorSceneId, string> = {
  "file-content": "hero-title",
  glossary: "qa-warning",
  issues: "hero-cta",
  intelligence: "hero-title",
};

const SCENE_HOLD_MS = 3400;

function EditorIssuesOverlay() {
  const intl = useIntl();

  const issues = [
    {
      id: "web-2",
      identifier: "WEB-2",
      title: intl.formatMessage(contentOpsMockStageMessages.issueWeb2Title),
      detail: intl.formatMessage(contentOpsMockStageMessages.issueWeb2Detail),
      status: intl.formatMessage(contentOpsMockStageMessages.statusInProgress),
    },
    {
      id: "mob-1",
      identifier: "MOB-1",
      title: intl.formatMessage(contentOpsMockStageMessages.issueMob1Title),
      detail: intl.formatMessage(contentOpsMockStageMessages.issueMob1Detail),
      status: intl.formatMessage(contentOpsMockStageMessages.statusOpen),
    },
  ];

  return (
    <section
      aria-label={intl.formatMessage(contentOpsMockStageMessages.editorIssuesPanelTitle)}
      className="absolute inset-x-4 bottom-4 z-20 flex max-h-[16rem] flex-col overflow-hidden rounded-xl border border-border bg-background shadow-floating sm:inset-x-auto sm:end-4 sm:w-[24rem]"
    >
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-3">
        <Title
          tagName="h3"
          minWidth="0"
          flexSize="grow"
          lineClamp={1}
          size="xxsmall"
          weight="medium"
          tone="content"
        >
          <FormattedMessage {...contentOpsMockStageMessages.editorIssuesPanelTitle} />
        </Title>
        <Button
          type="button"
          variant="quiet"
          size="icon-compact"
          className="rounded-md"
          aria-hidden
          tabIndex={-1}
        >
          <XIcon className="size-3.5" />
        </Button>
      </header>
      <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
        {issues.map((issue) => (
          <li
            key={issue.id}
            className="rounded-lg border border-border-faint bg-muted-faint px-3 py-2.5"
          >
            <Row spacing="1u" alignX="spaceBetween" alignY="start">
              <span className="font-mono text-[10px] font-medium text-muted-foreground">
                {issue.identifier}
              </span>
              <span className="shrink-0 rounded-full bg-warning-muted px-2 py-0.5 text-[10px] font-medium text-warning">
                {issue.status}
              </span>
            </Row>
            <p className="mt-1 text-xs font-medium text-foreground">{issue.title}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{issue.detail}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ContentOpsEditorPanel({ pauseAutoplay = false }: { pauseAutoplay?: boolean }) {
  const [scene, setScene] = useState<EditorSceneId>("file-content");

  useEffect(() => {
    if (pauseAutoplay) {
      return;
    }

    const timer = window.setTimeout(() => {
      setScene((current) => {
        const index = EDITOR_SCENE_ORDER.indexOf(current);
        return EDITOR_SCENE_ORDER[(index + 1) % EDITOR_SCENE_ORDER.length]!;
      });
    }, SCENE_HOLD_MS);

    return () => window.clearTimeout(timer);
  }, [pauseAutoplay, scene]);

  return (
    <div className={cn(CONTENT_OPS_MOCK_INNER_CLASSNAME, "relative")}>
      <ClientHeroFrame
        key={scene}
        layout="contained"
        className="h-full min-h-0 flex-1 rounded-none border-0 shadow-none"
        initialSelectedSegmentId={SCENE_SEGMENT[scene]}
        workspaceClassName={CONTENT_OPS_EDITOR_WORKSPACE_CLASSNAME}
      />
      {scene === "issues" ? <EditorIssuesOverlay /> : null}
    </div>
  );
}
