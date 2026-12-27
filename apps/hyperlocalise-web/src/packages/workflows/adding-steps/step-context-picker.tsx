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
import { isComposing } from "@ui-sdk/core";
import { useIntl } from "react-intl";
import { createPortal } from "react-dom";

import type { VisualCatalogType } from "@/lib/visual-workflows/schema/types";
import type { VisualWorkflowAddIntent } from "@/lib/visual-workflows/editor/visual-workflow-add-from";

import { addingStepsMessages as messages } from "./adding-steps.messages";
import { StepPicker } from "./step-picker";

const PICKER_WIDTH = 320;
const PICKER_HEIGHT = 420;

export type StepContextPickerState = {
  client: { x: number; y: number };
  intent: VisualWorkflowAddIntent;
  allowedTypes?: readonly VisualCatalogType[];
};

export function StepContextPicker({
  state,
  hasTrigger,
  missesTms,
  onPick,
  onClose,
}: {
  state: StepContextPickerState;
  hasTrigger: boolean;
  /** No external TMS is connected, so its steps say that they need one. */
  missesTms?: boolean;
  onPick: (type: VisualCatalogType, intent: VisualWorkflowAddIntent) => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const panelRef = useRef<HTMLDivElement>(null);
  const left = Math.max(
    8,
    Math.min(
      state.client.x,
      (typeof window === "undefined" ? 0 : window.innerWidth) - PICKER_WIDTH - 8,
    ),
  );
  const top = Math.max(
    8,
    Math.min(
      state.client.y,
      (typeof window === "undefined" ? 0 : window.innerHeight) - PICKER_HEIGHT - 8,
    ),
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !isComposing(event)) {
        onClose();
      }
    }
    function onPointer(event: PointerEvent) {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        onClose();
      }
    }
    // Capture phase: the canvas pane stops pointer events from bubbling (pan and zoom),
    // so a bubbling listener never hears a click on the empty canvas.
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, [onClose]);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={intl.formatMessage(messages.addStepDialog)}
      className="fixed z-popover flex max-h-[min(26rem,70vh)] w-80 flex-col overflow-hidden rounded-xl border border-border bg-background shadow-floating"
      style={{ left, top, width: PICKER_WIDTH, height: PICKER_HEIGHT }}
    >
      <StepPicker
        disableTriggers={hasTrigger || Boolean(state.intent.from || state.intent.spliceEdgeId)}
        allowedTypes={state.allowedTypes}
        missesTms={missesTms}
        heading={messages.contextPickerTitle}
        autoFocusSearch
        onPick={(type) => onPick(type, state.intent)}
      />
    </div>,
    document.body,
  );
}
