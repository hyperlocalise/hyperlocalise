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
import { ImageBrokenIcon, PlayIcon } from "@phosphor-icons/react";
import { useState, type ReactNode, type Ref } from "react";
import { FormattedMessage } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { Skeleton } from "./skeleton";
import { pictureCardMessages as messages } from "./picture-card.messages";

export type PictureProps = {
  /** Null shows that there is no picture. */
  src: string | null;
  /** In pixels, when known. A tall picture shows whole; a wide one fills the frame from the top. */
  width?: number | null;
  height?: number | null;
  /** The picture is a still of a video: shows a play mark. */
  isVideo?: boolean;
  /** One short fact in the corner, such as a video's length or "3 sizes". */
  badge?: ReactNode;
};

/** The picture in its 16:10 frame, inside a card or at the top of a panel. */
function PictureContent({ src, width, height, isVideo }: PictureProps) {
  const [loaded, setLoaded] = useState<{ src: string; tall: boolean } | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const tall = width && height ? height > width : loaded?.src === src && loaded.tall;
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      {src && failedSrc !== src ? (
        // Signed links, which next/image would cache past their end. Out of flow: a tall picture
        // would otherwise stretch the frame.
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={({ currentTarget: image }) =>
            setLoaded({ src, tall: image.naturalHeight > image.naturalWidth })
          }
          onError={() => setFailedSrc(src)}
          className={cn(
            "absolute inset-0 size-full",
            tall ? "object-contain py-3 drop-shadow-sm" : "object-cover object-top",
          )}
        />
      ) : (
        <span className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
          <ImageBrokenIcon aria-hidden className="size-6" />
          <FormattedMessage {...messages.missing} />
        </span>
      )}
      {isVideo ? (
        <span
          aria-hidden
          className="absolute flex size-11 items-center justify-center rounded-full bg-black/60 text-white"
        >
          <PlayIcon weight="fill" className="size-5" />
        </span>
      ) : null}
    </div>
  );
}

function PictureBadge({ children }: { children: ReactNode }) {
  return (
    <span className="pointer-events-none absolute end-2 bottom-2 rounded-md bg-black/70 px-1.5 py-0.5 text-xs font-medium text-white tabular-nums">
      {children}
    </span>
  );
}

const FRAME = "relative aspect-[16/10] overflow-hidden border bg-muted";
/** Over the picture, so "No picture" is read on its own and not as part of the button. */
const OPEN_BUTTON =
  "absolute inset-0 size-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:cursor-default";

/** One picture that opens at full size when pressed. */
export function PictureFrame({
  openLabel,
  onOpen,
  badge,
  ...picture
}: PictureProps & {
  openLabel: string;
  /** Leave it out when there is nothing larger to see. */
  onOpen?: () => void;
}) {
  return (
    <div data-slot="picture-frame" className={cn(FRAME, "shrink-0 rounded-lg")}>
      <PictureContent {...picture} />
      {onOpen ? (
        <button type="button" aria-label={openLabel} onClick={onOpen} className={OPEN_BUTTON} />
      ) : null}
      {badge ? <PictureBadge>{badge}</PictureBadge> : null}
    </div>
  );
}

/** Pictures side by side, as many as fit. Its children are `PictureCard`s. */
export function PictureGrid({
  children,
  ref,
  busy = false,
}: {
  children: ReactNode;
  ref?: Ref<HTMLUListElement>;
  /** The cards are placeholders. */
  busy?: boolean;
}) {
  return (
    <ul
      ref={ref}
      role="list"
      aria-busy={busy || undefined}
      data-slot="picture-grid"
      className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(13.75rem,1fr))]"
    >
      {children}
    </ul>
  );
}

/**
 * Something people know by its picture, such as a screenshot or a video. The picture opens it, and
 * the lines below name it and say what it needs. For things people know by name, use a table.
 */
export function PictureCard({
  picture,
  openLabel,
  onOpen,
  isOpen = false,
  isSelected = false,
  checkbox,
  icon,
  title,
  actions,
  children,
  ...data
}: {
  picture: PictureProps;
  openLabel: string;
  onOpen?: () => void;
  /** Its details show beside the list. */
  isOpen?: boolean;
  isSelected?: boolean;
  /** Over the picture's start corner, and always in view. */
  checkbox?: ReactNode;
  /** What kind of thing it is, before the name. */
  icon?: ReactNode;
  title: ReactNode;
  /** The menu after the name, or what happened to the item. */
  actions?: ReactNode;
  /** Lines below the name. */
  children?: ReactNode;
  "data-testid"?: string;
  "data-picture-id"?: string;
}) {
  return (
    <li {...data} data-slot="picture-card" className="flex min-w-0 flex-col gap-2">
      <div
        className={cn(
          FRAME,
          "rounded-xl",
          (isOpen || isSelected) && "border-primary ring-2 ring-primary",
        )}
      >
        <PictureContent {...picture} />
        <button
          type="button"
          aria-label={openLabel}
          aria-expanded={onOpen ? isOpen : undefined}
          disabled={!onOpen}
          onClick={onOpen}
          className={OPEN_BUTTON}
        />
        {checkbox ? (
          <div className="absolute start-2 top-2 flex rounded-sm bg-background/90 p-1">
            {checkbox}
          </div>
        ) : null}
        {picture.badge ? <PictureBadge>{picture.badge}</PictureBadge> : null}
      </div>
      <div className="flex min-w-0 gap-2">
        {icon ? <span className="flex h-6 shrink-0 items-center">{icon}</span> : null}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex min-h-6 min-w-0 items-center">{title}</div>
          <div className="flex min-w-0 flex-col gap-0.5 *:min-h-5">{children}</div>
        </div>
        {actions ? <div className="flex shrink-0 items-start">{actions}</div> : null}
      </div>
    </li>
  );
}

/** A card that is on its way, as large as one with two lines below its name. */
export function PictureCardSkeleton() {
  return (
    <li
      aria-hidden="true"
      data-slot="picture-card-skeleton"
      className="flex min-w-0 flex-col gap-2"
    >
      <Skeleton shape="block" width="full" aspectRatio="16/10" />
      <div className="flex flex-col gap-0.5">
        <div className="flex h-6 items-center">
          <Skeleton shape="tile" height={4} width="2/5" />
        </div>
        <div className="flex h-5 items-center">
          <Skeleton shape="tile" height={3.5} width="1/4" />
        </div>
        <div className="flex h-5 items-center">
          <Skeleton shape="tile" height={3} width="3/5" />
        </div>
      </div>
    </li>
  );
}
