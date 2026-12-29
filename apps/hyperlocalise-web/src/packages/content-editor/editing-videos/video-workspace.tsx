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
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { FormattedMessage, useIntl } from "react-intl";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import {
  AiCostLine,
  AiCostWarning,
  aiCreditWayOut,
  isOutOfCredit,
  isShortOfCredit,
  StartAnyway,
  type AiCost,
} from "@/components/ui/ai-cost";
import { PlanWayOutButton } from "@/components/ui/plan-limit";
import { Button } from "@/components/ui/button";
import { LockedNote } from "@/components/ui/locked";
import { AskReviewerNote } from "@/packages/content-editor/translating-media/ask-reviewer-note";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useSoundPeaks } from "@/components/ui/use-sound-peaks";
import { cn } from "@/lib/primitives/cn";
import { claimPlayback } from "@/lib/primitives/media/one-at-a-time";
import { preferredScrollBehavior } from "@/lib/primitives/scroll-behavior";
import type { ImageTextRegion } from "@/lib/projects/files/image-text-layers";
import {
  MAX_VIDEO_REFINEMENT_LENGTH,
  MAX_VIDEO_TEXT_ELEMENTS,
  videoRefinementInstructions,
  type VideoTextElement,
} from "@/lib/projects/files/video-refinements";
import {
  NextStep,
  PictureStudio,
  type StudioLanguages,
} from "@/packages/content-editor/arranging-pictures/picture-studio";
import type { StudioViews } from "@/packages/content-editor/arranging-pictures/use-studio-keys";
import { AgentWordChange } from "@/packages/content-editor/asking-the-agent/agent-word-change";
import { AskAgent } from "@/packages/content-editor/asking-the-agent/ask-agent";
import { useAgentWords } from "@/packages/content-editor/asking-the-agent/use-agent-words";
import type { PictureAgent } from "@/packages/content-editor/asking-the-agent/word-changes";
import { imageTextFieldId } from "@/packages/content-editor/editing-images/image-text-list";
import { imageViewerMessages } from "@/packages/content-editor/editing-images/image-viewer.messages";
import { TextFrames, textFrameId } from "@/packages/content-editor/editing-images/text-frames";
import {
  HOLD_TO_COMPARE_KEY,
  useHoldToCompare,
} from "@/packages/content-editor/editing-images/use-hold-to-compare";
import { useVideoRefinements } from "./use-video-refinements";
import { ContentEditorVideoInspector } from "./video-inspector";
import type { VideoRefinementRequests } from "./video-refinement-requests";
import { VideoStage, VideoTitle } from "./video-stage";
import { videoSourceFieldId } from "./video-text-list";
import { inTimeOrder, isAtMoment, videoTextLonger, videoTextState } from "./video-text-state";
import { VideoTimeline } from "./video-timeline";
import { videoWorkspaceMessages as messages } from "./video-workspace.messages";

/** Finds the text in one frame of a video, given as a data URL of a PNG. */
export type FindFrameText = (
  input: { timestamp: number; frame: string },
  signal: AbortSignal,
) => Promise<{ timestamp: number; regions: ImageTextRegion[] }>;

type VideoRole = "source" | "target";

/**
 * A video beside its translation, with every text on screen in a list next to them. Give it a new
 * `key` for another video or language.
 */
