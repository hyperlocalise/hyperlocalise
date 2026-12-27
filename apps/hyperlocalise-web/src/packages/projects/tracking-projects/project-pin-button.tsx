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
import { useEffect, useRef } from "react";
import { PushPinIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { projectPinButtonMessages as messages } from "./project-pin-button.messages";

/** How the projects of a list are pinned. */
export type ProjectPinning = {
  /** The project pinned or unpinned last. Its button keeps the focus while its row moves. */
  lastPinnedId: string | null;
  onPin: (project: { id: string }, isPinned: boolean) => void;
};

/** Keeps a project at the top of the person's own list, or lets it go. */
export function ProjectPinButton({
  project,
  pinning,
}: {
  project: { id: string; name: string; isPinned?: boolean };
  pinning: ProjectPinning;
}) {
  const intl = useIntl();
  const button = useRef<HTMLButtonElement>(null);
  const isPinned = project.isPinned === true;
  const wasPinnedLast = pinning.lastPinnedId === project.id;

  // The row moves to another group, which takes the button that was pressed off the page.
  useEffect(() => {
    if (wasPinnedLast && document.activeElement === document.body) {
      button.current?.focus({ preventScroll: true });
    }
  }, [isPinned, wasPinnedLast]);

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            ref={button}
            type="button"
            size="icon-xs"
            variant="quiet"
            aria-label={intl.formatMessage(messages.pinProject, { projectName: project.name })}
            aria-pressed={isPinned}
            onClick={() => pinning.onPin(project, !isPinned)}
          >
            <PushPinIcon weight={isPinned ? "fill" : "regular"} />
          </Button>
        }
      />
      <TooltipContent side="bottom" align="center">
        {intl.formatMessage(isPinned ? messages.unpin : messages.pinToTop)}
      </TooltipContent>
    </Tooltip>
  );
}
