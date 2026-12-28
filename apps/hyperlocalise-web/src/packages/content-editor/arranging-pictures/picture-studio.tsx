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
import { MinusIcon, PlusIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { pictureStudioMessages as messages } from "./picture-studio.messages";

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
  languages,
  bar,
  stage,
  isComparing = false,
  tools,
  time,
  panelLabel,
  panel,
}: {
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
  return (
    <div className="@container/studio flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
      {/* A window too low for the picture and its tools scrolls instead of squeezing them. */}
      <div
        className={cn(
          "flex flex-col @3xl/studio:grid @3xl/studio:h-full @3xl/studio:min-h-[32rem] @3xl/studio:grid-cols-[minmax(0,1fr)_20rem]",
          languages
            ? "@3xl/studio:grid-rows-[auto_minmax(0,1fr)] @5xl/studio:grid-rows-[minmax(0,1fr)] @5xl/studio:grid-cols-[14rem_minmax(0,1fr)_20rem] @[96rem]/studio:grid-cols-[15rem_minmax(0,1fr)_25rem]"
            : "@3xl/studio:grid-rows-[minmax(0,1fr)] @5xl/studio:grid-cols-[minmax(0,1fr)_25rem]",
        )}
      >
        {languages ? (
          <div className="flex min-h-0 min-w-0 flex-col border-b border-border-faint bg-card @3xl/studio:col-span-2 @5xl/studio:col-span-1 @5xl/studio:border-e @5xl/studio:border-b-0">
            {languages}
          </div>
        ) : null}
        <div className="flex min-h-0 min-w-0 flex-col">
          <Box
            flexSize="fixed"
            border="bottom"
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
          <div
            className={cn(
              "grid min-h-0 flex-1 bg-muted-opaque @3xl/studio:grid-rows-[minmax(0,1fr)]",
              isComparing && "@lg/studio:grid-cols-2 @lg/studio:divide-x divide-border-faint",
            )}
          >
            {stage}
          </div>
          {tools ? (
            <Box
              flexSize="fixed"
              border="top"
              borderTone="faint"
              paddingX="2u"
              paddingY="1u"
              minHeight="header"
              display="flex"
              alignY="center"
            >
              <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false}>
                {tools}
              </Row>
            </Box>
          ) : null}
          {time ? (
            <Box flexSize="fixed" border="top" borderTone="faint">
              {time}
            </Box>
          ) : null}
        </div>
        {/* oxlint-disable-next-line hyperlocalise/no-hand-made-side-panel -- always there: without room beside the picture it is below it */}
        <aside
          aria-label={panelLabel}
          className="flex min-h-0 min-w-0 flex-col border-border-faint bg-card max-@3xl/studio:border-t @3xl/studio:border-s"
        >
          {panel}
        </aside>
      </div>
    </div>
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
