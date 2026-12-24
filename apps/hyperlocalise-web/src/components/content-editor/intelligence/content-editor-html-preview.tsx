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
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { WarningIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { ContentEditorVisualContextPreviewLoader } from "@/components/content-editor/shared/dependencies";
import { isErr } from "@/lib/primitives/result/results";
import type { ContentEditorVisualContextAsset } from "@/lib/translation/content-editor-visual-context";
import type { HtmlPreviewBundle } from "@/lib/visual-context/html-preview-bundle";
import {
  groupHtmlPreviewScreens,
  htmlPreviewActiveNodeIds,
  htmlPreviewCaptureLabel,
  htmlPreviewViewportLabel,
  resolveHtmlPreviewChoice,
  type HtmlPreviewChoice,
} from "@/lib/visual-context/html-preview-captures";
import {
  buildHtmlPreviewDocument,
  HTML_PREVIEW_IFRAME_SANDBOX,
  type HtmlPreviewDocument,
} from "@/lib/visual-context/html-preview-document";
import {
  checkHtmlPreviewLayout,
  htmlPreviewWarningNodeIds,
  type HtmlPreviewLayoutReport,
} from "@/lib/visual-context/html-preview-layout";
import {
  HtmlPreviewTextWriter,
  resolveHtmlPreviewTexts,
  type HtmlPreviewStringLookup,
  type HtmlPreviewTextMode,
} from "@/lib/visual-context/html-preview-text";

import { contentEditorHtmlPreviewMessages as messages } from "./content-editor-html-preview.messages";

/** Wait for a pause in typing before laying the page out twice. */
const LAYOUT_CHECK_DELAY_MS = 200;

export type ContentEditorHtmlPreviewProps = {
  assets: readonly ContentEditorVisualContextAsset[] | undefined;
  sourceText: string;
  /** The editor's text for the string, unsaved edits included. */
  targetText: string;
  sourceLocale: string;
  targetLocale: string;
  loadPreview: ContentEditorVisualContextPreviewLoader;
  lookupString?: HtmlPreviewStringLookup;
};

/** Whether the string has an HTML capture the preview can show. */
export function hasContentEditorHtmlPreview(
  assets: readonly ContentEditorVisualContextAsset[] | undefined,
) {
  return groupHtmlPreviewScreens(assets).length > 0;
}

/**
 * The string in the captured pages that show it, with the draft applied as the reviewer
 * types. One page is mounted at a time, for the chosen screen and viewport; switching never
 * touches the draft, which lives in the editor.
 */
export const ContentEditorHtmlPreview = observer(function ContentEditorHtmlPreview(
  props: ContentEditorHtmlPreviewProps,
) {
  const intl = useIntl();
  const screens = useMemo(() => groupHtmlPreviewScreens(props.assets), [props.assets]);
  const [choice, setChoice] = useState<HtmlPreviewChoice | null>(null);
  const [viewport, setViewport] = useState<string | undefined>(undefined);
  const [mode, setMode] = useState<HtmlPreviewTextMode>("target");
  const resolved = resolveHtmlPreviewChoice(screens, choice, viewport);
  if (!resolved) return null;
  const { screen, capture } = resolved;

  const activeNodeIds = htmlPreviewActiveNodeIds(capture);
  const viewportLabel = htmlPreviewViewportLabel(capture);
  const choose = (next: HtmlPreviewChoice) => {
    setChoice(next);
    const nextCapture = resolveHtmlPreviewChoice(screens, next, viewport)?.capture;
    if (nextCapture) setViewport(htmlPreviewViewportLabel(nextCapture));
  };

  return (
    <Rows spacing="1u" data-testid="content-editor-html-preview">
      {screens.length > 1 ? (
        <ChoiceRow label={messages.screenLabel}>
          <Select
            value={screen.key}
            onValueChange={(value) => {
              if (typeof value === "string") choose({ screenKey: value, captureId: "" });
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label={intl.formatMessage(messages.screenLabel)}
              width="full"
            >
              <SelectValue>{screen.title}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {screens.map((candidate) => (
                <SelectItem key={candidate.key} value={candidate.key}>
                  {candidate.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ChoiceRow>
      ) : null}
      {screen.captures.length > 1 ? (
        <ChoiceRow label={messages.viewportLabel}>
          <ToggleGroup
            size="sm"
            aria-label={intl.formatMessage(messages.viewportLabel)}
            value={[capture.captureId]}
            onValueChange={(values: string[]) => {
              const next = values[0];
              if (next) choose({ screenKey: screen.key, captureId: next });
            }}
            className="flex-wrap"
          >
            {screen.captures.map((candidate) => (
              <ToggleGroupItem
                key={candidate.captureId}
                value={candidate.captureId}
                className="font-mono text-xs"
              >
                {htmlPreviewCaptureLabel(screen, candidate)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </ChoiceRow>
      ) : null}
      <ChoiceRow label={messages.textLabel}>
        <ToggleGroup
          size="sm"
          aria-label={intl.formatMessage(messages.textLabel)}
          value={[mode]}
          onValueChange={(values: string[]) => {
            const next = values[0];
            if (next === "target" || next === "source") setMode(next);
          }}
        >
          <ToggleGroupItem value="target" className="text-xs">
            <FormattedMessage {...messages.showTranslation} />
          </ToggleGroupItem>
          <ToggleGroupItem value="source" className="text-xs">
            <FormattedMessage {...messages.showSource} />
          </ToggleGroupItem>
        </ToggleGroup>
      </ChoiceRow>

      <figure className="overflow-hidden rounded-xl border border-border bg-background">
        <figcaption className="flex items-center gap-2 border-b border-border px-3 py-(--editor-item-py-tight) text-xs text-muted-foreground">
          <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
            <FormattedMessage
              {...messages.heading}
              values={{ title: screen.title, viewport: viewportLabel }}
            />
          </Text>
          <Box tagName="span" flexSize="fixed">
            <FormattedMessage {...messages.places} values={{ count: activeNodeIds.size }} />
          </Box>
        </figcaption>
        {/* One frame per revision and viewport: switching starts from a fresh frame. */}
        <HtmlPreviewFrame
          key={`${capture.revisionId}:${viewportLabel}`}
          capture={capture}
          title={screen.title}
          activeNodeIds={activeNodeIds}
          sourceText={props.sourceText}
          targetText={props.targetText}
          sourceLocale={props.sourceLocale}
          targetLocale={props.targetLocale}
          mode={mode}
          loadPreview={props.loadPreview}
          lookupString={props.lookupString}
        />
      </figure>
    </Rows>
  );
});

function ChoiceRow({ label, children }: { label: MessageDescriptor; children: ReactNode }) {
  return (
    <Row spacing="1u" alignY="center" width="auto" minWidth="0">
      <Column tagName="span" width="4rem" alignY="center" textSize="xsmall" textTone="subtle">
        <FormattedMessage {...label} />
      </Column>
      <Column alignY="center">{children}</Column>
    </Row>
  );
}

type FrameLoad =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; bundle: HtmlPreviewBundle; page: HtmlPreviewDocument };

type FrameFit = "live" | "missing" | "unsupported";

const HtmlPreviewFrame = observer(function HtmlPreviewFrame(props: {
  capture: ContentEditorVisualContextAsset;
  title: string;
  activeNodeIds: ReadonlySet<string>;
  sourceText: string;
  targetText: string;
  sourceLocale: string;
  targetLocale: string;
  mode: HtmlPreviewTextMode;
  loadPreview: ContentEditorVisualContextPreviewLoader;
  lookupString?: HtmlPreviewStringLookup;
}) {
  const { capture } = props;
  const locale = props.mode === "source" ? props.sourceLocale : props.targetLocale;
  const intl = useIntl();
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<FrameLoad>({ status: "loading" });
  const [writer, setWriter] = useState<HtmlPreviewTextWriter | null>(null);
  const [fit, setFit] = useState<FrameFit>("live");
  // The loader may be a new function on every render; only the revision decides a load.
  const loadPreviewRef = useRef(props.loadPreview);
  useLayoutEffect(() => {
    loadPreviewRef.current = props.loadPreview;
  }, [props.loadPreview]);
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    // A reply for a revision or attempt this frame no longer shows is dropped.
    let current = true;
    let built: HtmlPreviewDocument | null = null;
    setLoad({ status: "loading" });
    setWriter(null);
    void loadPreviewRef
      .current(capture.revisionId)
      .then((result) => {
        if (!current) return;
        if (isErr(result)) {
          setLoad({ status: "failed" });
          return;
        }
        try {
          built = buildHtmlPreviewDocument(result.value);
        } catch {
          setLoad({ status: "failed" });
          return;
        }
        setLoad({ status: "ready", bundle: result.value, page: built });
      })
      .catch(() => {
        if (current) setLoad({ status: "failed" });
      });
    return () => {
      current = false;
      built?.dispose();
    };
  }, [capture.revisionId, attempt]);

  // Reading the texts here lets the observer re-render as any string on the page changes.
  const nodes = load.status === "ready" ? load.bundle.manifest.nodes : [];
  const textsFor = (mode: HtmlPreviewTextMode) =>
    resolveHtmlPreviewTexts({
      nodes,
      activeNodeIds: props.activeNodeIds,
      active: { sourceText: props.sourceText, targetText: props.targetText },
      mode,
      lookup: props.lookupString,
    });
  const texts = textsFor(props.mode);
  const sourceTexts = textsFor("source");
  const sourceTextsKey = JSON.stringify([...sourceTexts]);
  const textsKey = JSON.stringify([...texts]);
  const activeKey = [...props.activeNodeIds].join("\u0000");

  useLayoutEffect(() => {
    if (!writer) return;
    const result = writer.apply({
      texts,
      activeNodeIds: props.activeNodeIds,
      locale,
    });
    const nextFit: FrameFit =
      result.unsupportedActiveNodeIds.length > 0
        ? "unsupported"
        : props.activeNodeIds.size > 0 &&
            result.missingActiveNodeIds.length === props.activeNodeIds.size
          ? "missing"
          : "live";
    setFit(nextFit);
    revealInFrame(result.firstActiveElement);
    // texts and activeNodeIds are read through their keys.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writer, textsKey, activeKey, locale]);

  const [check, setCheck] = useState<{ key: string; report: HtmlPreviewLayoutReport } | null>(null);
  const [frameSize, setFrameSize] = useState("");
  // Everything a result depends on, so an edit drops the last draft's result at once. The
  // frame is keyed by revision and viewport, so one capture's never shows for another.
  const checkKey = JSON.stringify([
    activeKey,
    textsKey,
    sourceTextsKey,
    props.sourceLocale,
    props.targetLocale,
    frameSize,
  ]);
  const checking = writer !== null && fit === "live" && props.mode === "target";
  const report = checking && check?.key === checkKey ? check.report : null;

  useEffect(() => {
    const frame = frameRef.current;
    if (!writer || !frame || typeof ResizeObserver === "undefined") return;
    // Reports the frame's own size, which scaling it to the panel does not change.
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setFrameSize(`${entry.contentRect.width}×${entry.contentRect.height}`);
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [writer]);

  useEffect(() => {
    const doc = frameRef.current?.contentDocument;
    if (!checking || !writer || !doc) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void checkHtmlPreviewLayout({
        doc,
        writer,
        viewportWidth: capture.viewport.width,
        activeNodeIds: props.activeNodeIds,
        source: { texts: sourceTexts, locale: props.sourceLocale },
        target: { texts, locale: props.targetLocale },
        signal: controller.signal,
      }).then((next) => {
        if (next) setCheck({ key: checkKey, report: next });
      });
    }, LAYOUT_CHECK_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // checkKey covers the texts, nodes, locales and frame size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checking, writer, checkKey, capture.viewport.width]);

  useLayoutEffect(() => {
    writer?.markWarnings(report ? htmlPreviewWarningNodeIds(report) : new Set());
  }, [writer, report]);

  const failed = load.status === "failed";
  const showFallback = failed || fit !== "live";

  return (
    <Box>
      {load.status === "loading" ? (
        <Box padding="1.5u" role="status">
          <VisuallyHidden>
            <FormattedMessage {...messages.loading} />
          </VisuallyHidden>
          <Skeleton
            shape="control"
            width="full"
            aspectRatio={`${capture.viewport.width}/${capture.viewport.height}`}
          />
        </Box>
      ) : null}
      {load.status === "ready" ? (
        <ScaledViewport
          width={capture.viewport.width}
          height={capture.viewport.height}
          hidden={fit !== "live"}
        >
          <iframe
            ref={frameRef}
            title={intl.formatMessage(messages.frameTitle, {
              title: props.title,
              viewport: htmlPreviewViewportLabel(capture),
            })}
            srcDoc={load.page.html}
            sandbox={HTML_PREVIEW_IFRAME_SANDBOX}
            referrerPolicy="no-referrer"
            // The page is a picture of the layout: it takes no focus or pointer, so typing in
            // the editor is never interrupted.
            tabIndex={-1}
            className="pointer-events-none block border-0 bg-white"
            style={{ width: capture.viewport.width, height: capture.viewport.height }}
            onLoad={() => {
              const doc = frameRef.current?.contentDocument;
              setWriter(doc ? new HtmlPreviewTextWriter(doc) : null);
            }}
          />
        </ScaledViewport>
      ) : null}
      {checking ? (
        <LayoutCheckNotice
          report={report}
          title={props.title}
          viewport={htmlPreviewViewportLabel(capture)}
        />
      ) : null}
      {showFallback ? (
        <FallbackNotice
          screenshotUrl={
            capture.fallbackImageUrl ?? (load.status === "ready" ? load.page.screenshotUrl : null)
          }
          title={props.title}
          reason={
            failed
              ? messages.loadFailed
              : fit === "missing"
                ? messages.missingNode
                : messages.unsupportedRichText
          }
          onRetry={failed ? () => setAttempt((value) => value + 1) : undefined}
        />
      ) : null}
    </Box>
  );
});

/**
 * What the layout check found, naming the screen and viewport it holds for. Always mounted
 * while checks run, so screen readers announce a warning when it appears. It only advises:
 * nothing here blocks saving or approving.
 */
function LayoutCheckNotice({
  report,
  title,
  viewport,
}: {
  report: HtmlPreviewLayoutReport | null;
  title: string;
  viewport: string;
}) {
  const outcomes = [...(report?.values() ?? [])];
  const count = (kind: (typeof outcomes)[number]["kind"]) =>
    outcomes.filter((outcome) => outcome.kind === kind).length;
  const warnings = [
    { message: messages.layoutClipped, count: count("clipped") },
    { message: messages.layoutEllipsis, count: count("ellipsis") },
    { message: messages.layoutOverflow, count: count("overflow") },
  ].filter((line) => line.count > 0);
  const missingFonts = outcomes.filter(
    (outcome) => outcome.kind === "unknown" && outcome.reason === "fonts",
  ).length;
  const notes = [
    { message: messages.layoutExisting, count: count("existing") },
    { message: messages.layoutUnknownFonts, count: missingFonts },
    { message: messages.layoutUnknownGeometry, count: count("unknown") - missingFonts },
  ].filter((line) => line.count > 0);
  if (outcomes.length > 0 && count("fits") === outcomes.length) {
    notes.push({ message: messages.layoutFits, count: outcomes.length });
  }

  return (
    <Box role="status" data-testid="content-editor-html-preview-layout">
      {report === null ? (
        // Keeps the line's place while typing. Hidden, so it is not announced on every edit.
        <Box aria-hidden border="top" paddingX="1.5u" paddingY="1u">
          <Text size="xsmall" lineHeight="relaxed" tone="subtle">
            <FormattedMessage {...messages.layoutChecking} />
          </Text>
        </Box>
      ) : null}
      {warnings.length > 0 ? (
        <div className="flex items-start gap-2 border-t border-warning-border bg-warning-muted px-3 py-2 text-xs leading-relaxed text-foreground">
          <WarningIcon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <Column alignY="start">
            {warnings.map((line) => (
              <Text size="inherit" key={line.message.id}>
                <FormattedMessage
                  {...line.message}
                  values={{ title, viewport, count: line.count }}
                />
              </Text>
            ))}
          </Column>
        </div>
      ) : null}
      {notes.length > 0 ? (
        <Box border="top" paddingX="1.5u" paddingY="1u">
          {notes.map((line) => (
            <Text size="xsmall" lineHeight="relaxed" tone="subtle" key={line.message.id}>
              <FormattedMessage {...line.message} values={{ title, viewport, count: line.count }} />
            </Text>
          ))}
        </Box>
      ) : null}
    </Box>
  );
}

/** Scrolls the page inside the frame, never the editor around it, to show an element. */
function revealInFrame(element: Element | null) {
  const doc = element?.ownerDocument;
  const scroller = doc?.scrollingElement;
  const view = doc?.defaultView;
  if (!element || !scroller || !view) return;
  const rect = element.getBoundingClientRect();
  if (rect.top >= 0 && rect.bottom <= view.innerHeight) return;
  scroller.scrollTop += rect.top - Math.max(0, (view.innerHeight - rect.height) / 2);
}

/**
 * Shows a page at its captured size, scaled down to the panel. Only a transform changes,
 * so the page lays out exactly as it was captured.
 */
function ScaledViewport({
  width,
  height,
  hidden,
  children,
}: {
  width: number;
  height: number;
  hidden: boolean;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState<number | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    setAvailable(container.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setAvailable(entry.contentRect.width);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const scale = available ? Math.min(1, available / width) : 1;
  // A page narrower than the panel sits in the middle.
  const left = available ? Math.max(0, (available - width * scale) / 2) : 0;
  return (
    <div
      ref={containerRef}
      // The page brings its own direction; the frame itself is placed from the left.
      dir="ltr"
      className={hidden ? "hidden" : "relative w-full overflow-hidden bg-muted"}
      style={{ height: height * scale }}
    >
      <div
        className="absolute top-0 origin-top-left"
        style={{ left, width, height, transform: `scale(${scale})` }}
      >
        {children}
      </div>
    </div>
  );
}

function FallbackNotice({
  screenshotUrl: screenshot,
  title,
  reason,
  onRetry,
}: {
  screenshotUrl: string | null;
  title: string;
  reason: MessageDescriptor;
  onRetry?: () => void;
}) {
  const intl = useIntl();
  return (
    <Box padding="1.5u" display="flex" flexDirection="column" spacing="1u" alignY="start">
      <Text size="xsmall" lineHeight="relaxed" tone="subtle" role="status">
        <FormattedMessage {...reason} />
        {screenshot ? (
          <>
            {" "}
            <FormattedMessage {...messages.showingScreenshot} />
          </>
        ) : null}
      </Text>
      {onRetry ? (
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          <FormattedMessage {...messages.retry} />
        </Button>
      ) : null}
      {screenshot ? (
        <img
          src={screenshot}
          alt={intl.formatMessage(messages.screenshotAlt, { title })}
          className="block h-auto w-full rounded-lg border border-border"
          loading="lazy"
          decoding="async"
        />
      ) : null}
    </Box>
  );
}
