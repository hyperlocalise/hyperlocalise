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
import { ContentEditorDetailsAgentSection } from "@/components/content-editor/intelligence/content-editor-details-section-views";
import { ContentEditorFindContextButton } from "@/components/content-editor/intelligence/content-editor-find-context-button";
import type { ContentEditorIntelligencePanelProps } from "@/components/content-editor/intelligence/content-editor-intelligence-panel";

import { ContentEditorDetailsToolView } from "./content-editor-details-tool-view";

/** Code context, with the button that looks it up, as the Details panel's header has it. */
function ContentEditorAgentWithFindContext(props: ContentEditorIntelligencePanelProps) {
  const { onFindContext } = props;
  return (
    <>
      {onFindContext ? (
        <ContentEditorFindContextButton
          isLookingUpContext={props.isLookingUpContext}
          isRefreshMode={
            props.intelligence.agentContext !== undefined && Boolean(props.onRefreshContext)
          }
          canLookupFreshContext={props.canLookupFreshContext}
          canTriggerFindContext={props.canTriggerFindContext}
          onFindContext={onFindContext}
          onRefreshContext={props.onRefreshContext}
          className="mb-2 w-full justify-center"
        />
      ) : null}
      <ContentEditorDetailsAgentSection {...props} />
    </>
  );
}

export default function ContentEditorAgentView() {
  return <ContentEditorDetailsToolView section={ContentEditorAgentWithFindContext} />;
}
