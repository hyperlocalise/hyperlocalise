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
import { MicrophoneIcon, StopCircleIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { aiCostHint, isOutOfCredit, NoAiCredit } from "@/components/ui/ai-cost";
import { Button } from "@/components/ui/button";
import { Language } from "@/components/ui/language";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { useIsMac } from "@/hooks/use-is-mac";
import { useSmallAiCost } from "@/packages/ai/pricing-small-actions/small-ai-costs";
import {
  failureReason,
  useContentEditorFailures,
} from "@/packages/content-editor/showing-failures/failures";
import { isCommentInputFocused } from "@/packages/content-editor/using-shortcuts/comment-input-focus";
import { getCatShortcutHotkey } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import { ContentEditorEditorShortcutKbd } from "@/packages/content-editor/using-shortcuts/shortcut-kbd";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { dictateButtonMessages as messages } from "./dictate-button.messages";
import { useDictation, type InsertSpokenText, type Transcribe } from "./dictation";
import {
  MAX_SPEECH_SECONDS,
  recorderAvailability,
  recordSpeech,
  type SpeechRecording,
} from "./record-speech";

type DictateButtonProps = {
  segment: ContentEditorSegment;
  /** Filled in by the translation field, with `spokenTextRef`. */
  insertRef: RefObject<InsertSpokenText | null>;
  /** Words to expect. Asked for when the recording ends, because glossary terms load later. */
  getPhrases?: () => string[];
  disabled?: boolean;
  /** `labelled` says "Dictate". The others are icons, for a row's toolbar and for a Compact row. */
  look: "labelled" | "icon" | "smallIcon";
};

/** Whether a `DictateButton` shows: the browser can record, and dictation is on here. */
export function useCanDictate() {
  const canRecord = useSyncExternalStore(...recorderAvailability);
  return useDictation() !== null && canRecord;
}

/** Speaks a translation instead of typing it. Shows nothing where that isn't possible. */
export function DictateButton(props: DictateButtonProps) {
  const transcribe = useDictation();
  const canDictate = useCanDictate();
  if (!transcribe || !canDictate) return null;
  const { id, targetLocale } = props.segment;
  // A new button for every string, so moving on throws away what was being said for the last one.
  return <Dictate key={`${id}:${targetLocale}`} {...props} transcribe={transcribe} />;
}

type Step = "idle" | "starting" | "recording" | "transcribing";

function Dictate({
  segment,
  insertRef,
  getPhrases,
  disabled = false,
  look,
  transcribe,
}: DictateButtonProps & { transcribe: Transcribe }) {
  const intl = useIntl();
  const isMac = useIsMac();
  const failures = useContentEditorFailures();
  const cost = useSmallAiCost("dictation");
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [step, setStep] = useState<Step>("idle");
  const [seconds, setSeconds] = useState(0);
  const recording = useRef<SpeechRecording | null>(null);
  /** Aborted once the current dictation is cancelled, or its string is left. */
  const attempt = useRef<AbortController | null>(null);

  const isOpen = useRef(true);

  const cancel = () => {
    attempt.current?.abort();
    recording.current?.cancel();
    recording.current = null;
  };
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
      cancel();
    };
  }, []);

  const showFailure = (
    title: keyof typeof messages,
    reason: string | undefined,
    retry?: () => void,
  ) => {
    failures.showOnString(segment.id, {
      title: intl.formatMessage(messages[title]),
      reason,
      action: retry && { label: intl.formatMessage(messages.tryAgain), onClick: retry },
    });
  };

  const send = async (audio: Blob) => {
    // Its notice can outlast the string, whose field may show another string by now.
    if (!isOpen.current) return;
    const { signal } = (attempt.current = new AbortController());
    failures.clearString(segment.id);
    setStep("transcribing");
    try {
      const text = await transcribe({
        sourcePath: segment.sourcePath,
        targetLocale: segment.targetLocale,
        audio,
        phrases: getPhrases?.() ?? [],
        signal,
      });
      if (signal.aborted) return;
      if (!text.trim()) {
        showFailure("noSpeech", intl.formatMessage(messages.noSpeechReason));
      } else {
        const { activeElement } = document;
        insertRef.current?.(text, {
          // Not when the person has gone on to type somewhere else.
          focus: activeElement === buttonRef.current || activeElement === document.body,
        });
      }
    } catch (error) {
      if (signal.aborted) return;
      showFailure("transcribeFailed", failureReason(error), () => void send(audio));
    }
    setStep("idle");
  };

  const start = async () => {
    const { signal } = (attempt.current = new AbortController());
    failures.clearString(segment.id);
    setSeconds(0);
    setStep("starting");
    try {
      const started = await recordSpeech();
      if (signal.aborted) {
        started.cancel();
        return;
      }
      recording.current = started;
      setStep("recording");
    } catch (error) {
      if (signal.aborted) return;
      const name = error instanceof DOMException ? error.name : "";
      showFailure(
        "microphoneFailed",
        intl.formatMessage(
          name === "NotAllowedError" || name === "SecurityError"
            ? messages.microphoneRefused
            : name === "NotFoundError" || name === "OverconstrainedError"
              ? messages.microphoneMissing
              : messages.microphoneBusy,
        ),
      );
      setStep("idle");
    }
  };

  const finish = async () => {
    const finished = recording.current;
    const signal = attempt.current?.signal;
    if (!finished) return;
    recording.current = null;
    setStep("transcribing");
    try {
      const audio = await finished.finish();
      if (signal?.aborted) return;
      if (audio) {
        await send(audio);
        return;
      }
      showFailure("noSpeech", intl.formatMessage(messages.noSpeechReason));
    } catch {
      if (signal?.aborted) return;
      showFailure("transcribeFailed", undefined);
    }
    setStep("idle");
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  const isRecording = step === "recording";
  useEffect(() => {
    if (!isRecording) return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setSeconds(elapsed);
      if (elapsed >= MAX_SPEECH_SECONDS) void finishRef.current();
    }, 250);
    // Before the editor's own Escape, which closes the string.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
      setStep("idle");
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", onKeyDown, { capture: true });
    };
  }, [isRecording]);

  const isPending = step === "starting" || step === "transcribing";
  const isDisabled = !isRecording && (disabled || isOutOfCredit(cost));
  const toggle = () => {
    if (isPending || isDisabled) return;
    void (isRecording ? finish() : start());
  };
  useHotkeys(getCatShortcutHotkey("dictate"), () => !isCommentInputFocused() && toggle(), {
    enableOnContentEditable: true,
    enableOnFormTags: true,
    preventDefault: true,
  });

  const label = intl.formatMessage(isRecording ? messages.stop : messages.dictate);
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const iconSize = look === "icon" ? "size-3.5" : "size-3";
  const isIcon = look !== "labelled";

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            ref={buttonRef}
            type="button"
            variant={isRecording ? "secondary" : "ghost"}
            // The time needs the width of a button with text.
            size={isIcon && !isRecording ? (look === "icon" ? "icon-xs" : "icon-2xs") : "xs"}
            onClick={toggle}
            disabled={isDisabled}
            pending={isPending}
            pendingLabel={
              step === "transcribing" && !isIcon ? (
                <FormattedMessage {...messages.transcribing} />
              ) : undefined
            }
            aria-label={isIcon ? label : undefined}
          />
        }
      >
        {isRecording ? (
          <>
            <StopCircleIcon className={iconSize} weight="fill" aria-hidden />
            {isIcon ? null : label}
            <Text tagName="span" size="inherit" numeric="tabular" aria-hidden>
              {time}
            </Text>
          </>
        ) : (
          <>
            <MicrophoneIcon className={iconSize} aria-hidden />
            {isIcon ? null : label}
          </>
        )}
        {isIcon ? null : <ContentEditorShortcutHint shortcut="dictate" />}
      </TooltipTrigger>
      <TooltipContent>
        <Rows spacing="0.25u">
          {isRecording ? (
            <FormattedMessage {...messages.stopHint} />
          ) : (
            <FormattedMessage
              {...messages.dictateHint}
              values={{ language: <Language locale={segment.targetLocale} /> }}
            />
          )}
          {isOutOfCredit(cost) ? <NoAiCredit cost={cost} link={false} /> : aiCostHint(cost)}
        </Rows>
        <ContentEditorEditorShortcutKbd shortcut="dictate" isMac={isMac} />
      </TooltipContent>
    </Tooltip>
  );
}
