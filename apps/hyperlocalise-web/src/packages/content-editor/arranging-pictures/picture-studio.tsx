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
/* oxlint-disable hyperlocalise/no-raw-html -- the places of the screen follow its own width, which layout components do not */
import {
  ArrowsInSimpleIcon,
  ArrowsOutSimpleIcon,
  FrameCornersIcon,
  MinusIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { pictureStudioMessages as messages } from "./picture-studio.messages";
import { ONLY_PICTURE_KEY, useStudioKeys, WIDE_KEY, type StudioViews } from "./use-studio-keys";

/**
 * Draws the languages of the picture. The one on the stage is the original or the localised one,
 * which the workspace knows. The app opens another language.
 */
export type StudioLanguages = (stage: {
  isOriginalShown: boolean;
  onShowOriginal: () => void;
  onShowLocalised: () => void;
  /** Saves the words people typed, before another language takes their place. False: couldn't. */
  saveFirst: () => Promise<boolean>;
}) => ReactNode;

/**
 * The screen for one picture, the same for images and videos. The picture is in the middle on a
 * neutral stage and always fits, its tools and its time are below it, and its words are beside it
 * and scroll by themselves. The next step is the one button at the end of the words. Where there is
 * no room beside the picture, the words are below it and the whole screen scrolls.
 */
export function PictureStudio({
  views,
  languages,
  bar,
  stage,
  isComparing = false,
  tools,
  time,
  panelLabel,
  panel,
}: {
  /** With it people can give the picture more room, with F, or see it alone, with H. */
  views?: StudioViews;
  /** The picture in every language: on the left, or above the picture in a narrow studio. */
  languages?: ReactNode;
  /** What the picture is, and how it is shown. */
  bar: ReactNode;
  /** One `StagePane`, or two next to each other while people compare. */
  stage: ReactNode;
  isComparing?: boolean;
  tools?: ReactNode;
  /** The time of a video. */
  time?: ReactNode;
  panelLabel: string;
  panel: ReactNode;
}) {
  const intl = useIntl();
  useStudioKeys(views);
  const isAlone = views?.view === "picture";
  // The panels become cards over the stage. The same elements stay, so a video keeps playing.
  const isWide = views?.view === "wide";
  const card =
    isWide &&
    "@3xl/studio:self-start @3xl/studio:max-h-full @3xl/studio:overflow-hidden @3xl/studio:rounded-xl @3xl/studio:border @3xl/studio:shadow-floating";
  const strip = isWide && "@3xl/studio:rounded-xl @3xl/studio:border @3xl/studio:shadow-floating";

  return (
    <div
      className={cn(
        "@container/studio relative flex min-h-0 flex-1 flex-col overflow-y-auto",
        views && views.view !== "studio" ? "bg-muted-opaque" : "bg-background",
      )}
    >
      {isAlone ? (
        <div className="absolute end-3 bottom-3 z-20 rounded-lg bg-card shadow-floating">
          <Button
            size="xs"
            variant="outline"
            // Where it was pressed is gone, so the keyboard goes on from here.
            autoFocus
            onClick={() => views?.onViewChange("wide")}
          >
            {intl.formatMessage(messages.showPanels)}
            <Shortcut keys={ONLY_PICTURE_KEY} />
          </Button>
        </div>
      ) : null}
      {/* A window too low for the picture and its tools scrolls instead of squeezing them. */}
      <div
        className={cn(
          "flex flex-col",
          isAlone
            ? "h-full"
            : [
                "@3xl/studio:grid @3xl/studio:h-full @3xl/studio:min-h-[32rem] @3xl/studio:grid-cols-[minmax(0,1fr)_20rem]",
                languages
                  ? "@3xl/studio:grid-rows-[auto_minmax(0,1fr)] @5xl/studio:grid-cols-[14rem_minmax(0,1fr)_20rem] @5xl/studio:grid-rows-[minmax(0,1fr)] @[96rem]/studio:grid-cols-[15rem_minmax(0,1fr)_25rem]"
                  : "@3xl/studio:grid-rows-[minmax(0,1fr)] @5xl/studio:grid-cols-[minmax(0,1fr)_25rem]",
                isWide && "@3xl/studio:gap-3 @3xl/studio:p-3",
              ],
        )}
      >
        {languages ? (
          <div
            className={cn(
              "min-h-0 min-w-0 flex-col border-b border-border-faint bg-card @3xl/studio:col-span-2 @5xl/studio:col-span-1 @5xl/studio:border-e @5xl/studio:border-b-0",
              isAlone ? "hidden" : "flex",
              card,
              isWide && "@5xl/studio:border-b",
            )}
          >
            {languages}
          </div>
        ) : null}
        <div
          className={cn("flex min-h-0 min-w-0 flex-col", isAlone && "flex-1", isWide && "gap-3")}
        >
          <div className={cn("shrink-0 bg-card", isAlone && "hidden", strip)}>
            <Box
              border={isWide ? undefined : "bottom"}
              borderTone="faint"
              paddingX="2u"
              paddingY="1u"
              minHeight="header"
              display="flex"
              alignY="center"
            >
              <Row
                spacing="1.5u"
                alignX="spaceBetween"
                alignY="center"
                wrap="wrap"
                constrainChildren={false}
              >
                {bar}
              </Row>
            </Box>
          </div>
          <div
            className={cn(
              "grid min-h-0 flex-1 bg-muted-opaque @3xl/studio:grid-rows-[minmax(0,1fr)]",
              isComparing && "@lg/studio:grid-cols-2 @lg/studio:divide-x divide-border-faint",
            )}
          >
            {stage}
          </div>
          <div className={cn("shrink-0 bg-card", isAlone && "hidden", strip)}>
            {tools || views ? (
              <Box
                border={isWide ? undefined : "top"}
                borderTone="faint"
                paddingX="2u"
                paddingY="1u"
                minHeight="header"
                display="flex"
                alignY="center"
              >
                <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false}>
                  {tools}
                  {views ? <ViewButtons {...views} /> : null}
                </Row>
              </Box>
            ) : null}
            {time ? (
              <Box border="top" borderTone="faint">
                {time}
              </Box>
            ) : null}
          </div>
        </div>
        {/* oxlint-disable-next-line hyperlocalise/no-hand-made-side-panel -- always there: without room beside the picture it is below it */}
        <aside
          aria-label={panelLabel}
          className={cn(
            "min-h-0 min-w-0 flex-col border-border-faint bg-card max-@3xl/studio:border-t @3xl/studio:border-s",
            isAlone ? "hidden" : "flex",
            card,
          )}
        >
          {panel}
        </aside>
      </div>
    </div>
  );
}

