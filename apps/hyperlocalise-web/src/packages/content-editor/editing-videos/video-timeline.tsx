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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { LanguageFlag } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { SoundWave, type HeardSound, type WaveSound } from "@/components/ui/sound-wave";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { mediaTime } from "@/lib/primitives/media/media-time";
import { secondsTooLong } from "@/lib/primitives/media/sound-peaks";
import { cn } from "@/lib/primitives/cn";
import type { VideoTextElement } from "@/lib/projects/files/video-refinements";
import { imageTextListMessages } from "@/packages/content-editor/editing-images/image-text-list.messages";
import type { ImageTextState } from "@/packages/content-editor/editing-images/image-text-state";
import { TextNumber } from "@/packages/content-editor/editing-images/text-number";
import { videoTimelineMessages as messages } from "./video-timeline.messages";
import { isAtMoment, markLines, videoMoments, videoTextLonger } from "./video-text-state";
import { videoWorkspaceMessages } from "./video-workspace.messages";

/** Marks closer than this part of the timeline go on different lines. */
const MARK_GAP = 0.14;
const MARK_LINES = 4;

const timecode = (seconds: number) => mediaTime(seconds, { tenths: true });

/** One of the two languages of the video. */
export type TimelineSound = { locale: string; sound: WaveSound };

/**
 * The buttons of the player, the sound of the original above that of the translation, and a mark
 * for each moment with text.
 */
