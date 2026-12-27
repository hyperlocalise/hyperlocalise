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
  ArrowsOutSimpleIcon,
  PauseIcon,
  PlayIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
} from "@phosphor-icons/react";
import { useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { mediaTime } from "@/lib/primitives/media/media-time";
import { claimPlayback } from "@/lib/primitives/media/one-at-a-time";

import { Button } from "./button";
import { SoundWave, type HeardSound } from "./sound-wave";
import { useSoundPeaks } from "./use-sound-peaks";
import { videoPlayerMessages as messages } from "./video-player.messages";

/** The tallest the picture gets. `fill` takes the height that is left in the parent. */
const PICTURES = {
  small: "max-h-80",
  medium: "max-h-[40vh]",
  large: "max-h-[60vh]",
  fill: "max-h-full",
} as const;

type VideoPlayerProps = {
  src: string;
  poster?: string;
  /** Names the video for screen readers. */
  label: string;
  /** For a page that moves the video itself. */
  videoRef?: RefObject<HTMLVideoElement | null>;
  picture?: keyof typeof PICTURES;
  /** Width by height, where they are known before the video has loaded. */
  aspectRatio?: CSSProperties["aspectRatio"];
  /** Whether this is the original or a translation, which colors the sound. */
  sound?: HeardSound;
  /** Tenths of a second, where people pick exact moments. */
  tenths?: boolean;
  /** False where what is drawn over the picture would be missing on the whole screen. */
  canFullscreen?: boolean;
  /** Over the picture, such as captions. */
  children?: ReactNode;
  onLoadedMetadata?: () => void;
  onError?: () => void;
};

/**
 * A video with our own controls: Play, its sound as a wave to move through, and the time. Nothing
 * starts by itself, and it stops when another one plays. The wave needs the whole file, so it comes
 * once people press Play. A video beside its translation is `ContentEditorVideoWorkspace`.
 */
export function VideoPlayer({
  src,
  poster,
  label,
  videoRef,
  picture = "small",
  aspectRatio,
  sound = "original",
  tenths = false,
  canFullscreen = true,
  children,
  onLoadedMetadata,
  onError,
}: VideoPlayerProps) {
  const intl = useIntl();
  const ownRef = useRef<HTMLVideoElement>(null);
  const ref = videoRef ?? ownRef;
  const stopRef = useRef(() => ref.current?.pause());
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playedSrc, setPlayedSrc] = useState<string | null>(null);
  const peaks = useSoundPeaks(playedSrc === src ? src : null);

  function togglePlaying() {
    const video = ref.current;
    if (!video) return;
    if (!video.paused) {
      video.pause();
      return;
    }
    claimPlayback(stopRef.current);
    // It can't play when the file is broken, which `onError` reports.
    video.play()?.catch(() => undefined);
  }

  return (
    <div
      data-slot="video-player"
      className={cn(
        "@container flex w-full min-w-0 flex-col",
        picture === "fill" && "h-full min-h-0",
      )}
    >
      <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black">
        <video
          ref={ref}
          src={src}
          poster={poster}
          aria-label={label}
          playsInline
          preload="metadata"
          muted={isMuted}
          className={cn("block w-full", PICTURES[picture])}
          style={{ aspectRatio }}
          onClick={togglePlaying}
          onLoadedMetadata={(event) => {
            const { duration: seconds } = event.currentTarget;
            setDuration(Number.isFinite(seconds) ? seconds : 0);
            setTime(event.currentTarget.currentTime);
            onLoadedMetadata?.();
          }}
          onPlay={() => {
            setIsPlaying(true);
            setPlayedSrc(src);
          }}
          onPause={() => setIsPlaying(false)}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onSeeking={(event) => setTime(event.currentTarget.currentTime)}
          onError={() => {
            setDuration(0);
            onError?.();
          }}
        />
        {children}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border-faint bg-card px-2 py-1.5 text-foreground">
        <Button
          size="icon-sm"
          shape="pill"
          disabled={!duration}
          aria-label={intl.formatMessage(isPlaying ? messages.pause : messages.play)}
          onClick={togglePlaying}
        >
          {isPlaying ? <PauseIcon weight="fill" /> : <PlayIcon weight="fill" />}
        </Button>
        {/* On a line of its own where the player is narrow. */}
        <div className="order-last flex basis-full px-1 @md:order-none @md:flex-1 @md:basis-0">
          <SoundWave
            size="medium"
            {...{ [sound]: peaks }}
            heard={sound}
            duration={duration}
            time={time}
            readTime={isPlaying ? () => ref.current?.currentTime : undefined}
            label={intl.formatMessage(messages.playhead)}
            disabled={!duration}
            onSeek={(seconds) => {
              if (ref.current) ref.current.currentTime = seconds;
              setTime(seconds);
            }}
          />
        </div>
        <bdi dir="ltr" className="text-xs whitespace-nowrap tabular-nums">
          {mediaTime(time, { tenths })} / {mediaTime(duration, { tenths })}
        </bdi>
        <div className="ms-auto flex items-center @md:ms-0">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={intl.formatMessage(isMuted ? messages.unmute : messages.mute)}
            onClick={() => setIsMuted(!isMuted)}
          >
            {isMuted ? <SpeakerSlashIcon /> : <SpeakerHighIcon />}
          </Button>
          {canFullscreen ? (
            <Button
              size="icon-sm"
              variant="ghost"
              disabled={!duration}
              aria-label={intl.formatMessage(messages.fullscreen)}
              onClick={() => {
                // On the whole screen a video gets the browser's own controls.
                ref.current?.requestFullscreen?.()?.catch(() => undefined);
              }}
            >
              <ArrowsOutSimpleIcon />
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
