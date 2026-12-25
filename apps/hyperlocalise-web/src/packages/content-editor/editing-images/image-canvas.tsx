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
import { useState, type ReactNode } from "react";
import { Slider, SliderControl, SliderThumb } from "@ui-sdk/react/slider";
import { useIntl } from "react-intl";
import { Box } from "@/components/ui/layout/box";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/primitives/cn";
import type { ImageTextRegion } from "@/lib/projects/files/image-text-layers";
import { imageViewerMessages as messages } from "./image-viewer.messages";

export function ImageCanvas({
  src,
  compareSrc,
  label,
  regions,
  selectedId,
  onSelect,
  zoom,
  reveal,
  showRegions,
  onRevealChange,
  overlay,
}: {
  src: string;
  compareSrc?: string | null;
  label: string;
  regions: ImageTextRegion[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  zoom: number;
  reveal: number;
  showRegions: boolean;
  onRevealChange: (value: number) => void;
  /** Drawn over the image at its size, such as an AI edit being marked up. */
  overlay?: ReactNode;
}) {
  const intl = useIntl();
  const [sourceFailed, setSourceFailed] = useState(false);
  const [comparisonFailed, setComparisonFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [sourceRatio, setSourceRatio] = useState(0);
  const [comparisonRatio, setComparisonRatio] = useState(0);
  const failed = sourceFailed || comparisonFailed;
  const mismatched = Boolean(
    sourceRatio && comparisonRatio && Math.abs(sourceRatio - comparisonRatio) > 0.01,
  );
  return (
    <div className="min-h-72 overflow-auto bg-muted-faint scrollbar-gutter-both p-4 sm:p-6">
      {failed ? (
        <Box tagName="p" role="alert" padding="3u" textSize="small" textTone="critical">
          {intl.formatMessage(messages.imageError)}
        </Box>
      ) : null}
      {!loaded && !sourceFailed ? (
        <Box display="flex" minHeight="frame" alignX="center" alignY="center">
          <Spinner />
        </Box>
      ) : null}
      <div
        className={cn("relative mx-auto", (!loaded || sourceFailed) && "hidden")}
        style={{ width: `${zoom}%` }}
      >
        {/* Authenticated project asset. */}
        <img
          src={src}
          alt={label}
          className="block h-auto w-full"
          onLoad={(event) => {
            setLoaded(true);
            setSourceRatio(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight);
          }}
          onError={() => setSourceFailed(true)}
        />
        {compareSrc && !comparisonFailed ? (
          <>
            <div
              className="pointer-events-none absolute inset-0 bg-muted-opaque"
              style={{ clipPath: `inset(0 0 0 ${reveal}%)` }}
            >
              {/* Authenticated project asset. */}
              <img
                src={compareSrc}
                alt=""
                className="h-full w-full object-contain"
                onError={() => setComparisonFailed(true)}
                onLoad={(event) =>
                  setComparisonRatio(
                    event.currentTarget.naturalWidth / event.currentTarget.naturalHeight,
                  )
                }
              />
            </div>
            <Slider
              value={reveal}
              onValueChange={onRevealChange}
              min={0}
              max={100}
              format={(value) => intl.formatMessage(messages.dividerValue, { value })}
              className="pointer-events-none absolute inset-0 z-10"
              aria-label={intl.formatMessage(messages.wipePosition)}
            >
              <SliderControl className="relative h-full w-full">
                <SliderThumb
                  aria-label={intl.formatMessage(messages.wipePosition)}
                  className="pointer-events-auto flex h-full w-10 cursor-ew-resize touch-none items-center justify-center outline-none focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring"
                >
                  <span
                    aria-hidden
                    className="absolute inset-y-0 w-0.5 bg-primary-solid shadow-resting"
                  />
                  <span
                    aria-hidden
                    className="relative flex h-10 w-8 items-center justify-center rounded-full border border-primary bg-card text-primary shadow-resting"
                  >
                    ↔
                  </span>
                </SliderThumb>
              </SliderControl>
            </Slider>
          </>
        ) : null}
        {showRegions ? (
          <div
            className="pointer-events-none absolute inset-0"
            style={compareSrc ? { clipPath: `inset(0 ${100 - reveal}% 0 0)` } : undefined}
          >
            {regions.map((region, index) => (
              <button
                key={region.id}
                type="button"
                aria-label={intl.formatMessage(messages.select, { index: index + 1 })}
                aria-pressed={selectedId === region.id}
                onClick={() => onSelect(region.id)}
                className={cn(
                  // Faint, and only where it helps: the text under a frame has to stay readable.
                  "pointer-events-auto absolute border border-primary/60 hover:bg-primary-solid/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  selectedId === region.id && "border-2 border-primary bg-primary-solid/10",
                )}
                style={{
                  left: `${region.bounds.x * 100}%`,
                  top: `${region.bounds.y * 100}%`,
                  width: `${region.bounds.width * 100}%`,
                  height: `${region.bounds.height * 100}%`,
                }}
              >
                <span className="absolute -top-5 left-0 rounded-sm bg-primary-solid px-1 text-xs text-primary-foreground tabular-nums">
                  {index + 1}
                </span>
              </button>
            ))}
          </div>
        ) : null}
        {overlay}
      </div>
      {mismatched ? (
        <Box tagName="p" paddingTop="1.5u" textSize="xsmall" textTone="subtle">
          {intl.formatMessage(messages.differentSizes)}
        </Box>
      ) : null}
    </div>
  );
}
