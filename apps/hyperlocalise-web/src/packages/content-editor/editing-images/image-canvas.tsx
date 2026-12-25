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
import { STATUS_STYLES } from "@/components/ui/status-badge";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/primitives/cn";
import type { ImageTextRegion } from "@/lib/projects/files/image-text-layers";
import { IMAGE_TEXT_STATUS } from "./image-text-list";
import { imageTextListMessages } from "./image-text-list.messages";
import type { ImageTextState } from "./image-text-state";
import { imageViewerMessages as messages } from "./image-viewer.messages";

/** The color of a frame and its number. Only what needs a person stands out from the others. */
const FRAME_CLASS_NAMES = {
  plain: { frame: "border-primary/60", number: "bg-primary-solid text-primary-foreground" },
  outdated: { frame: "border-warning-solid", number: "bg-warning-solid text-warning-foreground" },
  mismatch: {
    frame: "border-destructive-solid",
    number: "bg-destructive-solid text-destructive-foreground",
  },
  matches: { frame: "border-success-solid", number: "bg-success-solid text-success-foreground" },
} as const;

function frameLook(state: ImageTextState | null) {
  return state === null || state === "unchecked" || state === "adapted" ? "plain" : state;
}

/** Smaller frames go on top, or a card's own frame would keep people from the texts on it. */
function stackingOf(region: ImageTextRegion, regions: ImageTextRegion[]) {
  const area = ({ bounds }: ImageTextRegion) => bounds.width * bounds.height;
  return regions.filter((other) => area(other) > area(region)).length;
}

/** The id of the frame of one text, to come back to it from the list. */
export function imageTextFrameId(listId: string, regionId: string) {
  return `${listId}-frame-${regionId}`;
}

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
  instant = false,
  onRevealChange,
  overlay,
  peekSrc,
  peeking = false,
  stateOf,
  frameIds,
}: {
  src: string;
  compareSrc?: string | null;
  label: string;
  regions: ImageTextRegion[];
  selectedId: string | null;
  /** `byPointer` is false for a frame opened with the keyboard. */
  onSelect: (id: string, byPointer: boolean) => void;
  zoom: number;
  reveal: number;
  showRegions: boolean;
  /** Shows the frames without a fade, after a key. */
  instant?: boolean;
  onRevealChange: (value: number) => void;
  /** Drawn over the image at its size, such as an AI edit being marked up. */
  overlay?: ReactNode;
  /** Loaded ahead, and put over the image at the same size and place while `peeking`. */
  peekSrc?: string | null;
  peeking?: boolean;
  /** Where each text stands. Leave it out for the original. */
  stateOf?: (region: ImageTextRegion) => ImageTextState | null;
  /** Gives the frames ids, for the one image people come back to from the list. */
  frameIds?: string;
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
    <div className="min-h-72 overflow-auto bg-muted-faint scrollbar-gutter-both px-4 py-6 sm:px-6">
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
            className={cn(
              "pointer-events-none absolute inset-0 isolate",
              !instant && "fade-in-on-mount",
            )}
            style={compareSrc ? { clipPath: `inset(0 ${100 - reveal}% 0 0)` } : undefined}
          >
            {regions.map((region, index) => {
              const state = stateOf?.(region) ?? null;
              const look = frameLook(state);
              const status = look === "plain" ? null : IMAGE_TEXT_STATUS[look];
              const StateIcon = status && STATUS_STYLES[status].icon;
              const isSelected = selectedId === region.id;
              const name = intl.formatMessage(messages.select, { index: index + 1 });
              return (
                <button
                  key={region.id}
                  id={frameIds && imageTextFrameId(frameIds, region.id)}
                  type="button"
                  aria-label={
                    state === null
                      ? name
                      : intl.formatMessage(messages.selectWithState, {
                          name,
                          state: intl.formatMessage(imageTextListMessages[state]),
                        })
                  }
                  aria-pressed={isSelected}
                  onClick={(event) => onSelect(region.id, event.detail > 0)}
                  className={cn(
                    // Faint, and only where it helps: the text under a frame has to stay readable.
                    "pointer-events-auto absolute border duration-feedback hover:bg-primary-solid/10 hover:transition-[background-color] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                    FRAME_CLASS_NAMES[look].frame,
                    isSelected && "bg-primary-solid/10 ring-2 ring-primary-solid",
                  )}
                  style={{
                    left: `${region.bounds.x * 100}%`,
                    top: `${region.bounds.y * 100}%`,
                    width: `${region.bounds.width * 100}%`,
                    height: `${region.bounds.height * 100}%`,
                    zIndex: stackingOf(region, regions),
                  }}
                >
                  <span
                    className={cn(
                      "absolute -top-4 left-0 flex items-center gap-0.5 rounded-sm px-1 text-2xs tabular-nums sm:-top-5 sm:text-xs",
                      FRAME_CLASS_NAMES[look].number,
                    )}
                  >
                    {index + 1}
                    {StateIcon ? <StateIcon aria-hidden className="size-3" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
        {overlay}
        {peekSrc ? (
          // Covers the frames instead of removing them, so the focused one keeps its focus. It never
          // fades: people compare by switching back and forth.
          <div
            className={cn(
              "pointer-events-none absolute inset-0 z-20 bg-muted-opaque",
              !peeking && "invisible",
            )}
          >
            {/* Authenticated project asset. */}
            <img
              src={peekSrc}
              alt={peeking ? intl.formatMessage(messages.sourceAlt) : ""}
              className="h-full w-full object-contain"
            />
          </div>
        ) : null}
      </div>
      {mismatched ? (
        <Box tagName="p" paddingTop="1.5u" textSize="xsmall" textTone="subtle">
          {intl.formatMessage(messages.differentSizes)}
        </Box>
      ) : null}
    </div>
  );
}
