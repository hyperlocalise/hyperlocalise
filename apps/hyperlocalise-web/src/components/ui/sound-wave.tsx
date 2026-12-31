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
/* oxlint-disable hyperlocalise/start-end-classes -- Time runs left to right in every language. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { mediaTime } from "@/lib/primitives/media/media-time";
import {
  PEAKS_PER_SECOND,
  secondsTooLong,
  SILENCE,
  type SoundPeaks,
} from "@/lib/primitives/media/sound-peaks";
import { cn } from "@/lib/primitives/cn";

import type { ChartColor } from "./chart-color";
import { soundWaveMessages as messages } from "./sound-wave.messages";

/** One of the two sounds. `none` when there is nothing to draw. */
export type WaveSound = SoundPeaks | "loading" | "none";
export type HeardSound = "original" | "translation";
/** Speakers have the series colors of the charts. Grey is the original's. */
export type SpeakerColor = Extract<ChartColor, "blue" | "teal" | "purple" | "pink" | "brown">;

const SIZES = {
  /** In a chat or a table. */
  small: { height: 22, className: "h-[22px]" },
  /** In a row of a list. */
  medium: { height: 40, className: "h-10" },
  /** Below a video. */
  large: { height: 84, className: "h-[84px]" },
} as const;

const SPEAKER_STROKES: Record<SpeakerColor, string> = {
  blue: "stroke-chart-1",
  teal: "stroke-chart-2",
  purple: "stroke-chart-3",
  pink: "stroke-chart-4",
  brown: "stroke-chart-5",
};

const FADE_IN = "animate-in fade-in duration-enter";

/** A bar of 2 pixels and a gap of 1. */
const BAR_STEP = 3;
/** The bars of one side stay this far from its edge. */
const EDGE = 2;

/** The bars of one sound as one path. `from` and `to` say which seconds of it are drawn. */
function barsPath(
  sound: SoundPeaks,
  {
    width,
    height,
    seconds,
    side,
    from = 0,
    to = Infinity,
  }: {
    width: number;
    height: number;
    seconds: number;
    side: "above" | "below" | "both";
    from?: number;
    to?: number;
  },
) {
  const middle = height / 2;
  const room = middle - EDGE;
  const secondsPerBar = (BAR_STEP / width) * seconds;
  let path = "";
  for (let index = 0; (index + 1) * BAR_STEP <= width; index++) {
    const start = index * secondsPerBar;
    if (start < from || start >= to) continue;
    const first = Math.floor(start * PEAKS_PER_SECOND);
    const last = Math.max(first + 1, Math.floor((start + secondsPerBar) * PEAKS_PER_SECOND));
    let peak = 0;
    for (let place = first; place < last; place++) peak = Math.max(peak, sound.peaks[place] ?? 0);
    if (peak <= SILENCE) continue;
    const length = Math.max(1, peak * room - 1);
    const x = index * BAR_STEP + 1;
    path +=
      side === "both"
        ? `M${x} ${(middle - length).toFixed(1)}V${(middle + length).toFixed(1)}`
        : side === "above"
          ? `M${x} ${middle - 2}V${(middle - 1 - length).toFixed(1)}`
          : `M${x} ${middle + 2}V${(middle + 1 + length).toFixed(1)}`;
  }
  return path;
}

