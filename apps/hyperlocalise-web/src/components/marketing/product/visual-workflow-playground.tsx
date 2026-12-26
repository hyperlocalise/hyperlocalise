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
import dynamic from "next/dynamic";
import { FormattedMessage } from "react-intl";

import { visualWorkflowCampaignPagesDraft } from "@/lib/visual-workflows/fixtures/campaign-pages-draft";
import { Text } from "@/components/ui/typography";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";

import { visualWorkflowPlaygroundMessages } from "./visual-workflow-playground.messages";

export function VisualWorkflowPlaygroundLoadingShell() {
  return (
    <div
      aria-hidden
      className="h-[min(36rem,70svh)] min-h-[28rem] min-w-0 overflow-hidden rounded-xl border border-border bg-muted-faint"
    />
  );
}

const VisualWorkflowEditor = dynamic(
  () =>
    import("@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/visual-workflow-editor/visual-workflow-editor").then(
      (module) => module.VisualWorkflowEditor,
    ),
  {
    loading: VisualWorkflowPlaygroundLoadingShell,
    ssr: false,
  },
);

/** The app shells mount this for signed-in pages. Here the editor stands alone. */
const ShortcutHost = dynamic(
  () => import("@/components/ui/shortcuts/shortcut-host").then((module) => module.ShortcutHost),
  { ssr: false },
);

export function VisualWorkflowPlayground() {
  return (
    <div className="space-y-10">
      <Box display="flex" flexDirection="column" spacing="3u" maxWidth="form">
        <Rows spacing="2.5u">
          <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">
            <FormattedMessage {...visualWorkflowPlaygroundMessages.sectionEyebrow} />
          </p>
          <h3 className="font-heading text-3xl font-semibold leading-tight tracking-normal text-balance sm:text-4xl">
            <FormattedMessage {...visualWorkflowPlaygroundMessages.sectionHeadline} />
          </h3>
        </Rows>
        <Text lineHeight="loose" size="large" tone="subtle">
          <FormattedMessage {...visualWorkflowPlaygroundMessages.sectionDescription} />
        </Text>
      </Box>

      <div className="flex h-[min(36rem,70svh)] min-h-[28rem] min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-floating">
        <ShortcutHost />
        <VisualWorkflowEditor
          initialName={visualWorkflowCampaignPagesDraft.name}
          initialNodes={visualWorkflowCampaignPagesDraft.nodes}
          initialEdges={visualWorkflowCampaignPagesDraft.edges}
          sampleDraft={visualWorkflowCampaignPagesDraft}
          previewMode
          playgroundMode
        />
      </div>
    </div>
  );
}
