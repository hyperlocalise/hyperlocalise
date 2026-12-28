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
import type { AiCost } from "@/components/ui/ai-cost";
import { Column } from "@/components/ui/layout/column";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { ImageCanvas } from "./image-canvas";
import { textFrameId } from "./text-frames";
import { ContentEditorFileGenerateDialog } from "@/packages/content-editor/generating-files/file-generate-dialog";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { FormattedMessage, useIntl } from "react-intl";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { isKeyboardPress } from "@/components/ui/keyboard-press";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { LockedNote } from "@/components/ui/locked";
import { Spinner } from "@/components/ui/spinner";
import { ImageGenerationLoadingCard } from "@/components/ui/image-generation-loading-card";
import { useImageGenerationReveal } from "@/components/ui/use-image-generation-reveal";
import { useImageNaturalSize } from "@/packages/content-editor/showing-files/use-image-natural-size";
import { contentEditorStaleFileNoticeMessages } from "@/packages/content-editor/working-together/stale-file-notice.messages";
import {
  ContentEditorStaleFileError,
  storedFileIdFromAssetSrc,
} from "@/packages/content-editor/working-together/file-save";
import { ContentEditorImageEditActions } from "./image-edit-actions";
import { prepareImageEdit } from "./image-edit-canvas";
import { imageEditRequest, type ImageEditDrawing } from "./image-edit-drawing";
import { ContentEditorImageEditOverlay } from "./image-edit-overlay";
import { ContentEditorImageEditStore } from "./image-edit-store";
import { imageEditMessages } from "./image-edit.messages";
import type { ContentEditorImageEditInput } from "@/packages/content-editor/editing-images/image-edit-drawing";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { cn } from "@/lib/primitives/cn";
import { type ImageTextLayers, type ImageTextRegion } from "@/lib/projects/files/image-text-layers";
import { preferredScrollBehavior } from "@/lib/primitives/scroll-behavior";
import { ImageTextConflictError, type ImageTextRequests } from "./image-text-requests";
import {
  ImageTextKeys,
  ImageTextList,
  ImageTextSummary,
  imageTextFieldId,
  type ImageTextListProps,
} from "./image-text-list";
import { imageTextState, longerThanOriginal } from "./image-text-state";
import { imageViewerMessages as messages } from "./image-viewer.messages";
import { HOLD_TO_COMPARE_KEY, useHoldToCompare } from "./use-hold-to-compare";
import { generateImageMessages } from "@/packages/content-editor/generating-files/file-generate-dialog.messages";
import { PencilSimpleIcon } from "@phosphor-icons/react";

type ImageWorkspaceProps = {
  sourceSrc: string | null;
  targetSrc: string | null;
  sourceLocale: string;
  targetLocale: string;
  sourcePaneVisible: boolean;
  canEdit: boolean;
  isBusy: boolean;
  /** True while a generation started outside this workspace is in flight. */
  isGenerating?: boolean;
  isLoading: boolean;
  actions: ReactNode;
  onDirtyChange: (dirty: boolean) => void;
  onRegenerate?: (input: { instructions?: string }) => void | Promise<void>;
  /** Runs a targeted AI edit (markup, comment, erase, remove background) on the localised image. */
  onEdit?: (input: ContentEditorImageEditInput) => Promise<void>;
  /** The localised image is approved: editing it asks first, then sends it back to review. */
  isApproved?: boolean;
  /** Shows or hides the original next to the localised image. */
  onSourcePaneVisibleChange?: (visible: boolean) => void;
  /**
   * How to read and save the text in an image, or null for an image the app does not keep.
   * Give the same function each time: a new one loads the text again.
   */
  textRequestsFor?: (src: string | null) => ImageTextRequests | null;
  /** Why the app refused the work, such as a used up AI credit. Trying again does not help then. */
  describeRefusal?: (cause: unknown) => string | null;
  /** What one image costs, and the AI credit left. */
  aiCost?: AiCost | null;
};

/** How the image is shown: one of them, both next to each other, or one over the other. */
type ImageViewMode = "target" | "source" | "sideBySide" | "overlay";