/** Only this follows each frame while a sound plays, so nothing else is drawn again for that. */
function usePlayhead(time: number, end: number, readTime: (() => number | undefined) | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  const readTimeRef = useRef(readTime);
  useEffect(() => {
    readTimeRef.current = readTime;
  });
  const follows = readTime !== undefined;
  useLayoutEffect(() => {
    const place = (seconds: number) =>
      ref.current?.style.setProperty(
        "transform",
        `translateX(${Math.min(1, Math.max(0, seconds / end)) * 100}%)`,
      );
    if (!follows) {
      place(time);
      return;
    }
    let frame = 0;
    const follow = () => {
      place(readTimeRef.current?.() ?? time);
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [time, end, follows]);
  return ref;
}

type SoundWaveProps = {
  /** The original's sound, above the line. Leave it out where there is only one sound. */
  original?: WaveSound;
  /** The translation's sound, below the line. Leave it out where there is only one sound. */
  translation?: WaveSound;
  /** The seconds that the whole width stands for, for both sounds. */
  duration: number;
  /** Which one people hear. It is strong and the other is pale. */
  heard?: HeardSound;
  /** The color of whoever speaks the translation. */
  speaker?: SpeakerColor;
  size?: keyof typeof SIZES;
  /** Where the playhead is, in seconds. */
  time?: number;
  /** Pass it while the sound plays, so that the playhead glides instead of hopping. */
  readTime?: () => number | undefined;
} & (
  | {
      /** What moving through the sound does, such as "Video playhead". */
      label: string;
      onSeek: (time: number) => void;
      disabled?: boolean;
    }
  /** Without `onSeek` the wave is decoration, and screen readers skip it. */
  | { label?: undefined; onSeek?: undefined; disabled?: undefined }
);

/**
 * Sound, drawn the same way everywhere: the original above a line, its translation below it, on one
 * scale, so that people see which one runs too long. That part is amber. A sound on its own is on
 * both sides of the line. Time runs left to right in right-to-left languages too.
 */
export function SoundWave({
  original,
  translation,
  duration,
  heard = "translation",
  speaker = "blue",
  size = "medium",
  time,
  readTime,
  label,
  onSeek,
  disabled,
}: SoundWaveProps) {
  const [width, setWidth] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const end = duration > 0 ? duration : 1;
  const playheadRef = usePlayhead(time ?? 0, end, readTime);
  const { height, className } = SIZES[size];
  const isPair = original !== undefined && translation !== undefined;

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => setWidth(root.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  const paths = useMemo(() => {
    if (!width) return null;
    const base = { width, height, seconds: end };
    const above = typeof original === "object" ? original : null;
    const below = typeof translation === "object" ? translation : null;
    const limit = above && below && secondsTooLong(above, below) > 0 ? above.duration : Infinity;
    return {
      original: above && barsPath(above, { ...base, side: isPair ? "above" : "both" }),
      translation:
        below && barsPath(below, { ...base, side: isPair ? "below" : "both", to: limit }),
      tooLong:
        below && limit < Infinity ? barsPath(below, { ...base, side: "below", from: limit }) : null,
    };
  }, [original, translation, width, height, end, isPair]);

  const isPale = (side: HeardSound) => isPair && heard !== side;
  return (
    <div
      ref={rootRef}
      dir="ltr"
      data-slot="sound-wave"
      className={cn("relative w-full min-w-0", className)}
    >
      <svg aria-hidden className="absolute inset-0 size-full" strokeWidth={2} strokeLinecap="round">
        <line
          x1="0"
          x2="100%"
          y1={height / 2}
          y2={height / 2}
          strokeWidth={1}
          className="stroke-chart-other opacity-50"
        />
        {/* Fades in once the file is read. Changing what people hear is instant: S does it too. */}
        {paths?.original ? (
          <path
            d={paths.original}
            className={cn("stroke-chart-other", FADE_IN, isPale("original") && "opacity-55")}
          />
        ) : null}
        {paths?.translation ? (
          <path
            d={paths.translation}
            className={cn(SPEAKER_STROKES[speaker], FADE_IN, isPale("translation") && "opacity-50")}
          />
        ) : null}
        {paths?.tooLong ? (
          <path
            d={paths.tooLong}
            className={cn("stroke-warning-solid", FADE_IN, isPale("translation") && "opacity-50")}
          />
        ) : null}
      </svg>
      {size === "large" ? (
        <>
          <WaveNote sound={original} side={isPair ? "above" : "both"} />
          <WaveNote sound={translation} side={isPair ? "below" : "both"} />
        </>
      ) : null}
      {onSeek ? (
        <input
          type="range"
          dir="ltr"
          min={0}
          max={end}
          step={0.1}
          value={Math.min(time ?? 0, end)}
          disabled={disabled}
          onChange={(event) => onSeek(Number(event.target.value))}
          aria-label={label}
          aria-valuetext={mediaTime(time ?? 0, { tenths: true })}
          // The browser keeps the middle of its thumb half a thumb away from the ends of the track.
          className="peer absolute inset-y-0 -left-2 m-0 h-full w-[calc(100%+1rem)] cursor-pointer opacity-0 disabled:cursor-default"
        />
      ) : null}
      {time === undefined ? null : (
        <div
          ref={playheadRef}
          aria-hidden
          data-slot="sound-playhead"
          className="pointer-events-none absolute inset-0 before:absolute before:-inset-y-0.5 before:left-0 before:w-0.5 before:-translate-x-1/2 before:rounded-full before:bg-foreground peer-focus-visible:before:outline-2 peer-focus-visible:before:outline-offset-1 peer-focus-visible:before:outline-ring"
        >
          {size === "small" ? null : (
            <span className="absolute -top-1 left-0 size-2 -translate-x-1/2 rounded-full bg-foreground" />
          )}
        </div>
      )}
    </div>
  );
}

const NOTE_PLACES = {
  above: "top-0 h-1/2",
  below: "bottom-0 h-1/2",
  both: "inset-y-0",
} as const;

/** Says why one side is empty. */
function WaveNote({
  sound,
  side,
}: {
  sound: WaveSound | undefined;
  side: keyof typeof NOTE_PLACES;
}): ReactNode {
  if (sound !== "loading" && sound !== "none") return null;
  return (
    <span
      className={cn(
        "pointer-events-none absolute left-2 flex items-center text-xs text-muted-foreground",
        NOTE_PLACES[side],
      )}
    >
      <FormattedMessage {...messages[sound]} />
    </span>
  );
}
