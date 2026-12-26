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
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { videoWorkspaceMessages as messages } from "./video-workspace.messages";

/** One of the two videos with its title, and what is drawn over the picture. */
export function VideoStage({
  videoRef,
  src,
  title,
  locale,
  className,
  action,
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
  className?: string;
  action?: ReactNode;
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
      className={cn("min-w-0 overflow-hidden border border-border-faint bg-card", className)}
      aria-label={title}
    >
      <Box
        display="flex"
        flexWrap="wrap"
        alignY="center"
        alignX="spaceBetween"
        spacing="1u"
        border="bottom"
        paddingX="2u"
        paddingY="1.5u"
      >
        <Title tagName="h2" typographyRole="group-title" wrapStyle="balance">
          {`${title} · `}
          <Text tagName="span" size="inherit" weight="regular">
            <Language locale={locale} />
          </Text>
        </Title>
        {action}
      </Box>
      {isLoading ? (
        <Skeleton
          role="status"
          width="full"
          aspectRatio="16/9"
          aria-label={intl.formatMessage(messages.loading)}
        />
      ) : src ? (
        <>
          {/* The space around the picture is for the numbers above the frames. */}
          {/* oxlint-disable-next-line hyperlocalise/no-raw-html -- wider room than Box gives on phones */}
          <div className="bg-muted-faint px-4 py-6 sm:px-6">
            {/* oxlint-disable-next-line hyperlocalise/no-raw-html -- has the shape of the video */}
            <div
              className="relative mx-auto w-full"
              style={{
                aspectRatio: ratio,
                maxWidth: `calc(max(16rem, 100dvh - 30rem) * ${ratio})`,
              }}
            >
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
            </div>
          </div>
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
