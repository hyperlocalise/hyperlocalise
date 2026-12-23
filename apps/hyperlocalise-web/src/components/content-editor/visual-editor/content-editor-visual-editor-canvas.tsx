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
import {
  DesktopIcon,
  ArrowClockwiseIcon,
  DeviceMobileIcon,
  DeviceTabletIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/primitives/cn";

import { contentEditorVisualEditorMessages } from "./content-editor-visual-editor.messages";
import type {
  ContentEditorVisualEditorDevice,
  ContentEditorVisualEditorPreviewKind,
  ContentEditorVisualEditorSegment,
} from "./content-editor-visual-editor.types";
import { ContentEditorVisualEditorPreview } from "./content-editor-visual-editor-preview";
import { createElement } from "react";

const DEVICE_WIDTH: Record<ContentEditorVisualEditorDevice, string> = {
  desktop: "w-full max-w-none",
  tablet: "w-full max-w-[768px]",
  mobile: "w-full max-w-[390px]",
};

export function ContentEditorVisualEditorCanvas({
  previewUrl,
  previewKind,
  device,
  onDeviceChange,
  highlightTranslatable,
  onHighlightTranslatableChange,
  onRefresh,
  segments,
  selectedSegmentId,
  onSelectSegment,
  className,
}: {
  previewUrl: string;
  previewKind: ContentEditorVisualEditorPreviewKind;
  device: ContentEditorVisualEditorDevice;
  onDeviceChange: (device: ContentEditorVisualEditorDevice) => void;
  highlightTranslatable: boolean;
  onHighlightTranslatableChange: (value: boolean) => void;
  onRefresh?: () => void;
  segments: ContentEditorVisualEditorSegment[];
  selectedSegmentId: string | null;
  onSelectSegment: (segmentId: string) => void;
  className?: string;
}) {
  const intl = useIntl();

  return (
    <section
      className={cn("flex h-full min-h-0 flex-col bg-muted-faint", className)}
      aria-label={intl.formatMessage(contentEditorVisualEditorMessages.previewAria)}
    >
      <Box
        display="flex"
        flexWrap="wrap"
        alignY="center"
        spacing="1.5u"
        border="bottom"
        background="canvas"
        paddingX="1.5u"
        paddingY="1.25u"
      >
        <Box
          display="flex"
          alignY="center"
          spacing="0.5u"
          borderRadius="medium"
          border="standard"
          padding="0.25u"
        >
          {(
            [
              ["desktop", DesktopIcon, contentEditorVisualEditorMessages.deviceDesktop],
              ["tablet", DeviceTabletIcon, contentEditorVisualEditorMessages.deviceTablet],
              ["mobile", DeviceMobileIcon, contentEditorVisualEditorMessages.deviceMobile],
            ] as const
          ).map(([value, icon, message]) => (
            <Button
              key={value}
              size="icon-sm"
              variant={device === value ? "secondary" : "ghost"}
              aria-label={intl.formatMessage(message)}
              aria-pressed={device === value}
              onClick={() => onDeviceChange(value)}
            >
              {createElement(icon, { className: "size-4" })}
            </Button>
          ))}
        </Box>

        <Box display="flex" minWidth="0" flexSize="grow" alignY="center" spacing="0.75u">
          <Input
            readOnly
            aria-label={intl.formatMessage(contentEditorVisualEditorMessages.previewAddress)}
            value={previewUrl}
            font="mono"
            size="sm"
            className="min-w-0 flex-1 bg-muted-faint"
          />
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={onRefresh}
            aria-label={intl.formatMessage(contentEditorVisualEditorMessages.refreshPreview)}
          >
            <ArrowClockwiseIcon className="size-4" />
          </Button>
        </Box>

        <Row spacing="1u" alignY="center" width="auto">
          <Switch
            id="visual-editor-highlight"
            checked={highlightTranslatable}
            onCheckedChange={onHighlightTranslatableChange}
            size="sm"
          />
          <Label htmlFor="visual-editor-highlight" size="xsmall" tone="subtle">
            <FormattedMessage {...contentEditorVisualEditorMessages.highlightToggle} />
          </Label>
        </Row>
      </Box>

      <div className="min-h-0 flex-1 overflow-auto scrollbar-gutter-both p-4 sm:p-6">
        <div className={cn("mx-auto transition-[max-width]", DEVICE_WIDTH[device])}>
          <ContentEditorVisualEditorPreview
            previewKind={previewKind}
            segments={segments}
            selectedSegmentId={selectedSegmentId}
            highlightTranslatable={highlightTranslatable}
            onSelectSegment={onSelectSegment}
          />
        </div>
      </div>
    </section>
  );
}
