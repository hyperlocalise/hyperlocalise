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
import { useEffect, useRef, useState } from "react";
import { PauseIcon, PlayIcon } from "@phosphor-icons/react";
import { useReducedMotion } from "motion/react";
import { useIntl } from "react-intl";
import type { AnimationItem } from "lottie-web";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";
import type { LottiePayload } from "@/lib/translation/lottie/lottie-document";

import { lottiePreviewMessages } from "./lottie-preview.messages";

/**
 * Plays an animation in a loop until people pause it. For people who ask for less motion it starts
 * paused, halfway, where most animations show their text.
 */
export function ContentEditorLottiePlayer({
  animationData,
  isLoading = false,
  className,
  emptyLabel,
}: {
  animationData: LottiePayload | null;
  isLoading?: boolean;
  className?: string;
  emptyLabel?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<AnimationItem | null>(null);
  const intl = useIntl();
  const reducesMotion = useReducedMotion();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const plays = chosen ?? !reducesMotion;
  const playsRef = useRef(plays);

  useEffect(() => {
    if (!containerRef.current || !animationData) {
      animationRef.current?.destroy();
      animationRef.current = null;
      return;
    }

    let cancelled = false;
    void import("lottie-web/build/player/lottie_light").then((module) => {
      if (cancelled || !containerRef.current) {
        return;
      }
      animationRef.current?.destroy();
      const animation = module.default.loadAnimation({
        container: containerRef.current,
        renderer: "svg",
        loop: true,
        autoplay: playsRef.current,
        animationData,
      });
      animationRef.current = animation;
      if (!playsRef.current) {
        animation.goToAndStop(animation.totalFrames / 2, true);
      }
    });

    return () => {
      cancelled = true;
      animationRef.current?.destroy();
      animationRef.current = null;
    };
  }, [animationData]);

  useEffect(() => {
    playsRef.current = plays;
    if (plays) animationRef.current?.play();
    else animationRef.current?.pause();
  }, [plays]);

  if (isLoading) {
    return <Skeleton width="full" maxWidth={96} aspectRatio={1} />;
  }

  if (!animationData) {
    return (
      <div
        className={cn(
          "flex aspect-square w-full max-w-sm items-center justify-center rounded-xl border border-dashed border-border bg-muted-faint px-4 text-center text-sm text-muted-foreground",
          className,
        )}
      >
        {emptyLabel ?? null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-xl border border-border bg-muted-faint",
        className,
      )}
    >
      <div ref={containerRef} className="absolute inset-0" />
      <div className="absolute end-2 bottom-2">
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          aria-label={intl.formatMessage(
            plays ? lottiePreviewMessages.pause : lottiePreviewMessages.play,
          )}
          onClick={() => setChosen(!plays)}
        >
          {plays ? <PauseIcon weight="fill" aria-hidden /> : <PlayIcon weight="fill" aria-hidden />}
        </Button>
      </div>
    </div>
  );
}