/** The edit target in the shared edit store: this workspace shows one image. */
const EDIT_SEGMENT = "file";

/** `--ease-out-quint`. The durations below are `duration-move`, `-enter` and `-exit` in seconds. */
const EASE_OUT_QUINT = [0.23, 1, 0.32, 1] as const;

const NOTHING_CHANGED: ReadonlySet<string> = new Set();

export const ContentEditorImageWorkspace = observer(function ContentEditorImageWorkspace(
  props: ImageWorkspaceProps,
) {
  const { textRequestsFor } = props;
  const intl = useIntl();
  const [editStore] = useState(() => new ContentEditorImageEditStore());
  const editRef = useRef<AbortController | null>(null);
  const [editing, setEditing] = useState(false);
  const [editFailed, setEditFailed] = useState<{
    refusal: string | null;
    imageChanged: boolean;
  } | null>(null);
  const [pendingEdit, setPendingEdit] = useState<ImageEditDrawing | null>(null);
  const reduceMotion = useReducedMotion();
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      editRef.current?.abort();
    };
  }, []);
  const mutationRef = useRef<AbortController | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [failedInstructions, setFailedInstructions] = useState<string | null>(null);
  const [generationRefusal, setGenerationRefusal] = useState<string | null>(null);
  const [previewOutdated, setPreviewOutdated] = useState(false);
  const [observedTarget, setObservedTarget] = useState(props.targetSrc);

  const [layers, setLayers] = useState<ImageTextLayers | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "idle" | "extracting" | "saving">("loading");
  const [error, setError] = useState<string | null>(null);
  const [errorRefused, setErrorRefused] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [dirty, setDirty] = useState(false);
  /** The texts that changed after the localised image was made. */
  const [changedIds, setChangedIds] = useState<ReadonlySet<string>>(NOTHING_CHANGED);
  const listId = useId();
  const [saved, setSaved] = useState(false);
  const [reload, setReload] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [reveal, setReveal] = useState(50);
  const [wipe, setWipe] = useState(false);
  const [showRegions, setShowRegions] = useState(true);
  const [view, setView] = useState<"source" | "target">("target");
  if (observedTarget !== props.targetSrc) {
    setObservedTarget(props.targetSrc);
    setView("target");
    setPreviewOutdated(false);
    setChangedIds(NOTHING_CHANGED);
  }
  // Set in an effect: which images the app keeps depends on the address of the page.
  const [requests, setRequests] = useState<ImageTextRequests | null>(null);
  const selected = layers?.regions.find((region) => region.id === selectedId) ?? layers?.regions[0];
  const busy = props.isBusy || generating || editing || status !== "idle";
  const generationReveal = useImageGenerationReveal({
    generating: generating || editing || Boolean(props.isGenerating),
    src: props.targetSrc,
    failed: failedInstructions !== null || editFailed !== null,
  });
  const showGenerationCard = generationReveal.showLoader;
  const sourceSize = useImageNaturalSize(props.sourceSrc);
  // Nothing that people do with a key animates.
  const [byKeyboard, setByKeyboard] = useState(false);
  const slides = !reduceMotion && !byKeyboard;
  const moveTransition = { duration: slides ? 0.2 : 0, ease: EASE_OUT_QUINT };
  const enterTransition = { duration: byKeyboard ? 0 : 0.16, ease: EASE_OUT_QUINT };
  const exitTransition = { duration: byKeyboard ? 0 : 0.12, ease: EASE_OUT_QUINT };
  useEffect(() => {
    const controller = new AbortController();
    props.onDirtyChange(false);
    const found = textRequestsFor?.(props.sourceSrc) ?? null;
    setRequests(found);
    if (!found) {
      setStatus("idle");
      return () => {
        controller.abort();
        mutationRef.current?.abort();
      };
    }
    setStatus("loading");
    setError(null);
    setErrorRefused(false);
    void found
      .load(controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) {
          setLayers(next);
          setSelectedId(next?.regions[0]?.id ?? null);
          setDirty(false);
          setChangedIds(NOTHING_CHANGED);
          setConflict(false);
          props.onDirtyChange(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(intl.formatMessage(messages.loadError));
      })
      .finally(() => {
        if (!controller.signal.aborted) setStatus("idle");
      });
    return () => {
      controller.abort();
      mutationRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the props it reads are listed
  }, [props.sourceSrc, props.onDirtyChange, textRequestsFor, reload, intl]);

  async function persist(action: "extract" | "save") {
    if (!requests || (action === "save" && !layers)) return false;
    const controller = new AbortController();
    mutationRef.current = controller;
    setStatus(action === "extract" ? "extracting" : "saving");
    setError(null);
    setErrorRefused(false);
    setSaved(false);
    try {
      const next =
        action === "save" && layers
          ? await requests.save(layers, controller.signal)
          : await requests.extract(controller.signal);
      if (controller.signal.aborted) return false;
      setLayers(next);
      setSelectedId((current) =>
        next.regions.some((region) => region.id === current)
          ? current
          : (next.regions[0]?.id ?? null),
      );
      setDirty(false);
      props.onDirtyChange(Boolean(props.targetSrc));
      setPreviewOutdated(Boolean(props.targetSrc));
      setSaved(true);
      return true;
    } catch (cause) {
      if (controller.signal.aborted) return false;
      const isConflict = cause instanceof ImageTextConflictError;
      const refusal = props.describeRefusal?.(cause) ?? null;
      if (isConflict) setConflict(true);
      setErrorRefused(refusal !== null);
      setError(
        refusal ??
          intl.formatMessage(
            isConflict
              ? messages.conflict
              : action === "extract"
                ? messages.extractError
                : messages.saveError,
          ),
      );
      return false;
    } finally {
      if (!controller.signal.aborted) setStatus("idle");
    }
  }

  async function generate(instructions: string) {
    if (!props.onRegenerate) return;
    if (dirty && !(await persist("save"))) throw new Error("save_failed");
    setGenerating(true);
    setFailedInstructions(null);
    setGenerationRefusal(null);
    setGenerateOpen(false);
    setWipe(false);
    setView("target");
    try {
      await props.onRegenerate({ instructions: instructions || undefined });
      if (!mountedRef.current) return;
      setPreviewOutdated(false);
      setChangedIds(NOTHING_CHANGED);
      props.onDirtyChange(false);
    } catch (cause) {
      if (mountedRef.current) {
        setFailedInstructions(instructions);
        setGenerationRefusal(props.describeRefusal?.(cause) ?? null);
      }
    } finally {
      if (mountedRef.current) setGenerating(false);
    }
  }

  async function runEdit(drawing: ImageEditDrawing, force?: boolean) {
    if (!props.onEdit || !props.targetSrc) return;
    const controller = new AbortController();
    editRef.current = controller;
    setEditing(true);
    setEditFailed(null);
    setWipe(false);
    setView("target");
    try {
      const response = await fetch(props.targetSrc, { signal: controller.signal });
      if (!response.ok) throw new Error("Couldn't load the image to edit");
      const { image, mask, references } = await prepareImageEdit(await response.blob(), drawing);
      await props.onEdit({
        request: imageEditRequest(drawing),
        image,
        mask,
        references,
        force,
        baseFileId: storedFileIdFromAssetSrc(props.targetSrc),
        signal: controller.signal,
      });
    } catch (cause) {
      if (!controller.signal.aborted && mountedRef.current) {
        setEditFailed({
          refusal: props.describeRefusal?.(cause) ?? null,
          imageChanged: cause instanceof ContentEditorStaleFileError,
        });
      }
    } finally {
      if (mountedRef.current) setEditing(false);
    }
  }
  function requestEdit(drawing: ImageEditDrawing) {
    if (props.isApproved) setPendingEdit(drawing);
    else void runEdit(drawing);
  }

  function editRegion(id: string, update: (region: ImageTextRegion) => Partial<ImageTextRegion>) {
    if (!layers) return;
    setLayers({
      ...layers,
      regions: layers.regions.map((region) =>
        region.id === id ? { ...region, ...update(region) } : region,
      ),
    });
    setChangedIds((current) => new Set(current).add(id));
    setDirty(true);
    setSaved(false);
    props.onDirtyChange(true);
  }
  const editTranslation: ImageTextListProps["onTranslationChange"] = (id, change) =>
    editRegion(id, ({ translations }) => ({
      translations: {
        ...translations,
        [props.targetLocale]: {
          ...(translations[props.targetLocale] ?? { text: "", instructions: "" }),
          ...change,
          // What was read in the image was compared with the wording before this change.
          status: undefined,
          targetText: undefined,
        },
      },
    }));
  function openText(id: string, byPointer: boolean) {
    setSelectedId(id);
    const field = document.getElementById(imageTextFieldId(listId, id));
    field?.focus({ preventScroll: true });
    field?.closest("li")?.scrollIntoView({
      block: "nearest",
      behavior: byPointer ? preferredScrollBehavior() : "auto",
    });
  }
  const originalLabel = (
    <FormattedMessage
      {...messages.original}
      values={{ locale: <Language locale={props.sourceLocale} /> }}
    />
  );
  const translatedLabel = (
    <FormattedMessage
      {...messages.translated}
      values={{ locale: <Language locale={props.targetLocale} /> }}
    />
  );
  const displaySource = view === "source" || (!props.targetSrc && !props.sourcePaneVisible);
  const mainSrc = displaySource ? props.sourceSrc : props.targetSrc;
  const viewMode: ImageViewMode = wipe
    ? "overlay"
    : props.sourcePaneVisible && props.sourceSrc
      ? "sideBySide"
      : displaySource
        ? "source"
        : "target";
  const viewModes: { mode: ImageViewMode; label: string; disabled: boolean }[] = [
    {
      mode: "target",
      label: intl.formatMessage(messages.targetView),
      disabled: !props.targetSrc,
    },
    { mode: "source", label: intl.formatMessage(messages.sourceView), disabled: !props.sourceSrc },
    ...(props.onSourcePaneVisibleChange
      ? [
          {
            mode: "sideBySide" as const,
            label: intl.formatMessage(messages.sideBySideView),
            disabled: !props.sourceSrc,
          },
        ]
      : []),
    {
      mode: "overlay",
      label: intl.formatMessage(messages.wipe),
      disabled: !props.targetSrc || !props.sourceSrc,
    },
  ];
  function changeView(mode: ImageViewMode) {
    editStore.cancel();
    setWipe(mode === "overlay");
    setView(mode === "source" ? "source" : "target");
    if (mode !== "overlay") props.onSourcePaneVisibleChange?.(mode === "sideBySide");
  }
  const language = formatLocaleDisplayName(intl, props.targetLocale);
  const drawingTool = editStore.toolFor(EDIT_SEGMENT, props.targetLocale);
  const canEditImage = Boolean(
    props.onEdit && props.canEdit && props.targetSrc && !displaySource && !wipe,
  );
  // Where each text is on the translated image. Until that image has been read, its text is
  // looked for where the original has it: localising an image keeps the layout.
  const targetRegions = (layers?.regions ?? []).map((region) => ({
    ...region,
    bounds: region.translations[props.targetLocale]?.bounds ?? region.bounds,
  }));
  const stateOf = (region: ImageTextRegion) =>
    props.targetSrc ? imageTextState(region, props.targetLocale, changedIds.has(region.id)) : null;
  const showsTarget = !displaySource && !wipe;
  const canCompare = Boolean(showsTarget && props.targetSrc && props.sourceSrc && !drawingTool);
  const compare = useHoldToCompare(canCompare && !showGenerationCard);
  const canvasProps = {
    regions: layers?.regions ?? [],
    selectedId: selected?.id ?? null,
    onSelect: openText,
    zoom,
    reveal,
    showRegions,
    mayNotFit: ({ text, translations }: ImageTextRegion) =>
      longerThanOriginal(text, translations[props.targetLocale]?.text ?? "") !== null,
    instant: byKeyboard,
    onRevealChange: setReveal,
  };
  return (
    <Box
      minHeight="0"
      flexSize="grow"
      overflow="scrollY"
      scrollbarGutter="both"
      background="faint"
      padding={{ base: "1.5u", small: "3u" }}
    >
      <div className="@container mx-auto flex max-w-[96rem] flex-col gap-4">
        <Row
          spacing="1.5u"
          alignX="spaceBetween"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
        >
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
            <SegmentedControl
              aria-label={intl.formatMessage(messages.viewMode)}
              size="compact"
              value={viewMode}
              onValueChange={changeView}
              onKeyDownCapture={() => setByKeyboard(true)}
              onPointerDownCapture={() => setByKeyboard(false)}
            >
              {viewModes.map(({ mode, label, disabled }) => (
                <SegmentedControlItem key={mode} value={mode} disabled={disabled}>
                  {label}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
            <Button
              size="xs"
              variant="ghost"
              aria-pressed={showRegions}
              onClick={(event) => {
                setByKeyboard(isKeyboardPress(event.nativeEvent));
                setShowRegions(!showRegions);
              }}
            >
              {intl.formatMessage(showRegions ? messages.hideLayers : messages.showLayers)}
            </Button>
            {canCompare ? (
              <Button
                size="xs"
                variant="ghost"
                aria-pressed={compare.held}
                {...compare.buttonProps}
              >
                {intl.formatMessage(messages.holdToCompare)}
                <Shortcut keys={HOLD_TO_COMPARE_KEY} />
              </Button>
            ) : null}
          </Row>
          <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              {intl.formatMessage(messages.zoom)}
              <input
                aria-label={intl.formatMessage(messages.zoom)}
                type="range"
                min={50}
                max={200}
                step={10}
                value={zoom}
                onChange={(event) => setZoom(Number(event.target.value))}
                className="w-24 accent-primary"
              />
              <Column tagName="span" width="2.25rem" alignY="center" textNumeric="tabular">
                {zoom}%
              </Column>
            </label>
            <Button size="xs" variant="ghost" onClick={() => setZoom(100)}>
              {intl.formatMessage(messages.fit)}
            </Button>
          </Row>
        </Row>
        <div
          className={cn(
            "grid items-start gap-4",
            // Two images need the room that one leaves for the list.
            viewMode === "sideBySide"
              ? "@6xl:grid-cols-[minmax(0,1fr)_22rem]"
              : "@3xl:grid-cols-[minmax(0,1fr)_20rem] @6xl:grid-cols-[minmax(0,1fr)_25rem]",
          )}
        >
          <div
            className={cn(
              "relative grid min-w-0 items-start gap-4",
              // Share the header track, including wrapped actions, only when comparing two images.
              viewMode === "sideBySide" &&
                "@3xl:grid-cols-2 @3xl:items-stretch @3xl:gap-y-0 @3xl:[&>section]:row-span-2 @3xl:[&>section]:grid @3xl:[&>section]:grid-rows-subgrid",
            )}
          >
            <AnimatePresence initial={false} mode="popLayout">
              {props.sourcePaneVisible && !wipe && props.sourceSrc ? (
                <motion.section
                  key="source"
                  layout={slides ? "position" : false}
                  initial={{ opacity: byKeyboard ? 1 : 0, x: slides ? -24 : 0 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: slides ? -24 : 0, transition: exitTransition }}
                  transition={{ ...enterTransition, layout: moveTransition }}
                  className="min-w-0 border border-border-faint bg-card shadow-resting"
                  aria-label={intl.formatMessage(messages.sourceAlt)}
                >
                  <Box border="bottom" paddingX="2u" paddingY="1.5u">
                    <Title tagName="h2" typographyRole="group-title">
                      {originalLabel}
                    </Title>
                  </Box>
                  <ImageCanvas
                    key={props.sourceSrc}
                    {...canvasProps}
                    src={props.sourceSrc}
                    label={intl.formatMessage(messages.sourceAlt)}
                  />
                </motion.section>
              ) : null}
              <motion.section
                key="target"
                layout={slides ? "position" : false}
                transition={moveTransition}
                className="min-w-0 border border-border-faint bg-card shadow-resting"
                aria-label={intl.formatMessage(
                  displaySource && !showGenerationCard ? messages.sourceAlt : messages.targetAlt,
                )}
              >
                <Box>
                  <Box
                    display="flex"
                    flexWrap="wrap"
                    alignY="center"
                    alignX="spaceBetween"
                    spacing="1.5u"
                    border="bottom"
                    paddingX="2u"
                    paddingY="1.5u"
                  >
                    <Title tagName="h2" typographyRole="group-title">
                      {showGenerationCard ? (
                        translatedLabel
                      ) : wipe ? (
                        <>
                          {originalLabel} / {translatedLabel}
                        </>
                      ) : displaySource ? (
                        originalLabel
                      ) : (
                        translatedLabel
                      )}
                    </Title>
                    <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                      {props.actions}
                      {props.onRegenerate && props.canEdit ? (
                        <Button
                          size="xs"
                          variant={
                            props.targetSrc && !dirty && !previewOutdated ? "outline" : "default"
                          }
                          pending={generating || props.isBusy}
                          pendingLabel={intl.formatMessage(generateImageMessages.localising)}
                          disabled={!props.sourceSrc || busy || conflict}
                          onClick={() => setGenerateOpen(true)}
                        >
                          {intl.formatMessage(
                            dirty
                              ? props.targetSrc
                                ? generateImageMessages.saveRegenerate
                                : generateImageMessages.saveLocalise
                              : props.targetSrc
                                ? generateImageMessages.regenerate
                                : generateImageMessages.localise,
                          )}
                        </Button>
                      ) : null}
                    </Row>
                  </Box>
                  {canEditImage && !showGenerationCard ? (
                    <Box border="bottom" paddingX="2u" paddingY="1u">
                      <ContentEditorImageEditActions
                        layout="toolbar"
                        store={editStore}
                        segmentId={EDIT_SEGMENT}
                        locale={props.targetLocale}
                        language={language}
                        hasImage
                        busy={busy || conflict}
                        canEdit
                        onRemoveBackground={() => requestEdit({ kind: "removeBackground" })}
                        onApply={() => {
                          const taken = editStore.takeDrawing();
                          if (taken) requestEdit(taken.drawing);
                        }}
                      />
                    </Box>
                  ) : null}
                </Box>
                <Box>
                  {showGenerationCard ? (
                    <Box background="faint" padding={{ base: "2u", small: "3u" }}>
                      <ImageGenerationLoadingCard
                        width={sourceSize?.width}
                        height={sourceSize?.height}
                        maxHeight="70vh"
                        revealSrc={generationReveal.revealSrc}
                        revealAlt={intl.formatMessage(messages.targetAlt)}
                        onRevealComplete={generationReveal.onRevealComplete}
                      />
                    </Box>
                  ) : props.isLoading ? (
                    <Box display="flex" minHeight="frame" alignX="center" alignY="center">
                      <Spinner />
                    </Box>
                  ) : mainSrc ? (
                    <ImageCanvas
                      key={`${mainSrc}:${wipe}`}
                      {...canvasProps}
                      src={wipe && props.sourceSrc ? props.sourceSrc : mainSrc}
                      compareSrc={wipe ? props.targetSrc : null}
                      regions={displaySource || wipe ? canvasProps.regions : targetRegions}
                      showRegions={showRegions && !drawingTool}
                      stateOf={showsTarget ? stateOf : undefined}
                      frameIds={listId}
                      peekSrc={canCompare ? props.sourceSrc : null}
                      peeking={compare.held}
                      label={intl.formatMessage(
                        displaySource ? messages.sourceAlt : messages.targetAlt,
                      )}
                      overlay={
                        drawingTool && canEditImage ? (
                          <ContentEditorImageEditOverlay store={editStore} tool={drawingTool} />
                        ) : null
                      }
                    />
                  ) : (
                    <Box tagName="p" padding="3u" textSize="small" textTone="subtle">
                      {intl.formatMessage(messages.emptyTarget)}
                    </Box>
                  )}
                  {wipe && !showGenerationCard ? (
                    <Box
                      tagName="p"
                      border="top"
                      paddingX="2u"
                      paddingY="1u"
                      textSize="xsmall"
                      textTone="subtle"
                    >
                      {intl.formatMessage(messages.dividerHint)}
                    </Box>
                  ) : null}
                  {failedInstructions !== null && !showGenerationCard ? (
                    <Box
                      display="flex"
                      flexWrap="wrap"
                      alignY="center"
                      alignX="spaceBetween"
                      spacing="1.5u"
                      border="top"
                      padding="2u"
                    >
                      <Text role="alert" size="small" tone="critical">
                        {generationRefusal ??
                          intl.formatMessage(generateImageMessages.generationError)}
                      </Text>
                      {generationRefusal || !props.canEdit ? null : (
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={busy || conflict}
                          onClick={() => void generate(failedInstructions).catch(() => undefined)}
                        >
                          {intl.formatMessage(messages.retry)}
                        </Button>
                      )}
                    </Box>
                  ) : null}
                  {editFailed && !showGenerationCard ? (
                    <Box
                      tagName="p"
                      role="alert"
                      border="top"
                      padding="2u"
                      textSize="small"
                      textTone="critical"
                    >
                      {editFailed.refusal ??
                        intl.formatMessage(
                          editFailed.imageChanged
                            ? contentEditorStaleFileNoticeMessages.imageEditRefused
                            : imageEditMessages.editError,
                        )}
                    </Box>
                  ) : null}
                  {previewOutdated ? (
                    <Box
                      tagName="p"
                      role="status"
                      border="top"
                      padding="2u"
                      textSize="small"
                      textTone="subtle"
                    >
                      {intl.formatMessage(messages.previewOutdated)}
                    </Box>
                  ) : null}
                  {!props.targetSrc && !showGenerationCard ? (
                    <Box tagName="p" border="top" padding="2u" textSize="small" textTone="subtle">
                      {intl.formatMessage(messages.noTarget)}
                    </Box>
                  ) : null}
                </Box>
              </motion.section>
            </AnimatePresence>
          </div>
          <aside
            aria-label={intl.formatMessage(messages.layers)}
            className={cn(
              "flex min-w-0 flex-col border border-border-faint bg-card shadow-resting",
              // Beside the image, the list scrolls by itself and the image stays in view.
              viewMode === "sideBySide"
                ? "@6xl:sticky @6xl:top-0 @6xl:max-h-[calc(100dvh-9rem)]"
                : "@3xl:sticky @3xl:top-0 @3xl:max-h-[calc(100dvh-9rem)]",
            )}
          >
            <Box
              display="flex"
              flexWrap="wrap"
              alignY="center"
              spacing="1u"
              border="bottom"
              paddingX="2u"
              paddingY="1.5u"
            >
              <Title tagName="h2" typographyRole="group-title">
                {intl.formatMessage(messages.layers)}
                {layers ? (
                  <Box tagName="span" paddingStart="1u" textTone="subtle" textNumeric="tabular">
                    {intl.formatNumber(layers.regions.length)}
                  </Box>
                ) : null}
              </Title>
              {layers ? <ImageTextSummary states={layers.regions.map(stateOf)} /> : null}
              {layers && props.canEdit ? (
                <Box pushToEnd>
                  <Button
                    size="xs"
                    variant="outline"
                    pending={status === "saving"}
                    pendingLabel={intl.formatMessage(messages.saving)}
                    disabled={!dirty || busy || conflict}
                    onClick={() => void persist("save")}
                  >
                    {intl.formatMessage(messages.save)}
                  </Button>
                </Box>
              ) : null}
            </Box>
            {props.canEdit ? null : (
              <Box border="bottom" padding="2u">
                <LockedNote kind="viewOnly">
                  <FormattedMessage {...messages.askToChange} />
                </LockedNote>
              </Box>
            )}
            {status === "loading" ? (
              <Box padding="2u">
                <Spinner />
              </Box>
            ) : !layers && !props.canEdit ? null : !layers ? (
              <Box padding="2u">
                <Rows spacing="2u">
                  <Text size="small" tone="subtle">
                    {intl.formatMessage(requests ? messages.intro : messages.external)}
                  </Text>
                  <Button
                    size="sm"
                    variant="outline"
                    pending={status === "extracting"}
                    pendingLabel={intl.formatMessage(messages.extracting)}
                    disabled={!requests || busy || Boolean(error)}
                    onClick={() => void persist("extract")}
                  >
                    {intl.formatMessage(messages.extract)}
                  </Button>
                </Rows>
              </Box>
            ) : layers.regions.length === 0 ? (
              <Box padding="2u">
                <Text size="small" tone="subtle">
                  {intl.formatMessage(messages.empty)}
                </Text>
              </Box>
            ) : (
              <Box flexSize="fill" overflow="scrollY" entrance="fade">
                <ImageTextList
                  id={listId}
                  regions={layers.regions}
                  sourceLocale={props.sourceLocale}
                  targetLocale={props.targetLocale}
                  selectedId={selected?.id ?? null}
                  canEdit={props.canEdit}
                  disabled={busy}
                  stateOf={stateOf}
                  onSelect={setSelectedId}
                  onTextChange={(id, text) => editRegion(id, () => ({ text }))}
                  onTranslationChange={editTranslation}
                  onNext={(id) => openText(id, false)}
                  onLeave={(id) => {
                    const frame = document.getElementById(textFrameId(listId, id));
                    // With the frames hidden there is nothing to go to, only the field to leave.
                    if (frame) frame.focus();
                    else document.getElementById(imageTextFieldId(listId, id))?.blur();
                  }}
                />
              </Box>
            )}
            {layers?.regions.length || error || dirty || saved ? (
              <Box border="top" paddingX="2u" paddingY="1.5u">
                <Rows spacing="1u">
                  {error ? (
                    <Rows spacing="0.5u">
                      <Text role="alert" size="small" tone="critical">
                        {error}
                      </Text>
                      {errorRefused || (!props.canEdit && !conflict) ? null : (
                        <Row spacing="0" width="auto" constrainChildren={false}>
                          <Button
                            size="xs"
                            variant="outline"
                            disabled={busy}
                            onClick={() => {
                              if (conflict) setReload((value) => value + 1);
                              else if (!layers) void persist("extract");
                              else void persist("save");
                            }}
                          >
                            {intl.formatMessage(conflict ? messages.reload : messages.retry)}
                          </Button>
                        </Row>
                      )}
                    </Rows>
                  ) : null}
                  {dirty ? (
                    <Text role="status" size="small">
                      {intl.formatMessage(messages.unsaved)}
                    </Text>
                  ) : saved ? (
                    <Text role="status" size="small">
                      {intl.formatMessage(messages.saved)}
                    </Text>
                  ) : layers?.regions.length ? (
                    <Text size="small">{intl.formatMessage(messages.inferred)}</Text>
                  ) : null}
                  {layers?.regions.length && props.canEdit ? <ImageTextKeys /> : null}
                </Rows>
              </Box>
            ) : null}
          </aside>
        </div>
      </div>
      {props.onRegenerate ? (
        <ContentEditorFileGenerateDialog
          open={generateOpen}
          onOpenChange={setGenerateOpen}
          mode={props.targetSrc ? "regenerate" : "generate"}
          viewerId="image"
          isSubmitting={generating || props.isBusy || status === "saving"}
          onSubmit={generate}
          describeRefusal={props.describeRefusal}
          aiCost={props.aiCost}
          imageContext={{
            targetLocale: props.targetLocale,
            layerCount: layers?.regions.length ?? 0,
            hasUnsavedLayers: dirty,
          }}
        />
      ) : null}
      <ConfirmDialog
        open={pendingEdit !== null}
        onOpenChange={(open) => {
          if (!open) setPendingEdit(null);
        }}
        title={intl.formatMessage(imageEditMessages.editApprovedTitle, { language })}
        description={intl.formatMessage(imageEditMessages.editApprovedDescription)}
        cancelLabel={intl.formatMessage(imageEditMessages.cancel)}
        confirmLabel={intl.formatMessage(imageEditMessages.editApprovedConfirm)}
        icon={PencilSimpleIcon}
        onConfirm={() => {
          const drawing = pendingEdit;
          setPendingEdit(null);
          if (drawing) void runEdit(drawing, true);
        }}
      />
    </Box>
  );
});