export function ContentEditorVideoWorkspace(props: {
  sourceSrc: string | null;
  targetSrc: string | null;
  sourceLocale: string;
  targetLocale: string;
  sourcePaneVisible: boolean;
  canEdit: boolean;
  /** `canEdit` is false because the translation is approved and the person cannot approve it. */
  needsReviewer?: boolean;
  isBusy: boolean;
  isLoading: boolean;
  actions: ReactNode;
  /** The video in every language, beside the stage. */
  languages?: StudioLanguages;
  /** How much room the picture gets. */
  views?: StudioViews;
  /** Whom to ask for other words. */
  agent?: PictureAgent;
  onDirtyChange: (dirty: boolean) => void;
  onRegenerate?: (input: { instructions?: string }) => void | Promise<void>;
  /** How to find the text in a frame, or null for a video the app does not keep. */
  findFrameTextFor?: (src: string | null) => FindFrameText | null;
  /**
   * How to load and save what people want from one language, or null for a video the app does not
   * keep. Without it, that is gone when people leave.
   */
  refinementRequestsFor?: (src: string | null, locale: string) => VideoRefinementRequests | null;
  /** Why the app refused the work, such as a used up AI credit. Trying again does not help then. */
  describeRefusal?: (cause: unknown) => string | null;
  /** What one video costs, and the AI credit left. */
  aiCost?: AiCost | null;
}) {
  const { findFrameTextFor, sourceSrc, targetSrc, targetLocale } = props;
  const intl = useIntl();
  const listId = useId();
  const sourceRef = useRef<HTMLVideoElement>(null);
  const targetRef = useRef<HTMLVideoElement>(null);
  const pauseBothRef = useRef(() => {
    sourceRef.current?.pause();
    targetRef.current?.pause();
  });
  const requestRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(false);
  const generatingRef = useRef(false);
  const refinements = useVideoRefinements(
    () => props.refinementRequestsFor?.(sourceSrc, targetLocale) ?? null,
  );
  const { draft, setDraft, isUnsaved } = refinements;
  const [view, setView] = useState<VideoRole>(targetSrc ? "target" : "source");
  const [tab, setTab] = useState("text");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [durations, setDurations] = useState({ source: 0, target: 0 });
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasSound, setHasSound] = useState(true);
  const [showFrames, setShowFrames] = useState(true);
  const [extracting, setExtracting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mediaErrors, setMediaErrors] = useState({ source: false, target: false });
  const [findFrameText, setFindFrameText] = useState<FindFrameText | null>(null);
  const [loadedSource, setLoadedSource] = useState(false);
  const [observedTarget, setObservedTarget] = useState(targetSrc);
  if (observedTarget !== targetSrc) {
    setObservedTarget(targetSrc);
    setMediaErrors((current) => ({ ...current, target: false }));
    if (targetSrc) setView("target");
  }
  // A translation may be longer, and people have to reach its end.
  const duration = Math.max(durations.source, targetSrc ? durations.target : 0);
  const sourceSound = useSoundPeaks(sourceSrc);
  const targetSound = useSoundPeaks(targetSrc);
  const dirty = !refinements.isApplied;
  const busy = props.isBusy || generating || extracting || refinements.status === "loading";
  const hasLoadFailed = refinements.failure === "load" || refinements.failure === "conflict";
  const editable = props.canEdit && Boolean(props.onRegenerate) && !busy;
  const instructions = videoRefinementInstructions(draft);
  const tooLong = instructions.length > MAX_VIDEO_REFINEMENT_LENGTH;
  const displaySource = view === "source" || !targetSrc;
  const activeRole: VideoRole = displaySource ? "source" : "target";
  const comparison = props.sourcePaneVisible && Boolean(targetSrc);
  const canCompare = Boolean(sourceSrc && !displaySource);
  const compare = useHoldToCompare(canCompare);
  const stateOf = (element: VideoTextElement) => (targetSrc ? videoTextState(element) : null);
  // Also what people saved earlier and never generated.
  const needsVersion = dirty || draft.elements.some((element) => stateOf(element) === "outdated");
  const framed = isPlaying ? [] : draft.elements.filter((element) => isAtMoment(element, time));

  // A text that stays as it is has no words to change.
  const agentTexts = draft.elements.flatMap((element, index) =>
    element.keepOriginal
      ? []
      : [
          {
            id: element.id,
            number: index + 1,
            source: element.text,
            translation: element.replacement,
            isPicked: element.id === selectedId,
          },
        ],
  );
  const agentWords = useAgentWords({
    agent: props.agent,
    texts: agentTexts,
    canChange: !busy && !hasLoadFailed,
    onChange: (words) => {
      const texts = new Map(words.map(({ id, text }) => [id, text]));
      setDraft({
        ...draft,
        elements: draft.elements.map((element) => ({
          ...element,
          replacement: texts.get(element.id) ?? element.replacement,
        })),
      });
    },
  });

  useEffect(() => {
    mountedRef.current = true;
    setFindFrameText(() => findFrameTextFor?.(sourceSrc) ?? null);
    return () => {
      mountedRef.current = false;
      requestRef.current?.abort();
    };
  }, [sourceSrc, findFrameTextFor]);
  useEffect(() => {
    props.onDirtyChange(dirty || generating || extracting || props.isLoading || mediaErrors.target);
    return () => props.onDirtyChange(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the props it reads are listed
  }, [dirty, generating, extracting, props.isLoading, mediaErrors.target, props.onDirtyChange]);
  // What is saved is still here tomorrow, so only the rest is worth a warning.
  const losesWork = refinements.canSave ? isUnsaved : dirty;
  useEffect(() => {
    if (!losesWork) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [losesWork]);

  // The original is heard as well as seen while people compare. Side by side it is only heard.
  useEffect(() => {
    const [source, target] = [sourceRef.current, targetRef.current];
    if (!compare.held || !isPlaying || !source || !target) return;
    source.currentTime = target.currentTime;
    source.play().catch(() => undefined);
    return () => source.pause();
  }, [compare.held, isPlaying]);

  const videoOf = (role: VideoRole) => (role === "source" ? sourceRef : targetRef).current;

  function seek(timestamp: number) {
    const next = Math.max(0, Math.min(duration || timestamp, timestamp));
    setTime(next);
    for (const video of [sourceRef.current, targetRef.current]) {
      if (video && video.readyState >= 1 && Number.isFinite(video.duration)) {
        video.pause();
        video.currentTime = Math.min(next, video.duration);
      }
    }
  }
  /** The video goes to the moment of this text. */
  function selectText(id: string) {
    setSelectedId(id);
    const element = draft.elements.find((item) => item.id === id);
    if (element) seek(element.timestamp);
  }
  function focusField(id: string, elementId: string, byPointer: boolean) {
    const field =
      document.getElementById(id) ?? document.getElementById(videoSourceFieldId(listId, elementId));
    field?.focus({ preventScroll: true });
    field?.closest("li")?.scrollIntoView({
      block: "nearest",
      behavior: byPointer ? preferredScrollBehavior() : "auto",
    });
  }
  /** Goes to the translation of a text, from its frame, its mark or the text before it. */
  function openText(id: string, byPointer: boolean) {
    // At once: the list may be behind the other tab, and focus can only go to what is there.
    flushSync(() => {
      setTab("text");
      setSelectedId(id);
    });
    focusField(imageTextFieldId(listId, id), id, byPointer);
    selectText(id);
  }
  function addText() {
    const element: VideoTextElement = {
      id: crypto.randomUUID(),
      timestamp: time,
      text: "",
      replacement: "",
      keepOriginal: false,
    };
    flushSync(() => {
      setDraft({ ...draft, elements: inTimeOrder([...draft.elements, element]) });
      setSelectedId(element.id);
    });
    focusField(videoSourceFieldId(listId, element.id), element.id, true);
  }
  function play(role: VideoRole) {
    claimPlayback(pauseBothRef.current);
    // It can't play when the file is broken, which the video itself reports.
    videoOf(role)
      ?.play()
      .catch(() => setIsPlaying(false));
  }
  /** Goes on at the same moment, and keeps playing. */
  function changeView(value: VideoRole) {
    seek(videoOf(activeRole)?.currentTime ?? time);
    setView(value);
    if (isPlaying) play(value);
  }
  function togglePlaying() {
    const video = videoOf(activeRole);
    if (!video) return;
    if (!video.paused) {
      video.pause();
      return;
    }
    videoOf(displaySource ? "target" : "source")?.pause();
    play(activeRole);
  }
  function updateTime(role: VideoRole, currentTime: number) {
    if (activeRole !== role) return;
    setTime(currentTime);
    const other = videoOf(role === "source" ? "target" : "source");
    if (
      other &&
      other.readyState >= 1 &&
      Number.isFinite(other.duration) &&
      Math.abs(other.currentTime - currentTime) > 0.25
    )
      other.currentTime = Math.min(currentTime, other.duration);
  }
  async function extract() {
    const video = sourceRef.current;
    // A frame that is still loading is waited for below, so that the button never does nothing.
    if (!findFrameText || !video || !editable || requestRef.current || video.readyState < 1) return;
    seek(time);
    // Capture the source's actual decoded frame, never a translated preview frame.
    const timestamp = video.currentTime;
    const controller = new AbortController();
    requestRef.current = controller;
    setExtracting(true);
    setError(null);
    setNotice(null);
    try {
      if (video.seeking) {
        await new Promise<void>((resolve, reject) => {
          const cleanup = () => {
            clearTimeout(timeout);
            video.removeEventListener("seeked", done);
            controller.signal.removeEventListener("abort", abort);
          };
          const done = () => {
            cleanup();
            resolve();
          };
          const abort = () => {
            cleanup();
            reject(new Error("aborted"));
          };
          const timeout = setTimeout(abort, 5000);
          video.addEventListener("seeked", done, { once: true });
          controller.signal.addEventListener("abort", abort, { once: true });
        });
      }
      const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const context = canvas.getContext("2d");
      if (!context || !canvas.width || !canvas.height) throw new Error("frame_unavailable");
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const frameText = await findFrameText(
        { timestamp, frame: canvas.toDataURL("image/png") },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const remaining = MAX_VIDEO_TEXT_ELEMENTS - draft.elements.length;
      const listed = draft.elements.filter((element) => isAtMoment(element, frameText.timestamp));
      const found = frameText.regions.filter(
        ({ text }) => !listed.some((element) => element.text.trim() === text.trim()),
      );
      const elements = found.slice(0, remaining).map((region) => ({
        id: crypto.randomUUID(),
        timestamp: frameText.timestamp,
        text: region.text,
        bounds: region.bounds,
        replacement: "",
        keepOriginal: false,
      }));
      if (elements[0]) {
        const next = { ...draft, elements: inTimeOrder([...draft.elements, ...elements]) };
        setDraft(next);
        setSelectedId(elements[0].id);
        // Finding text costs AI credit, so it is kept even if people leave now.
        await refinements.save(next);
      }
      if (!elements.length) {
        setNotice(
          intl.formatMessage(frameText.regions.length ? messages.noNewText : messages.noText),
        );
      } else if (found.length > remaining)
        setNotice(intl.formatMessage(messages.limit, { count: MAX_VIDEO_TEXT_ELEMENTS }));
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(props.describeRefusal?.(cause) ?? intl.formatMessage(messages.extractError));
      }
    } finally {
      requestRef.current = null;
      if (!controller.signal.aborted) setExtracting(false);
    }
  }
  async function generate() {
    if (!props.onRegenerate || !editable || tooLong || generatingRef.current) return;
    generatingRef.current = true;
    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      if (isUnsaved && !(await refinements.save())) return;
      await props.onRegenerate({ instructions });
      await refinements.markMade(draft);
      // The new video has them.
      agentWords.keepAll();
      if (mountedRef.current) setView("target");
    } catch (cause) {
      if (mountedRef.current) {
        setError(props.describeRefusal?.(cause) ?? intl.formatMessage(messages.generateError));
      }
    } finally {
      generatingRef.current = false;
      if (mountedRef.current) setGenerating(false);
    }
  }
  function renderVideo(role: VideoRole) {
    const source = role === "source";
    const active = role === activeRole;
    if (!source && !targetSrc) return null;
    const isPeeking = source && compare.held;
    return (
      <VideoStage
        videoRef={source ? sourceRef : targetRef}
        src={source ? sourceSrc : targetSrc}
        title={intl.formatMessage(source ? messages.original : messages.translated)}
        locale={source ? props.sourceLocale : targetLocale}
        // On top of the translation while people compare, which keeps the focus on its frames.
        className={
          comparison ? undefined : cn("[grid-area:1/1]", isPeeking ? "z-10" : !active && "hidden")
        }
        showsTitle={comparison}
        isLoading={!source && props.isLoading}
        isMuted={!hasSound || !(compare.held ? source : active)}
        startTime={time}
        hasFailed={mediaErrors[role]}
        overlay={
          showFrames && (active || comparison) ? (
            <TextFrames
              frames={framed.flatMap((element) =>
                element.bounds
                  ? [
                      {
                        id: element.id,
                        number: draft.elements.indexOf(element) + 1,
                        bounds: element.bounds,
                        state: source ? null : stateOf(element),
                        mayNotFit: videoTextLonger(element) !== null,
                      },
                    ]
                  : [],
              )}
              selectedId={selectedId}
              frameIds={active ? listId : undefined}
              onSelect={openText}
            />
          ) : null
        }
        onDuration={(seconds) => setDurations((current) => ({ ...current, [role]: seconds }))}
        onFrameReady={source ? () => setLoadedSource(true) : undefined}
        onPlayingChange={(playing) => {
          if (active) setIsPlaying(playing);
        }}
        onTimeChange={(currentTime) => updateTime(role, currentTime)}
        onPlayPause={() => {
          if (active) togglePlaying();
        }}
        onError={() => {
          setMediaErrors((current) => ({ ...current, [role]: true }));
          if (source) setLoadedSource(false);
        }}
        onRetry={() => {
          setMediaErrors((current) => ({ ...current, [role]: false }));
          videoOf(role)?.load();
        }}
      />
    );
  }
  return (
    <PictureStudio
      views={props.views}
      languages={props.languages?.({
        isOriginalShown: displaySource && !comparison && Boolean(targetSrc),
        onShowOriginal: () => changeView("source"),
        onShowLocalised: () => targetSrc && changeView("target"),
        saveFirst: async () => !isUnsaved || refinements.save(),
      })}
      panelLabel={intl.formatMessage(messages.panel)}
      isComparing={comparison}
      bar={
        <>
          {comparison ? null : (
            <VideoTitle
              title={intl.formatMessage(displaySource ? messages.original : messages.translated)}
              locale={displaySource ? props.sourceLocale : targetLocale}
            />
          )}
          <Box pushToEnd>
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
              {props.actions}
              {targetSrc ? (
                <Button variant="outline" size="xs" render={<a href={targetSrc} download />}>
                  {intl.formatMessage(messages.download)}
                </Button>
              ) : null}
            </Row>
          </Box>
        </>
      }
      stage={
        <>
          {renderVideo("source")}
          {renderVideo("target")}
        </>
      }
      tools={
        draft.elements.length || (canCompare && !comparison) ? (
          <>
            {draft.elements.length ? (
              <Button
                size="xs"
                variant="ghost"
                aria-pressed={showFrames}
                onClick={() => setShowFrames(!showFrames)}
              >
                {intl.formatMessage(
                  showFrames ? imageViewerMessages.hideLayers : imageViewerMessages.showLayers,
                )}
              </Button>
            ) : null}
            {canCompare && !comparison ? (
              <Button
                size="xs"
                variant="ghost"
                aria-pressed={compare.held}
                {...compare.buttonProps}
              >
                {intl.formatMessage(imageViewerMessages.holdToCompare)}
                <Shortcut keys={HOLD_TO_COMPARE_KEY} />
              </Button>
            ) : null}
          </>
        ) : null
      }
      time={
        <VideoTimeline
          time={time}
          duration={duration}
          isPlaying={isPlaying}
          hasSound={hasSound}
          disabled={!duration || extracting}
          original={{ locale: props.sourceLocale, sound: sourceSound }}
          translation={targetSrc ? { locale: targetLocale, sound: targetSound } : null}
          heard={displaySource || compare.held ? "original" : "translation"}
          onHeardChange={(heard) => changeView(heard === "original" ? "source" : "target")}
          elements={draft.elements}
          selectedId={selectedId}
          stateOf={stateOf}
          onSeek={seek}
          onPlayPause={togglePlaying}
          onSoundChange={setHasSound}
          onFullscreen={() => {
            // A video on the whole screen gets the browser's own controls.
            void videoOf(activeRole)
              ?.requestFullscreen?.()
              .catch(() => undefined);
          }}
          onOpenText={openText}
          readTime={() => videoOf(activeRole)?.currentTime}
        />
      }
      panel={
        <>
          {props.canEdit ? null : (
            <Box padding="2u" paddingBottom="0">
              {props.needsReviewer ? (
                <AskReviewerNote />
              ) : (
                <LockedNote kind="viewOnly">
                  <FormattedMessage {...messages.askToChange} />
                </LockedNote>
              )}
            </Box>
          )}
          {refinements.status === "loading" ? (
            <Box padding="2u">
              <Spinner />
            </Box>
          ) : refinements.failure === "load" ? null : (
            <ContentEditorVideoInspector
              draft={draft}
              onChange={setDraft}
              texts={{
                id: listId,
                sourceLocale: props.sourceLocale,
                targetLocale,
                selectedId,
                stateOf,
                onSelect: selectText,
                onChange: (id, change) =>
                  setDraft({
                    ...draft,
                    elements: draft.elements.map((element) =>
                      element.id === id ? { ...element, ...change } : element,
                    ),
                  }),
                onRemove: (id) =>
                  setDraft({
                    ...draft,
                    elements: draft.elements.filter((element) => element.id !== id),
                  }),
                onRestore: (element, index) =>
                  setDraft({
                    ...draft,
                    elements: inTimeOrder(draft.elements.toSpliced(index, 0, element)),
                  }),
                onNext: (id) => openText(id, false),
                onLeave: (id) => {
                  const frame = document.getElementById(textFrameId(listId, id));
                  // Without a frame there is nothing to go to, only the field to leave.
                  if (frame) frame.focus();
                  else document.getElementById(imageTextFieldId(listId, id))?.blur();
                },
                agentChangeOf: (id, number) => (
                  <AgentWordChange
                    words={agentWords}
                    id={id}
                    number={number}
                    locale={targetLocale}
                    disabled={busy}
                  />
                ),
              }}
              onExtract={() => void extract()}
              onAdd={addText}
              canExtract={Boolean(findFrameText)}
              frameReady={loadedSource && !mediaErrors.source}
              extracting={extracting}
              canEdit={props.canEdit && Boolean(props.onRegenerate)}
              isBusy={busy}
              tab={tab}
              onTabChange={setTab}
              action={
                refinements.canSave && props.canEdit ? (
                  <Button
                    size="xs"
                    variant="outline"
                    pending={refinements.status === "saving"}
                    pendingLabel={intl.formatMessage(messages.saving)}
                    disabled={!isUnsaved || busy || hasLoadFailed}
                    onClick={() => void refinements.save()}
                  >
                    {intl.formatMessage(messages.save)}
                  </Button>
                ) : null
              }
            />
          )}
          {refinements.failure ? (
            <Box border="top" borderTone="faint" padding="2u">
              <Rows spacing="1u">
                <Text role="alert" size="small" tone="critical">
                  {intl.formatMessage(
                    {
                      load: messages.loadError,
                      save: messages.saveError,
                      conflict: messages.conflict,
                    }[refinements.failure],
                  )}
                </Text>
                <Row spacing="0" width="auto" constrainChildren={false}>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      if (hasLoadFailed) refinements.reload();
                      else void refinements.save();
                    }}
                  >
                    {intl.formatMessage(
                      refinements.failure === "conflict"
                        ? messages.reload
                        : imageViewerMessages.retry,
                    )}
                  </Button>
                </Row>
              </Rows>
            </Box>
          ) : null}
          {props.agent && props.canEdit && agentTexts[0] ? (
            <AskAgent
              agent={props.agent}
              words={agentWords}
              pickedNumber={(agentTexts.find((text) => text.isPicked) ?? agentTexts[0]).number}
              disabled={busy || hasLoadFailed}
            />
          ) : null}
          {props.canEdit ? (
            <NextStep
              hint={intl.formatMessage(
                !props.onRegenerate
                  ? messages.unavailable
                  : !needsVersion
                    ? messages.generateHint
                    : !refinements.canSave
                      ? messages.draftHint
                      : isUnsaved
                        ? messages.unsavedHint
                        : messages.savedHint,
              )}
            >
              {error ? (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}
              {notice ? (
                <Text role="status" size="small" tone="subtle">
                  {notice}
                </Text>
              ) : null}
              {tooLong ? (
                <Alert variant="destructive">
                  <AlertDescription>{intl.formatMessage(messages.length)}</AlertDescription>
                </Alert>
              ) : null}
              {props.onRegenerate && props.aiCost ? (
                <>
                  {isShortOfCredit(props.aiCost) ? (
                    <Alert intent="warning" size="compact" announce="polite">
                      <AlertDescription>
                        <AiCostWarning cost={props.aiCost} />
                      </AlertDescription>
                    </Alert>
                  ) : null}
                  <Text tagName="div" size="small" tone="subtle">
                    <AiCostLine cost={props.aiCost} />
                  </Text>
                </>
              ) : null}
              {props.aiCost && isOutOfCredit(props.aiCost) && !generating ? (
                <PlanWayOutButton wayOut={aiCreditWayOut(props.aiCost)} />
              ) : props.onRegenerate ? (
                <Button
                  variant={targetSrc && !needsVersion ? "outline" : "default"}
                  pending={generating || props.isBusy}
                  pendingLabel={intl.formatMessage(messages.generating)}
                  disabled={
                    !editable ||
                    !sourceSrc ||
                    props.isLoading ||
                    tooLong ||
                    hasLoadFailed ||
                    refinements.status === "saving"
                  }
                  onClick={() => void generate()}
                >
                  <UnicornIcon data-icon="inline-start" aria-hidden />
                  {isShortOfCredit(props.aiCost) ? (
                    <StartAnyway />
                  ) : (
                    intl.formatMessage(
                      !targetSrc
                        ? messages.generate
                        : needsVersion
                          ? messages.update
                          : messages.regenerate,
                    )
                  )}
                </Button>
              ) : null}
            </NextStep>
          ) : null}
        </>
      }
    />
  );
}
