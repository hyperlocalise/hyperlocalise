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
import { PlusIcon } from "@phosphor-icons/react";
import type { MouseEvent } from "react";

import { Button } from "@/components/ui/button";

export function VisualWorkflowQuickAddButton({
  label,
  handleId,
  onAdd,
}: {
  label: string;
  handleId?: string;
  onAdd: (handleId?: string) => void;
}) {
  return (
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- keeps a press from moving the canvas
    <span className="nodrag nopan pointer-events-auto z-10 inline-flex">
      <Button
        variant="floating"
        shape="pill"
        size="icon-2xs"
        data-visual-workflow-add=""
        data-visual-workflow-add-handle={handleId ?? ""}
        aria-label={label}
        onClick={(event: MouseEvent<HTMLButtonElement>) => {
          event.stopPropagation();
          onAdd(handleId);
        }}
      >
        <PlusIcon className="size-3" />
      </Button>
    </span>
  );
}