export function VideoTimeline({
  time: currentTime,
  duration,
  isPlaying,
  hasSound,
  disabled,
  original,
  translation,
  heard,
  onHeardChange,
  elements,
  selectedId = null,
  stateOf,
  onSeek,
  onPlayPause,
  onSoundChange,
  onFullscreen,
  onOpenText,
  readTime,
}: {
  time: number;
  duration: number;
  isPlaying: boolean;
  hasSound: boolean;
  disabled: boolean;
  original: TimelineSound;
  /** Null for a video that is not translated yet. */
  translation: TimelineSound | null;
  /** The language that people watch and hear. */
  heard: HeardSound;
  onHeardChange: (heard: HeardSound) => void;
  /** In time order, as in the list. */
  elements: VideoTextElement[];
  /** The text people picked, on the picture or in the list. */
  selectedId?: string | null;
  stateOf: (element: VideoTextElement) => ImageTextState | null;
  onSeek: (time: number) => void;
  onPlayPause: () => void;
  onSoundChange: (hasSound: boolean) => void;
  onFullscreen: () => void;
  onOpenText: (id: string, byPointer: boolean) => void;
  /** Where the video is right now, between two changes of `time`. */
  readTime: () => number | undefined;
}) {
  const intl = useIntl();
  const end = duration || 1;
  const tooLong =
    typeof original.sound === "object" && typeof translation?.sound === "object"
      ? secondsTooLong(original.sound, translation.sound)
      : 0;
  const moments = videoMoments(elements);
  const lines = markLines(
    moments.map(({ timestamp }) => Math.min(1, timestamp / end)),
    MARK_GAP,
    MARK_LINES,
  );
  return (
    <Box
      tagName="section"
      display="flex"
      flexDirection="column"
      spacing="1u"
      border="standard"
      borderTone="faint"
      background="surface"
      paddingX="2u"
      paddingY="1.5u"
      aria-label={intl.formatMessage(videoWorkspaceMessages.timeline)}
    >
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Button
          size="icon"
          shape="pill"
          disabled={disabled}
          aria-label={intl.formatMessage(isPlaying ? messages.pause : messages.play)}
          onClick={onPlayPause}
        >
          {isPlaying ? <PauseIcon weight="fill" /> : <PlayIcon weight="fill" />}
        </Button>
        <Text tagName="span" size="small" numeric="tabular">
          <bdi dir="ltr">
            {timecode(currentTime)} / {timecode(duration)}
          </bdi>
        </Text>
        {translation ? (
          <SegmentedControl
            size="compact"
            aria-label={intl.formatMessage(messages.language)}
            value={heard}
            onValueChange={onHeardChange}
          >
            <SegmentedControlItem value="original">
              <LanguageOption locale={original.locale} />
            </SegmentedControlItem>
            <SegmentedControlItem value="translation">
              <LanguageOption locale={translation.locale} />
            </SegmentedControlItem>
          </SegmentedControl>
        ) : null}
        {tooLong ? (
          <StatusBadge status="problem">
            <FormattedMessage
              {...messages.tooLong}
              values={{
                length:
                  tooLong < 60
                    ? intl.formatNumber(tooLong, {
                        style: "unit",
                        unit: "second",
                        unitDisplay: "narrow",
                        maximumFractionDigits: 1,
                      })
                    : mediaTime(tooLong),
              }}
            />
          </StatusBadge>
        ) : null}
        <Box pushToEnd display="flex" alignY="center" spacing="0.5u">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={intl.formatMessage(hasSound ? messages.mute : messages.unmute)}
            onClick={() => onSoundChange(!hasSound)}
          >
            {hasSound ? <SpeakerHighIcon /> : <SpeakerSlashIcon />}
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            disabled={disabled}
            aria-label={intl.formatMessage(messages.fullscreen)}
            onClick={onFullscreen}
          >
            <ArrowsOutSimpleIcon />
          </Button>
        </Box>
      </Row>
      {/* oxlint-disable-next-line hyperlocalise/no-raw-html -- the marks line up with the wave beside the names */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 pt-1">
        <Box display="flex" flexDirection="column" minWidth="0">
          <WaveName locale={original.locale}>
            <FormattedMessage {...videoWorkspaceMessages.original} />
          </WaveName>
          {translation ? (
            <WaveName locale={translation.locale}>
              <FormattedMessage {...videoWorkspaceMessages.translated} />
            </WaveName>
          ) : null}
        </Box>
        <SoundWave
          size="large"
          original={original.sound}
          translation={translation?.sound}
          duration={duration}
          heard={heard}
          time={currentTime}
          readTime={isPlaying ? readTime : undefined}
          label={intl.formatMessage(videoWorkspaceMessages.seek)}
          disabled={disabled}
          onSeek={onSeek}
        />
        {duration && moments.length ? (
          // oxlint-disable-next-line hyperlocalise/no-raw-html -- as high as its lines of marks
          <div
            dir="ltr"
            className="relative col-start-2"
            style={{ height: `${(Math.max(...lines) + 1) * 1.75}rem` }}
          >
            {moments.map((moment, index) => {
              const states = moment.elements.map(stateOf);
              const state = states.find((each) => each === "outdated") ?? states[0] ?? null;
              const mayNotFit = moment.elements.some(
                (element) => videoTextLonger(element) !== null,
              );
              const stateNames = [
                state && imageTextListMessages[state],
                mayNotFit && imageTextListMessages.mayNotFit,
              ]
                .filter((message) => !!message)
                .map((message) => intl.formatMessage(message));
              const first = intl.formatNumber(moment.first + 1);
              const last = intl.formatNumber(moment.first + moment.elements.length);
              const isRange = moment.elements.length > 1;
              const range = intl.formatMessage(messages.range, { first, last });
              const time = timecode(moment.timestamp);
              const name = isRange
                ? intl.formatMessage(messages.markOfSeveral, { range, time })
                : intl.formatMessage(messages.markOfOne, { index: first, time });
              const position = Math.min(1, moment.timestamp / end);
              return (
                <button
                  key={moment.elements[0]!.id}
                  type="button"
                  data-slot="media-mark"
                  aria-label={
                    stateNames.length === 0
                      ? name
                      : intl.formatMessage(messages.markWithState, {
                          mark: name,
                          state: intl.formatList(stateNames, { type: "unit" }),
                        })
                  }
                  aria-current={isAtMoment(moment.elements[0]!, currentTime) || undefined}
                  onClick={(event) => onOpenText(moment.elements[0]!.id, event.detail > 0)}
                  className={cn(
                    "absolute flex h-6 min-w-6 -translate-x-1/2 items-center justify-center rounded-full transition-[scale] duration-feedback ease-out-quint motion-safe:active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-ring",
                  )}
                  style={{
                    left: `clamp(0.5rem, ${position * 100}%, 100% - 0.5rem)`,
                    top: `${lines[index]! * 1.75}rem`,
                  }}
                >
                  <TextNumber
                    state={state}
                    mayNotFit={mayNotFit}
                    isPicked={moment.elements.some(({ id }) => id === selectedId)}
                    onPicture
                  >
                    {isRange ? range : first}
                  </TextNumber>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </Box>
  );
}

/** A language with its name, or only its flag on a phone. */
function LanguageOption({ locale }: { locale: string }) {
  const intl = useIntl();
  return (
    <>
      <LanguageFlag locale={locale} />
      {/* oxlint-disable-next-line hyperlocalise/require-language-cue -- its flag is beside it */}
      <VisuallyHidden below="small">{formatLocaleDisplayName(intl, locale)}</VisuallyHidden>
    </>
  );
}

/** Names one half of the wave. The switch above has the names of the languages. */
function WaveName({ locale, children }: { locale: string; children: ReactNode }) {
  return (
    <Box display="flex" flexSize="grow" alignY="center" spacing="0.5u">
      <LanguageFlag locale={locale} />
      <Text tagName="span" size="xsmall" weight="medium">
        {children}
      </Text>
    </Box>
  );
}
