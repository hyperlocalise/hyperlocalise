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
import { useIntl } from "react-intl";
import { z } from "zod";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { Button } from "@/components/ui/button";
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
import { aiCreditExhaustedMessages } from "@/components/billing/ai-credit-exhausted.messages";
import { readApiResponseError } from "@/lib/api-error";
import { isAiCreditExhaustedError } from "@/lib/billing/ai-credit-refusal";
import { cn } from "@/lib/primitives/cn";
import { imageTextRegionsSchema } from "@/lib/projects/files/image-text-layers";
import {
  EMPTY_VIDEO_REFINEMENTS,
  MAX_VIDEO_REFINEMENT_LENGTH,
  MAX_VIDEO_TEXT_ELEMENTS,
  videoRefinementInstructions,
  videoTimecode,
  type VideoRefinements,
} from "@/lib/projects/files/video-refinements";
import { ContentEditorVideoInspector } from "./content-editor-video-inspector";
import { videoWorkspaceMessages as messages } from "./content-editor-video-workspace.messages";

const frameResponseSchema = z.object({
  frameText: z.object({ timestamp: z.number().min(0).max(30), regions: imageTextRegionsSchema }),
});
export function videoFrameEndpoint(src: string | null, origin: string): string | null {
  if (!src || !URL.canParse(src, origin)) return null;
  const url = new URL(src, origin);
  return url.origin === origin &&
    /^\/api\/orgs\/[^/]+\/projects\/[^/]+\/assets\/[^/]+$/.test(url.pathname)
    ? `${url.pathname}/frame-text`
    : null;
}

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
}) {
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
  const [endpoint, setEndpoint] = useState<string | null>(null);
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
    setEndpoint(videoFrameEndpoint(props.sourceSrc, window.location.origin));
    return () => {
      mountedRef.current = false;
      requestRef.current?.abort();
    };
  }, [props.sourceSrc]);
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
      !endpoint ||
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
      const response = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timestamp, frame: canvas.toDataURL("image/png") }),
      });
      if (!response.ok) throw await readApiResponseError(response, "extraction_failed");
      const { frameText } = frameResponseSchema.parse(await response.json());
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
        setError(
          intl.formatMessage(
            isAiCreditExhaustedError(cause)
              ? aiCreditExhaustedMessages.exhausted
              : messages.extractError,
          ),
        );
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
        setError(
          intl.formatMessage(
            isAiCreditExhaustedError(cause)
              ? aiCreditExhaustedMessages.exhausted
              : messages.generateError,
          ),
        );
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
          <Title tagName="h2" size="xxsmall" weight="medium" wrapStyle="balance">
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
          <Empty className="aspect-video">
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
                <Title tagName="h3" size="xxsmall" weight="medium" wrapStyle="balance">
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
              <Text wrapStyle="pretty" size="xsmall" tone="subtle">
                {intl.formatMessage(messages.timelineHint)}
              </Text>
            </Box>
            <Text wrapStyle="pretty" size="xsmall" tone="subtle">
              {intl.formatMessage(messages.listenHint)}
            </Text>
          </Rows>
          <aside className="flex min-w-0 flex-col border border-border-faint bg-card @6xl:sticky @6xl:top-0 @6xl:max-h-[calc(100dvh-14rem)]">
            <ContentEditorVideoInspector
              draft={draft}
              onChange={setDraft}
              selectedId={selectedId}
              onSelect={selectElement}
              onExtract={() => void extract()}
              canExtract={Boolean(endpoint)}
              frameReady={loadedSource && !mediaErrors.source}
              extracting={extracting}
              canEdit={editable}
              targetLocale={props.targetLocale}
              timestamp={time}
              tab={tab}
              onTabChange={setTab}
            />
            <Separator />
            <Box display="flex" flexDirection="column" spacing="1.5u" padding="2.5u">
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
                  {intl.formatMessage(props.targetSrc ? messages.regenerate : messages.generate)}
                </Button>
              ) : null}
              <Text wrapStyle="pretty" size="xsmall" lineHeight="relaxed" tone="subtle">
                {intl.formatMessage(
                  !props.canEdit
                    ? messages.readOnly
                    : !props.onRegenerate
                      ? messages.unavailable
                      : dirty
                        ? messages.draftHint
                        : messages.generateHint,
                )}
              </Text>
            </Box>
          </aside>
        </div>
      </div>
    </Box>
  );
}
