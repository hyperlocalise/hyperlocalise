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
import { WarningCircleIcon } from "@phosphor-icons/react";
import { useState, type ReactNode, type Ref } from "react";
import { useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Language, type LanguageShow } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { Title } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { StageFit } from "@/packages/content-editor/arranging-pictures/picture-studio";
import { videoWorkspaceMessages as messages } from "./video-workspace.messages";

/** Which of the two videos it is, and its language. */
export function VideoTitle({
  title,
  locale,
  show,
}: {
  title: string;
  locale: string;
  show?: LanguageShow;
}) {
  return (
    <Title tagName="h2" typographyRole="group-title" wrapStyle="balance">
      {`${title} · `}
      <Language locale={locale} show={show} />
    </Title>
  );
}

/** One of the two videos with its title, and what is drawn over the picture. */
export function VideoStage({
  videoRef,
  src,
  title,
  locale,
  showsTitle,
  className,
  isLoading = false,
  isMuted,
  startTime,
  hasFailed,
  overlay,
  onDuration,
  onFrameReady,
  onPlayingChange,
  onTimeChange,
  onPlayPause,
  onError,
  onRetry,
}: {
  videoRef: Ref<HTMLVideoElement>;
  src: string | null;
  title: string;
  locale: string;
  /** The title is over the video only while two of them are next to each other. */
  showsTitle: boolean;
  className?: string;
  isLoading?: boolean;
  isMuted: boolean;
  /** Where the video starts once it has loaded, in seconds. */
  startTime: number;
  hasFailed: boolean;
  overlay?: ReactNode;
  onDuration?: (duration: number) => void;
  onFrameReady?: () => void;
  onPlayingChange: (isPlaying: boolean) => void;
  onTimeChange: (time: number) => void;
  onPlayPause: () => void;
  onError: () => void;
  onRetry: () => void;
}) {
  const intl = useIntl();
  const [ratio, setRatio] = useState(16 / 9);
  return (
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- its place in the grid depends on the view
    <section
      className={cn("flex min-h-0 min-w-0 flex-col bg-muted-opaque", className)}
      aria-label={title}
    >
      {showsTitle ? (
        <Box border="bottom" borderTone="faint" background="surface" paddingX="2u" paddingY="1u">
          {/* One line: the two titles have to be as high. */}
          <VideoTitle title={title} locale={locale} show="code" />
        </Box>
      ) : null}
      {isLoading ? (
        <Skeleton
          role="status"
          width="full"
          aspectRatio="16/9"
          aria-label={intl.formatMessage(messages.loading)}
        />
      ) : src ? (
        <>
          <StageFit ratio={ratio}>
            <video
              ref={videoRef}
              src={src}
              playsInline
              preload="metadata"
              muted={isMuted}
              aria-label={title}
              className="block size-full"
              onClick={onPlayPause}
              onLoadedMetadata={(event) => {
                const video = event.currentTarget;
                if (video.videoWidth && video.videoHeight) {
                  setRatio(video.videoWidth / video.videoHeight);
                }
                if (Number.isFinite(video.duration)) {
                  onDuration?.(video.duration);
                  video.currentTime = Math.min(startTime, video.duration);
                }
              }}
              onLoadedData={onFrameReady}
              onPlay={() => onPlayingChange(true)}
              onPause={() => onPlayingChange(false)}
              onTimeUpdate={(event) => onTimeChange(event.currentTarget.currentTime)}
              onError={onError}
            />
            {overlay ? (
              <div className="pointer-events-none absolute inset-0 isolate">{overlay}</div>
            ) : null}
          </StageFit>
          {hasFailed ? (
            <Alert intent="destructive" announce="urgent">
              <WarningCircleIcon aria-hidden />
              <AlertDescription layout="row">
                {intl.formatMessage(messages.mediaError)}
                <Button variant="outline" size="sm" onClick={onRetry}>
                  {intl.formatMessage(messages.retry)}
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
        </>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{intl.formatMessage(messages.emptyTarget)}</EmptyTitle>
            <EmptyDescription>{intl.formatMessage(messages.emptyTargetHint)}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </section>
  );
}
