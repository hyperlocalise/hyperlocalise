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
import { FormattedMessage, useIntl } from "react-intl";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { Button } from "@/components/ui/button";
import { LockedNote } from "@/components/ui/locked";
import { Badge } from "@/components/ui/badge";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";
import type { ImageTextRegion } from "@/lib/projects/files/image-text-layers";
import {
  EMPTY_VIDEO_REFINEMENTS,
  MAX_VIDEO_REFINEMENT_LENGTH,
  MAX_VIDEO_TEXT_ELEMENTS,
  videoRefinementInstructions,
  videoTimecode,
  type VideoRefinements,
} from "@/lib/projects/files/video-refinements";
import { ContentEditorVideoInspector } from "./video-inspector";
import { videoWorkspaceMessages as messages } from "./video-workspace.messages";

/** Finds the text in one frame of a video, given as a data URL of a PNG. */
export type FindFrameText = (
  input: { timestamp: number; frame: string },
  signal: AbortSignal,
) => Promise<{ timestamp: number; regions: ImageTextRegion[] }>;

export function ContentEditorVideoWorkspace(props: {
  sourceSrc: string | null;
  targetSrc: string | null;
  sourceLocale: string;
  targetLocale: string;
  sourcePaneVisible: boolean;
  canEdit: boolean;
  isBusy: boolean;
  isLoading: boolean;
  actions: ReactNode;
  onDirtyChange: (dirty: boolean) => void;
  onRegenerate?: (input: { instructions?: string }) => void | Promise<void>;
  /** How to find the text in a frame, or null for a video the app does not keep. */
  findFrameTextFor?: (src: string | null) => FindFrameText | null;
  /** Why the app refused the work, such as a used up AI credit. Trying again does not help then. */
  describeRefusal?: (cause: unknown) => string | null;
}) {
  const { findFrameTextFor } = props;
  const intl = useIntl();
  const id = useId();
  const sourceRef = useRef<HTMLVideoElement>(null);
  const targetRef = useRef<HTMLVideoElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(false);
  const generatingRef = useRef(false);
  const [draft, setDraft] = useState<VideoRefinements>(EMPTY_VIDEO_REFINEMENTS);
  const [applied, setApplied] = useState(JSON.stringify(EMPTY_VIDEO_REFINEMENTS));
  const [view, setView] = useState(props.targetSrc ? "target" : "source");
  const [tab, setTab] = useState("sound");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [extracting, setExtracting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mediaErrors, setMediaErrors] = useState({ source: false, target: false });
  const [findFrameText, setFindFrameText] = useState<FindFrameText | null>(null);
  const [loadedSource, setLoadedSource] = useState(false);
  const [observedTarget, setObservedTarget] = useState(props.targetSrc);
  if (observedTarget !== props.targetSrc) {
    setObservedTarget(props.targetSrc);
    setMediaErrors((current) => ({ ...current, target: false }));
    if (props.targetSrc) setView("target");
  }
  const dirty = JSON.stringify(draft) !== applied;
  const busy = props.isBusy || generating || extracting;
  const editable = props.canEdit && Boolean(props.onRegenerate) && !busy;
  const instructions = videoRefinementInstructions(draft);
  const tooLong = instructions.length > MAX_VIDEO_REFINEMENT_LENGTH;
  const displaySource = view === "source" || !props.targetSrc;
  const comparison = props.sourcePaneVisible && Boolean(props.targetSrc);

  useEffect(() => {
    mountedRef.current = true;
    setFindFrameText(() => findFrameTextFor?.(props.sourceSrc) ?? null);
    return () => {
      mountedRef.current = false;
      requestRef.current?.abort();
    };
  }, [props.sourceSrc, findFrameTextFor]);
  useEffect(() => {
    props.onDirtyChange(dirty || generating || extracting || props.isLoading || mediaErrors.target);
    return () => props.onDirtyChange(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the props it reads are listed
  }, [dirty, generating, extracting, props.isLoading, mediaErrors.target, props.onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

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
  function selectElement(elementId: string) {
    setSelectedId(elementId);
    setTab("text");
    const element = draft.elements.find((item) => item.id === elementId);
    if (element) seek(element.timestamp);
  }
  function changeView(value: string) {
    seek(time);
    setView(value);
  }
  function updateTime(video: HTMLVideoElement, role: "source" | "target") {
    if ((displaySource ? "source" : "target") !== role) return;
    setTime(video.currentTime);
    const other = role === "source" ? targetRef.current : sourceRef.current;
    if (
      other &&
      other.readyState >= 1 &&
      Number.isFinite(other.duration) &&
      Math.abs(other.currentTime - video.currentTime) > 0.25
    )
      other.currentTime = Math.min(video.currentTime, other.duration);
  }
  async function extract() {
    const video = sourceRef.current;
    if (
      !findFrameText ||
      !video ||
      !editable ||
      requestRef.current ||
      video.readyState < 2 ||
      video.seeking
    )
      return;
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
      const elements = frameText.regions.slice(0, remaining).map((region) => ({
        id: crypto.randomUUID(),
        timestamp: frameText.timestamp,
        text: region.text,
        bounds: region.bounds,
        replacement: "",
        keepOriginal: false,
      }));
      setDraft((current) => ({ ...current, elements: [...current.elements, ...elements] }));
      if (elements[0]) setSelectedId(elements[0].id);
      if (!elements.length) setNotice(intl.formatMessage(messages.noText));
      else if (frameText.regions.length > remaining)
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
    if (!props.onRegenerate || busy || !props.canEdit || tooLong || generatingRef.current) return;
    generatingRef.current = true;
    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      await props.onRegenerate({ instructions });
      if (!mountedRef.current) return;
      setApplied(JSON.stringify(draft));
      setView("target");
    } catch (cause) {
      if (mountedRef.current) {
        setError(props.describeRefusal?.(cause) ?? intl.formatMessage(messages.generateError));
      }
    } finally {
      generatingRef.current = false;
      if (mountedRef.current) setGenerating(false);
    }
  }
  function renderVideo(role: "source" | "target") {
    const source = role === "source";
    const src = source ? props.sourceSrc : props.targetSrc;
    const active = source === displaySource;
    if (!source && !src && displaySource) return null;
    return (
      <section
        className={cn(
          "min-w-0 overflow-hidden border border-border-faint bg-card",
          !comparison && !active && "hidden",
        )}
        aria-label={intl.formatMessage(source ? messages.original : messages.translated)}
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
            {intl.formatMessage(source ? messages.original : messages.translated)}{" "}
            <Text tagName="span" tone="subtle" size="inherit">
              · {source ? props.sourceLocale : props.targetLocale}
            </Text>
          </Title>
          {comparison ? (
            <Button
              size="xs"
              variant={active ? "secondary" : "ghost"}
              aria-pressed={active}
              onClick={() => changeView(role)}
            >
              {intl.formatMessage(source ? messages.listenOriginal : messages.listenTranslation)}
            </Button>
          ) : null}
        </Box>
        {!source && props.isLoading ? (
          <Skeleton
            role="status"
            width="full"
            aspectRatio="16/9"
            aria-label={intl.formatMessage(messages.loading)}
          />
        ) : src ? (
          <>
            <video
              ref={source ? sourceRef : targetRef}
              src={src}
              controls
              playsInline
              preload="metadata"
              muted={!active}
              aria-label={intl.formatMessage(source ? messages.original : messages.translated)}
              className="aspect-video max-h-[32rem] w-full bg-muted-faint object-contain"
              onLoadedMetadata={(event) => {
                const video = event.currentTarget;
                if (source && Number.isFinite(video.duration)) setDuration(video.duration);
                if (Number.isFinite(video.duration))
                  video.currentTime = Math.min(time, video.duration);
              }}
              onLoadedData={() => {
                if (source) setLoadedSource(true);
              }}
              onPlay={() => {
                setView(role);
                (source ? targetRef.current : sourceRef.current)?.pause();
              }}
              onTimeUpdate={(event) => updateTime(event.currentTarget, role)}
              onError={() => {
                setMediaErrors((current) => ({ ...current, [role]: true }));
                if (source) setLoadedSource(false);
              }}
            />
            {mediaErrors[role] ? (
              <Alert variant="destructive">
                <AlertDescription>
                  {intl.formatMessage(messages.mediaError)}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setMediaErrors((current) => ({ ...current, [role]: false }));
                      (source ? sourceRef.current : targetRef.current)?.load();
                    }}
                  >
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
  return (
    <Box
      minHeight="0"
      flexSize="grow"
      overflow="scrollY"
      scrollbarGutter="both"
      background="faint"
      padding={{ base: "1.5u", small: "3u" }}
    >
      <div className="@container mx-auto flex max-w-[96rem] flex-col gap-5">
        <div className="grid items-start gap-5 @6xl:grid-cols-[minmax(0,1fr)_22rem]">
          <Rows spacing="2u" minWidth="0">
            <Row
              spacing="1.5u"
              alignX="spaceBetween"
              alignY="center"
              wrap="wrap"
              constrainChildren={false}
            >
              <Tabs
                value={displaySource ? "source" : "target"}
                onValueChange={(value) => changeView(String(value))}
              >
                <TabsList aria-label={intl.formatMessage(messages.viewTabs)}>
                  <TabsTrigger value="source">{intl.formatMessage(messages.original)}</TabsTrigger>
                  <TabsTrigger value="target" disabled={!props.targetSrc}>
                    {intl.formatMessage(messages.translated)}
                  </TabsTrigger>
                </TabsList>
              </Tabs>
              <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
                <Badge variant="secondary">
                  {intl.formatMessage(
                    busy
                      ? messages.pending
                      : dirty
                        ? messages.dirty
                        : props.targetSrc
                          ? messages.clean
                          : messages.emptyTarget,
                  )}
                </Badge>
                {props.actions}
                {props.targetSrc ? (
                  <Button
                    variant="outline"
                    size="xs"
                    render={<a href={props.targetSrc} download />}
                  >
                    {intl.formatMessage(messages.download)}
                  </Button>
                ) : null}
              </Row>
            </Row>
            <div
              className={cn(
                "grid gap-3",
                comparison &&
                  "@3xl:grid-cols-2 @3xl:gap-y-0 @3xl:[&>section]:row-span-3 @3xl:[&>section]:grid @3xl:[&>section]:grid-rows-subgrid",
              )}
            >
              {renderVideo("source")}
              {renderVideo("target")}
            </div>
            <Box
              tagName="section"
              display="flex"
              flexDirection="column"
              spacing="2u"
              border="standard"
              borderTone="faint"
              background="surface"
              padding="2u"
              aria-label={intl.formatMessage(messages.timeline)}
            >
              <Row spacing="2u" alignX="spaceBetween" alignY="center">
                <Title tagName="h3" typographyRole="group-title" wrapStyle="balance">
                  {intl.formatMessage(messages.timeline)}
                </Title>
                <output
                  className="text-xs text-muted-foreground tabular-nums"
                  htmlFor={`${id}-seek`}
                >
                  {videoTimecode(time)} / {videoTimecode(duration)}
                </output>
              </Row>
              <input
                id={`${id}-seek`}
                type="range"
                min={0}
                max={duration || 1}
                step={0.1}
                value={Math.min(time, duration || 1)}
                disabled={!duration || extracting}
                onChange={(event) => seek(Number(event.target.value))}
                aria-label={intl.formatMessage(messages.seek)}
                aria-valuetext={videoTimecode(time)}
                className="h-5 w-full accent-primary"
              />
              <Separator />
              <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                <Box tagName="span" paddingEnd="1u" textSize="xsmall" textTone="subtle">
                  {intl.formatMessage(messages.text)}
                </Box>
                {draft.elements.length ? (
                  draft.elements.map((element, index) => (
                    <Button
                      key={element.id}
                      size="xs"
                      variant={selectedId === element.id ? "secondary" : "outline"}
                      onClick={() => selectElement(element.id)}
                      aria-label={`${intl.formatMessage(messages.element, { index: index + 1 })}, ${intl.formatMessage(messages.at, { time: videoTimecode(element.timestamp) })}`}
                    >
                      <Text tagName="span" numeric="tabular" size="inherit">
                        {videoTimecode(element.timestamp)}
                      </Text>
                      <Text tagName="span" maxWidth="8rem" lineClamp={1} size="inherit">
                        {element.text || intl.formatMessage(messages.element, { index: index + 1 })}
                      </Text>
                    </Button>
                  ))
                ) : (
                  <Text tagName="span" size="xsmall" tone="subtle">
                    {intl.formatMessage(messages.emptyText)}
                  </Text>
                )}
              </Row>
              <Text wrapStyle="pretty" size="small" tone="subtle">
                {intl.formatMessage(messages.timelineHint)}
              </Text>
            </Box>
            <Text wrapStyle="pretty" size="small" tone="subtle">
              {intl.formatMessage(messages.listenHint)}
            </Text>
          </Rows>
          <aside className="flex min-w-0 flex-col border border-border-faint bg-card @6xl:sticky @6xl:top-0 @6xl:max-h-[calc(100dvh-14rem)]">
            {props.canEdit ? null : (
              <Box padding="2u" paddingBottom="0">
                <LockedNote kind="viewOnly">
                  <FormattedMessage {...messages.askToChange} />
                </LockedNote>
              </Box>
            )}
            <ContentEditorVideoInspector
              draft={draft}
              onChange={setDraft}
              selectedId={selectedId}
              onSelect={selectElement}
              onExtract={() => void extract()}
              canExtract={Boolean(findFrameText)}
              frameReady={loadedSource && !mediaErrors.source}
              extracting={extracting}
              canEdit={props.canEdit && Boolean(props.onRegenerate)}
              isBusy={busy}
              targetLocale={props.targetLocale}
              timestamp={time}
              tab={tab}
              onTabChange={setTab}
            />
            {props.canEdit ? (
              <>
                <Separator />
                <Box display="flex" flexDirection="column" spacing="1.5u" padding="2u">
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
                  {props.onRegenerate ? (
                    <Button
                      pending={generating || props.isBusy}
                      pendingLabel={intl.formatMessage(messages.generating)}
                      disabled={!editable || !props.sourceSrc || props.isLoading || tooLong}
                      onClick={() => void generate()}
                    >
                      <UnicornIcon data-icon="inline-start" aria-hidden />
                      {intl.formatMessage(
                        props.targetSrc ? messages.regenerate : messages.generate,
                      )}
                    </Button>
                  ) : null}
                  <Text wrapStyle="pretty" size="xsmall" lineHeight="relaxed" tone="subtle">
                    {intl.formatMessage(
                      !props.onRegenerate
                        ? messages.unavailable
                        : dirty
                          ? messages.draftHint
                          : messages.generateHint,
                    )}
                  </Text>
                </Box>
              </>
            ) : null}
          </aside>
        </div>
      </div>
    </Box>
  );
}
