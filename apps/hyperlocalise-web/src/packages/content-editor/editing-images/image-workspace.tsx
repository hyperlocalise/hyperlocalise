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
import { Column } from "@/components/ui/layout/column";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { ImageCanvas } from "./image-canvas";
import { ContentEditorFileGenerateDialog } from "@/packages/content-editor/generating-files/file-generate-dialog";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { FormattedMessage, useIntl } from "react-intl";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { LockedNote } from "@/components/ui/locked";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/ui/spinner";
import { ImageGenerationLoadingCard } from "@/components/ui/image-generation-loading-card";
import { useImageGenerationReveal } from "@/components/ui/use-image-generation-reveal";
import { Language } from "@/components/ui/language";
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
import { ImageTextConflictError, type ImageTextRequests } from "./image-text-requests";
import { imageViewerMessages as messages } from "./image-viewer.messages";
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
};

/** How the image is shown: one of them, both next to each other, or one over the other. */
type ImageViewMode = "target" | "source" | "sideBySide" | "overlay";

/** The edit target in the shared edit store: this workspace shows one image. */
const EDIT_SEGMENT = "file";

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
  const transition = { duration: reduceMotion ? 0 : 0.2, ease: "easeOut" as const };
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

  function editRegion(update: Partial<ImageTextRegion>) {
    if (!selected || !layers) return;
    setLayers({
      ...layers,
      regions: layers.regions.map((region) =>
        region.id === selected.id ? { ...region, ...update } : region,
      ),
    });
    setDirty(true);
    setSaved(false);
    props.onDirtyChange(true);
  }
  function editTranslation(field: "text" | "instructions", value: string) {
    if (!selected) return;
    editRegion({
      translations: {
        ...selected.translations,
        [props.targetLocale]: {
          ...(selected.translations[props.targetLocale] ?? { text: "", instructions: "" }),
          [field]: value,
        },
      },
    });
  }
  const originalLabel = intl.formatMessage(messages.original, {
    locale: props.sourceLocale,
  });
  const translatedLabel = intl.formatMessage(messages.translated, {
    locale: props.targetLocale,
  });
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
  const canvasProps = {
    regions: layers?.regions ?? [],
    selectedId: selected?.id ?? null,
    onSelect: setSelectedId,
    zoom,
    reveal,
    showRegions,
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
              onClick={() => setShowRegions(!showRegions)}
            >
              {intl.formatMessage(showRegions ? messages.hideLayers : messages.showLayers)}
            </Button>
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
        <div className="grid items-start gap-4 @6xl:grid-cols-[minmax(0,1fr)_20rem]">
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
                  layout={reduceMotion ? false : "position"}
                  initial={{ opacity: reduceMotion ? 1 : 0, x: reduceMotion ? 0 : -24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: reduceMotion ? 0 : -24 }}
                  transition={transition}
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
                layout={reduceMotion ? false : "position"}
                transition={transition}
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
                      {showGenerationCard
                        ? translatedLabel
                        : wipe
                          ? `${originalLabel} / ${translatedLabel}`
                          : displaySource
                            ? originalLabel
                            : translatedLabel}
                    </Title>
                    <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                      {props.actions}
                      {props.onRegenerate && props.canEdit ? (
                        <Button
                          size="xs"
                          variant={props.targetSrc ? "outline" : "default"}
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
                    <div className="flex min-h-72 items-center justify-center">
                      <Spinner />
                    </div>
                  ) : mainSrc ? (
                    <ImageCanvas
                      key={`${mainSrc}:${wipe}`}
                      {...canvasProps}
                      src={wipe && props.sourceSrc ? props.sourceSrc : mainSrc}
                      compareSrc={wipe ? props.targetSrc : null}
                      regions={displaySource || wipe ? canvasProps.regions : targetRegions}
                      showRegions={showRegions && !drawingTool}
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
          <Box
            tagName="aside"
            minWidth="0"
            border="standard"
            borderTone="faint"
            background="surface"
            shadow="resting"
            aria-label={intl.formatMessage(messages.layers)}
          >
            <Box
              display="flex"
              alignY="center"
              alignX="spaceBetween"
              spacing="1u"
              border="bottom"
              padding="2u"
            >
              <Title tagName="h2" typographyRole="group-title">
                {intl.formatMessage(messages.layers)}
                {layers ? (
                  <Box tagName="span" paddingStart="1u" textTone="subtle" textNumeric="tabular">
                    {layers.regions.length}
                  </Box>
                ) : null}
              </Title>
              {layers && props.canEdit ? (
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
              ) : null}
            </Box>
            <Box display="flex" flexDirection="column" spacing="2u" padding="2u">
              {props.canEdit ? null : (
                <LockedNote kind="viewOnly">
                  <FormattedMessage {...messages.askToChange} />
                </LockedNote>
              )}
              {status === "loading" ? (
                <Spinner />
              ) : !layers && !props.canEdit ? null : !layers ? (
                <>
                  <Text size="small" tone="subtle">
                    {intl.formatMessage(requests ? messages.intro : messages.external)}
                  </Text>
                  <Button
                    size="sm"
                    pending={status === "extracting"}
                    pendingLabel={intl.formatMessage(messages.extracting)}
                    disabled={!requests || busy || Boolean(error)}
                    onClick={() => void persist("extract")}
                  >
                    {intl.formatMessage(messages.extract)}
                  </Button>
                </>
              ) : layers.regions.length === 0 ? (
                <Text size="small" tone="subtle">
                  {intl.formatMessage(messages.empty)}
                </Text>
              ) : (
                <>
                  <Text size="xsmall" tone="subtle">
                    {intl.formatMessage(messages.inferred)}
                  </Text>
                  <Box flexSize="fixed">
                    <ScrollArea maxHeight="small">
                      <Rows spacing="0.5u">
                        {layers.regions.map((region, index) => (
                          <Button
                            key={region.id}
                            size="sm"
                            variant={region.id === selected?.id ? "secondary" : "ghost"}
                            align="start"
                            aria-pressed={region.id === selected?.id}
                            onClick={() => canvasProps.onSelect(region.id)}
                          >
                            <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular">
                              {index + 1}
                            </Text>
                            <Text tagName="span" lineClamp={1} size="inherit">
                              {region.text ||
                                intl.formatMessage(messages.region, { index: index + 1 })}
                            </Text>
                          </Button>
                        ))}
                      </Rows>
                    </ScrollArea>
                  </Box>
                  {selected ? (
                    <ViewOnlyFields when={!props.canEdit}>
                      <label className="flex flex-col gap-2 text-xs font-medium">
                        {intl.formatMessage(messages.sourceText)}
                        <Textarea
                          value={selected.text}
                          maxLength={4000}
                          disabled={busy}
                          onChange={(event) => editRegion({ text: event.target.value })}
                          minHeight="medium"
                        />
                      </label>
                      <label className="flex flex-col gap-2 text-xs font-medium">
                        <Text tagName="span" size="inherit">
                          <FormattedMessage
                            {...messages.replacement}
                            values={{
                              locale: <Language locale={props.targetLocale} show="code" />,
                            }}
                          />
                        </Text>
                        <Textarea
                          value={selected.translations[props.targetLocale]?.text ?? ""}
                          maxLength={4000}
                          disabled={busy}
                          placeholder={intl.formatMessage(messages.replacementHint)}
                          onChange={(event) => editTranslation("text", event.target.value)}
                          minHeight="medium"
                        />
                      </label>
                      <label className="flex flex-col gap-2 text-xs font-medium">
                        <Text tagName="span" size="inherit">
                          <FormattedMessage
                            {...messages.instructions}
                            values={{
                              locale: <Language locale={props.targetLocale} show="code" />,
                            }}
                          />
                        </Text>
                        <Textarea
                          value={selected.translations[props.targetLocale]?.instructions ?? ""}
                          maxLength={2000}
                          disabled={busy}
                          placeholder={intl.formatMessage(messages.instructionsHint)}
                          onChange={(event) => editTranslation("instructions", event.target.value)}
                          minHeight="medium"
                        />
                      </label>
                    </ViewOnlyFields>
                  ) : null}
                </>
              )}
              {error ? (
                <Rows spacing="1u">
                  <Text role="alert" size="small" tone="critical">
                    {error}
                  </Text>
                  {errorRefused || (!props.canEdit && !conflict) ? null : (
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
                  )}
                </Rows>
              ) : null}
              {dirty ? (
                <Text role="status" size="xsmall" tone="subtle">
                  {intl.formatMessage(messages.unsaved)}
                </Text>
              ) : saved ? (
                <Text role="status" size="xsmall" tone="subtle">
                  {intl.formatMessage(messages.saved)}
                </Text>
              ) : null}
            </Box>
          </Box>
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
