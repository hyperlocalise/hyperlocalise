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
import { PlayIcon, VideoIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import type { HeardSound } from "@/components/ui/sound-wave";
import { VideoPlayer } from "@/components/ui/video-player";
import { cn } from "@/lib/primitives/cn";
import { mediaTime } from "@/lib/primitives/media/media-time";

import { mediaPreviewMessages } from "./showing-files.messages";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";

export function ContentEditorVideoPreview({
  src,
  className,
  emptyLabel,
  fixedFrame = false,
  sound,
}: {
  src?: string | null;
  className?: string;
  emptyLabel?: string;
  /**
   * A still picture that fits inside the height `className` gives, instead of sizing the box
   * when it loads. Lists use it so a row does not grow as its media arrives.
   */
  fixedFrame?: boolean;
  /** Whether this is the original or a translation, which colors the sound. */
  sound?: HeardSound;
}) {
  const intl = useIntl();
  if (!src) {
    return (
      <div
        className={cn(
          "flex min-h-40 items-center justify-center border border-dashed border-border bg-muted-faint text-sm text-muted-foreground",
          className,
        )}
      >
        <Box
          display="flex"
          flexDirection="column"
          alignY="center"
          spacing="1u"
          paddingX="2u"
          textAlign="center"
        >
          <VideoIcon className="size-6" aria-hidden />
          <Text tagName="span" size="inherit">
            {emptyLabel ?? <FormattedMessage {...mediaPreviewMessages.videoEmpty} />}
          </Text>
        </Box>
      </div>
    );
  }

  if (fixedFrame) return <VideoStill src={src} className={className} />;
  return (
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- the caller gives its height
    <div className={cn("overflow-hidden border border-border bg-muted-faint", className)}>
      <VideoPlayer
        src={src}
        label={intl.formatMessage(mediaPreviewMessages.video)}
        picture={className ? "fill" : "small"}
        sound={sound}
      />
    </div>
  );
}

/** The first picture and the length. The row around it is a button, so nothing in it can be one. */
function VideoStill({ src, className }: { src: string; className?: string }) {
  const [duration, setDuration] = useState(0);
  return (
    <div
      className={cn(
        "relative flex items-center justify-center overflow-hidden border border-border bg-muted-faint",
        className,
      )}
    >
      <video
        src={src}
        muted
        playsInline
        tabIndex={-1}
        preload="metadata"
        className="mx-auto max-h-full w-auto max-w-full"
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
      />
      {duration ? (
        <span className="absolute start-1.5 bottom-1.5 flex items-center gap-1 rounded-sm bg-black/75 px-1.5 py-0.5 text-xs text-white tabular-nums">
          <PlayIcon weight="fill" aria-hidden className="size-3.5" />
          {mediaTime(duration)}
        </span>
      ) : null}
    </div>
  );
}
