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
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Text } from "@/components/ui/typography";
import { ImageLightbox } from "@/components/ui/image-lightbox/image-lightbox";
import { cn } from "@/lib/primitives/cn";

import { closeUp } from "./close-up";
import { stringScreenshotMessages as messages } from "./string-screenshot-thumbnail.messages";

type Marker = { left: number; top: number; width: number; height: number };

/** The first screenshot of a string. */
export type StringScreenshot = {
  id: string;
  name: string | null;
  imageUrl: string;
  /** Where the string is, in percent of the picture. Null when that is not known. */
  marker: Marker | null;
  /** How many screenshots the string has, this one included. */
  count: number;
};

function MarkerFrame({ marker, className }: { marker: Marker; className: string }) {
  return (
    <span
      className={cn("pointer-events-none absolute", className)}
      style={{
        left: `${marker.left}%`,
        top: `${marker.top}%`,
        width: `${marker.width}%`,
        height: `${marker.height}%`,
      }}
    />
  );
}

/**
 * A string's screenshot, small enough for its row and moved in on the string. Resting on it shows
 * the whole picture, and a click opens it full size. It is out of its row's flow and at most as tall
 * as the grid area that `className` puts it in, so a row never grows for its picture.
 */
export function StringScreenshotThumbnail({
  screenshot,
  inTabOrder,
  className,
}: {
  screenshot: StringScreenshot;
  /** False on rows that are not open, so that Tab goes from translation to translation. */
  inTabOrder: boolean;
  /** Its place in the row's grid. */
  className?: string;
}) {
  // A picture that can't be loaded leaves the cell empty, like a string without one.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (failedUrl === screenshot.imageUrl) return null;
  return (
    <LoadedThumbnail
      key={screenshot.id}
      screenshot={screenshot}
      inTabOrder={inTabOrder}
      className={className}
      onError={() => setFailedUrl(screenshot.imageUrl)}
    />
  );
}

function LoadedThumbnail({
  screenshot,
  inTabOrder,
  className,
  onError,
}: {
  screenshot: StringScreenshot;
  inTabOrder: boolean;
  className?: string;
  onError: () => void;
}) {
  const intl = useIntl();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [peeking, setPeeking] = useState(false);
  const [fullSize, setFullSize] = useState(false);
  const { name, imageUrl, marker, count } = screenshot;
  const label = name
    ? intl.formatMessage(messages.openNamed, { name })
    : intl.formatMessage(messages.open);
  const view = size && closeUp(size, marker);

  const measure = (image: HTMLImageElement | null) => {
    if (!size && image?.complete && image.naturalWidth > 0) {
      setSize({ width: image.naturalWidth, height: image.naturalHeight });
    }
  };

  return (
    <>
      <HoverCard
        openDelay={250}
        open={peeking}
        // Only for the pointer. Focus comes back here when the full size closes, and Enter opens it.
        onOpenChange={(open, { reason }) => setPeeking(open && reason === "trigger-hover")}
      >
        <HoverCardTrigger
          render={
            <button
              type="button"
              aria-label={label}
              tabIndex={inTabOrder ? 0 : -1}
              // Looking at another string's picture keeps the open string open.
              onFocus={(event) => event.stopPropagation()}
              onClick={() => {
                // Or the first Escape would close this one, under the full size.
                setPeeking(false);
                setFullSize(true);
              }}
              data-slot="string-screenshot"
              className={cn(
                "absolute touch-area inset-x-0 top-0 aspect-3/2 max-h-full w-full cursor-zoom-in rounded-sm bg-muted outline-none",
                // The picture covers the button, so its edge and its focus ring go on top.
                "after:absolute after:inset-0 after:rounded-sm after:ring-1 after:ring-border after:ring-inset hover:after:ring-2 focus-visible:after:ring-2 focus-visible:after:ring-ring",
                className,
              )}
            >
              {/* Cuts off the picture, and not the larger area that a finger can touch. */}
              <span className="absolute inset-0 overflow-hidden rounded-sm">
                <span
                  className={cn("absolute block", !view && "invisible w-full")}
                  style={
                    view
                      ? {
                          width: `${view.width}%`,
                          left: `${view.x}%`,
                          top: `${view.y}%`,
                          transform: `translate(-${view.x}%, -${view.y}%)`,
                        }
                      : undefined
                  }
                >
                  <img
                    ref={measure}
                    src={imageUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="block h-auto w-full max-w-none"
                    onLoad={(event) => measure(event.currentTarget)}
                    onError={onError}
                  />
                  {marker ? (
                    <MarkerFrame
                      marker={marker}
                      className="rounded-xs border border-success-solid"
                    />
                  ) : null}
                </span>
              </span>
            </button>
          }
        />
        <HoverCardContent width="auto" padding="1u" side="inline-end" align="start" sideOffset={8}>
          <figure>
            <figure className="relative mx-auto w-fit overflow-hidden rounded-xl">
              <img
                src={imageUrl}
                alt=""
                className="block max-h-[min(24rem,60vh)] max-w-[min(30rem,80vw)]"
              />
              {marker ? (
                <MarkerFrame
                  marker={marker}
                  // oxlint-disable-next-line hyperlocalise/semantic-colors -- The screenshot shows through.
                  className="rounded-sm border-2 border-success-solid bg-success-solid/15 inset-ring inset-ring-white/35"
                />
              ) : null}
            </figure>
            {name || count > 1 ? (
              // As wide as the picture, however long the name is.
              <figcaption className="flex w-0 min-w-full gap-2 px-1.5 pt-1.5 pb-0.5">
                <Text tagName="span" size="xsmall" tone="subtle" lineClamp={1} minWidth="0">
                  {name}
                </Text>
                {count > 1 ? (
                  <Text tagName="span" size="xsmall" tone="subtle" flexSize="fixed">
                    <FormattedMessage {...messages.more} values={{ count: count - 1 }} />
                  </Text>
                ) : null}
              </figcaption>
            ) : null}
          </figure>
        </HoverCardContent>
      </HoverCard>
      {fullSize ? (
        <ImageLightbox
          alt={name ?? ""}
          title={name}
          imageUrl={imageUrl}
          markers={marker ? [marker] : []}
          open
          onOpenChange={setFullSize}
        />
      ) : null}
    </>
  );
}