/** The two ways to give the picture more room, at the end of its tools. */
function ViewButtons({ view, onViewChange }: StudioViews) {
  const intl = useIntl();
  return (
    <Box pushToEnd display="flex" alignY="center" spacing="0.5u">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              size="xs"
              variant="ghost"
              aria-label={intl.formatMessage(messages.wide)}
              aria-pressed={view === "wide"}
              onClick={() => onViewChange(view === "wide" ? "studio" : "wide")}
            />
          }
        >
          {view === "wide" ? (
            <ArrowsInSimpleIcon aria-hidden />
          ) : (
            <ArrowsOutSimpleIcon aria-hidden />
          )}
          <Shortcut keys={WIDE_KEY} />
        </TooltipTrigger>
        <TooltipContent>{intl.formatMessage(messages.wide)}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              size="xs"
              variant="ghost"
              aria-label={intl.formatMessage(messages.onlyPicture)}
              onClick={() => onViewChange("picture")}
            />
          }
        >
          <FrameCornersIcon aria-hidden />
          <Shortcut keys={ONLY_PICTURE_KEY} />
        </TooltipTrigger>
        <TooltipContent>{intl.formatMessage(messages.onlyPicture)}</TooltipContent>
      </Tooltip>
    </Box>
  );
}

/** The end of the words: what went wrong, the one button for the next step, and what it does. */
export function NextStep({ children, hint }: { children: ReactNode; hint: ReactNode }) {
  return (
    // At the bottom also when there are no words yet, so that the button never moves.
    <div className="mt-auto flex shrink-0 flex-col gap-3 border-t border-border-faint p-4">
      {children}
      <Text wrapStyle="pretty" size="small">
        {hint}
      </Text>
    </div>
  );
}

/** Has the shape of the picture and as much room as there is, at 100%. Zoomed in, it scrolls. */
export function StageFit({
  ratio,
  zoom = 100,
  isHidden = false,
  children,
}: {
  /** The width of the picture divided by its height. */
  ratio: number;
  zoom?: number;
  isHidden?: boolean;
  children: ReactNode;
}) {
  return (
    // The room around the picture is for the numbers above the frames.
    <div
      className={cn(
        "flex min-h-64 flex-1 overflow-auto scrollbar-gutter-both px-4 py-7 [--stage-height:60svh] sm:px-6 @3xl/studio:[--stage-height:100cqh] @3xl/studio:[container-type:size]",
        isHidden && "hidden",
      )}
    >
      <div
        className="relative m-auto shrink-0"
        style={{
          width: `calc(min(100%, var(--stage-height) * ${ratio}) * ${zoom / 100})`,
          aspectRatio: ratio,
        }}
      >
        {children}
      </div>
    </div>
  );
}

const ZOOM_STEPS = [50, 75, 100, 125, 150, 200, 300, 400];

/** Makes the picture larger or smaller. The button between the two fits it again. */
export function StageZoom({
  zoom,
  onZoomChange,
}: {
  /** In percent of the size that fits. */
  zoom: number;
  onZoomChange: (zoom: number) => void;
}) {
  const intl = useIntl();
  const smaller = ZOOM_STEPS.findLast((step) => step < zoom);
  const larger = ZOOM_STEPS.find((step) => step > zoom);
  return (
    <Box
      display="flex"
      alignY="center"
      spacing="0.5u"
      role="group"
      aria-label={intl.formatMessage(messages.zoom)}
    >
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={intl.formatMessage(messages.zoomOut)}
        disabled={!smaller}
        onClick={() => smaller && onZoomChange(smaller)}
      >
        <MinusIcon aria-hidden />
      </Button>
      <Button
        size="xs"
        variant="ghost"
        aria-label={intl.formatMessage(messages.fitAt, {
          zoom: intl.formatNumber(zoom / 100, { style: "percent" }),
        })}
        onClick={() => onZoomChange(100)}
      >
        {/* As wide as its widest value, so that the buttons beside it stay in place. */}
        <span className="min-w-9 text-center tabular-nums">
          {zoom === 100
            ? intl.formatMessage(messages.fit)
            : intl.formatNumber(zoom / 100, { style: "percent" })}
        </span>
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={intl.formatMessage(messages.zoomIn)}
        disabled={!larger}
        onClick={() => larger && onZoomChange(larger)}
      >
        <PlusIcon aria-hidden />
      </Button>
    </Box>
  );
}
