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
import { CommentIcon } from "@/components/ui/app-icons";
import { Box } from "@/components/ui/layout/box";
import type { ReactNode } from "react";
import { isComposing } from "@ui-sdk/core";
import { observer } from "mobx-react-lite";
import {
  ArrowClockwiseIcon,
  ArrowCounterClockwiseIcon,
  EraserIcon,
  ScribbleIcon,
  SelectionBackgroundIcon,
  TextTIcon,
} from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import {
  IMAGE_EDIT_BRUSH_SIZES,
  type ContentEditorImageEditStore,
  type ImageEditBrushSize,
  type ImageEditTool,
} from "./image-edit-store";
import { imageEditMessages as messages } from "./image-edit.messages";
import { generateImageActionMessages } from "./image-edit.messages";

const BRUSH_LABELS = {
  small: messages.brushSmall,
  medium: messages.brushMedium,
  large: messages.brushLarge,
} as const;

function ActionButton({
  icon,
  label,
  hint,
  disabled,
  ariaLabel,
  width,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint?: string;
  disabled?: boolean;
  ariaLabel?: string;
  width: "full" | "shrink";
  onClick: () => void;
}) {
  const button = (
    <Button
      size="sm"
      variant="ghost"
      width={width}
      align="start"
      disabled={disabled}
      focusableWhenDisabled={Boolean(hint)}
      aria-label={ariaLabel}
      onClick={onClick}
    >
      {icon}
      {label}
    </Button>
  );
  if (!hint) return button;
  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The hyperlocalisation actions under one locale's image: regenerate it,
 * review its copy, or make a targeted AI edit — Markup, Comment, Remove BG
 * and Erase. While Markup, Comment or Erase is drawn on the image, the panel
 * holds that tool's instruction, undo, cancel and apply instead. `grid` fits
 * under a gallery card; `toolbar` is one row over a large image.
 */
export const ContentEditorImageEditActions = observer(function ContentEditorImageEditActions({
  store,
  segmentId,
  locale,
  language,
  hasImage,
  busy,
  onGenerate,
  onEditCopy,
  canEdit: editable,
  onRemoveBackground,
  onApply,
  layout = "grid",
}: {
  store: ContentEditorImageEditStore;
  segmentId: string;
  locale: string;
  language: string;
  hasImage: boolean;
  /** A generation or edit is running, or the image is still loading. */
  busy: boolean;
  onGenerate?: () => void;
  onEditCopy?: () => void;
  /** The image can be edited with AI. */
  canEdit: boolean;
  onRemoveBackground?: () => void;
  onApply?: () => void;
  layout?: "grid" | "toolbar";
}) {
  const intl = useIntl();
  const drawingTool = store.toolFor(segmentId, locale);

  if (drawingTool) {
    return (
      <DrawingBar
        store={store}
        tool={drawingTool}
        busy={busy}
        layout={layout}
        onApply={() => onApply?.()}
      />
    );
  }

  const canEdit = editable && hasImage;
  const begin = (tool: ImageEditTool) => store.begin({ segmentId, locale }, tool);

  if (!onGenerate && !onEditCopy && !canEdit) return null;

  return (
    <div
      role="group"
      aria-label={intl.formatMessage(messages.actions, { language })}
      className={cn(
        "gap-0.5",
        layout === "grid"
          ? "grid grid-cols-2 rounded-xl border border-border-faint p-1"
          : "flex flex-wrap items-center",
      )}
    >
      {onGenerate ? (
        <ActionButton
          width={layout === "grid" ? "full" : "shrink"}
          icon={
            hasImage ? (
              <ArrowClockwiseIcon data-icon="inline-start" aria-hidden />
            ) : (
              // oxlint-disable-next-line hyperlocalise/ai-button-cost -- The workspace and the gallery show the cost above these buttons.
              <UnicornIcon data-icon="inline-start" aria-hidden />
            )
          }
          label={intl.formatMessage(
            hasImage
              ? generateImageActionMessages.regenerate
              : generateImageActionMessages.generate,
          )}
          ariaLabel={intl.formatMessage(
            hasImage
              ? generateImageActionMessages.regenerateAria
              : generateImageActionMessages.generateAria,
            {
              language,
            },
          )}
          disabled={busy}
          onClick={onGenerate}
        />
      ) : null}
      {onEditCopy ? (
        <ActionButton
          width={layout === "grid" ? "full" : "shrink"}
          icon={<TextTIcon data-icon="inline-start" aria-hidden />}
          label={intl.formatMessage(messages.editCopy)}
          ariaLabel={intl.formatMessage(messages.editCopyAria, { language })}
          onClick={onEditCopy}
        />
      ) : null}
      {canEdit ? (
        <>
          <ActionButton
            width={layout === "grid" ? "full" : "shrink"}
            icon={<ScribbleIcon data-icon="inline-start" aria-hidden />}
            label={intl.formatMessage(messages.markup)}
            hint={intl.formatMessage(messages.markupHint)}
            disabled={busy}
            onClick={() => begin("markup")}
          />
          <ActionButton
            width={layout === "grid" ? "full" : "shrink"}
            icon={<CommentIcon data-icon="inline-start" aria-hidden />}
            label={intl.formatMessage(messages.comment)}
            hint={intl.formatMessage(messages.commentHint)}
            disabled={busy}
            onClick={() => begin("comment")}
          />
          <ActionButton
            width={layout === "grid" ? "full" : "shrink"}
            icon={<SelectionBackgroundIcon data-icon="inline-start" aria-hidden />}
            label={intl.formatMessage(messages.removeBackground)}
            hint={intl.formatMessage(messages.removeBackgroundHint)}
            disabled={busy}
            onClick={() => onRemoveBackground?.()}
          />
          <ActionButton
            width={layout === "grid" ? "full" : "shrink"}
            icon={<EraserIcon data-icon="inline-start" aria-hidden />}
            label={intl.formatMessage(messages.erase)}
            hint={intl.formatMessage(messages.eraseHint)}
            disabled={busy}
            onClick={() => begin("erase")}
          />
        </>
      ) : null}
    </div>
  );
});

const DrawingBar = observer(function DrawingBar({
  store,
  tool,
  busy,
  layout,
  onApply,
}: {
  store: ContentEditorImageEditStore;
  tool: ImageEditTool;
  busy: boolean;
  layout: "grid" | "toolbar";
  onApply: () => void;
}) {
  const intl = useIntl();
  const apply = () => {
    if (store.canApply && !busy) onApply();
  };

  return (
    <div
      className={cn(
        "flex gap-2",
        layout === "grid"
          ? "flex-col rounded-xl border border-primary/60 p-2"
          : "min-w-0 flex-1 flex-wrap items-center",
      )}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !isComposing(event)) store.cancel();
      }}
    >
      {tool === "comment" ? (
        <Box
          tagName="p"
          flexSize={layout === "toolbar" ? "grow" : undefined}
          paddingX="0.5u"
          textSize="xsmall"
          textTone="subtle"
        >
          {intl.formatMessage(store.pins.length ? messages.pinMore : messages.clickToPin)}
        </Box>
      ) : (
        <>
          <input
            autoFocus
            value={store.instruction}
            onChange={(event) => store.setInstruction(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !isComposing(event)) apply();
            }}
            placeholder={intl.formatMessage(
              tool === "erase"
                ? messages.eraseInstruction
                : store.strokes.length
                  ? messages.describeChange
                  : messages.drawWhere,
            )}
            aria-label={intl.formatMessage(
              tool === "erase" ? messages.eraseInstruction : messages.describeChange,
            )}
            className={cn(
              "h-8 rounded-lg border bg-background px-2 text-xs outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              layout === "grid" ? "w-full" : "min-w-48 flex-1",
            )}
          />
          <SegmentedControl
            aria-label={intl.formatMessage(messages.brushSize)}
            size="compact"
            value={store.brush}
            onValueChange={(size) => store.setBrush(size)}
          >
            {(Object.keys(IMAGE_EDIT_BRUSH_SIZES) as ImageEditBrushSize[]).map((size) => (
              <SegmentedControlItem
                key={size}
                value={size}
                aria-label={intl.formatMessage(BRUSH_LABELS[size])}
              >
                <span
                  className="rounded-full bg-foreground"
                  style={{
                    width: IMAGE_EDIT_BRUSH_SIZES[size] * 160,
                    height: IMAGE_EDIT_BRUSH_SIZES[size] * 160,
                  }}
                />
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
        </>
      )}
      <Box
        display="flex"
        alignX="end"
        alignY="center"
        spacing="0.5u"
        pushToEnd={layout === "toolbar"}
      >
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={intl.formatMessage(messages.undo)}
          disabled={!store.canUndo}
          onClick={() => store.undo()}
        >
          <ArrowCounterClockwiseIcon aria-hidden />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => store.cancel()}>
          {intl.formatMessage(messages.cancel)}
        </Button>
        <Button size="sm" disabled={!store.canApply || busy} onClick={apply}>
          {intl.formatMessage(tool === "erase" ? messages.applyErase : messages.apply)}
        </Button>
      </Box>
    </div>
  );
});
