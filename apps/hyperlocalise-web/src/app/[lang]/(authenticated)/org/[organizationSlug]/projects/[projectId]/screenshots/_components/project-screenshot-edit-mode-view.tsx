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
import { MessageText } from "@/components/content-editor/message-format/message-text";
import { useEffect, useId, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  CheckIcon,
  ImageIcon,
  PlusIcon,
  TrashIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { FormattedMessage, useIntl } from "react-intl";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ImageLightbox } from "@/components/ui/image-lightbox/image-lightbox";
import type {
  ImageLightboxEditableMarker,
  ImageLightboxEditOptions,
} from "@/components/ui/image-lightbox/image-lightbox-edit-layer";
import { markerForDrop } from "@/components/ui/image-lightbox/image-lightbox-markers";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Spinner } from "@/components/ui/spinner";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";
import type {
  ProjectScreenshotBinding,
  ProjectScreenshotDetailResponse,
  ProjectScreenshotMarker,
} from "@/lib/visual-context/project-screenshots.types";

import { projectScreenshotEditModeMessages as messages } from "./project-screenshot-edit-mode.messages";
import type { ProjectScreenshotKeyOption } from "./project-screenshots-match-dialog";

/** Drag data type for a string dragged from the search onto the image. */
export const SCREENSHOT_STRING_DRAG_TYPE = "application/x-hyperlocalise-string";

const SEARCH_DEBOUNCE_MS = 250;
const ACCEPTED_IMAGE_TYPES = "image/png,image/jpeg,image/webp";

export type ProjectScreenshotEditModeViewProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail: ProjectScreenshotDetailResponse | null;
  isLoading: boolean;
  isError: boolean;
  /** Box positions saved locally while the server catches up, by binding id. */
  markerOverrides?: Record<string, ProjectScreenshotMarker>;
  /** Bindings with a request in flight. */
  busyBindingIds?: ReadonlySet<string>;
  /** Shown in the side panel, above the strings. */
  failure?: ReactNode;
  /** What is happening, or happened, to the tags after the image was replaced. */
  imageNotice?: ReactNode;
  onSearchKeys: (search: string, signal: AbortSignal) => Promise<ProjectScreenshotKeyOption[]>;
  onCreateBinding: (
    option: ProjectScreenshotKeyOption,
    marker: ProjectScreenshotMarker | null,
  ) => void;
  onUpdateMarker: (bindingId: string, marker: ProjectScreenshotMarker) => void;
  onRemoveBinding: (bindingId: string) => void;
  onAcceptBinding: (bindingId: string) => void;
  onMatchAgain: () => void;
  isMatching: boolean;
  onReplaceImage: (file: File) => void;
  isReplacing: boolean;
};

function bindingTone(binding: ProjectScreenshotBinding): ImageLightboxEditableMarker["tone"] {
  if (binding.missingFromImage) return "missing";
  return binding.source === "auto" ? "auto" : "manual";
}

export function ProjectScreenshotEditModeView({
  open,
  onOpenChange,
  detail,
  isLoading,
  isError,
  markerOverrides = {},
  busyBindingIds = new Set(),
  failure,
  imageNotice,
  onSearchKeys,
  onCreateBinding,
  onUpdateMarker,
  onRemoveBinding,
  onAcceptBinding,
  onMatchAgain,
  isMatching,
  onReplaceImage,
  isReplacing,
}: ProjectScreenshotEditModeViewProps) {
  const intl = useIntl();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProjectScreenshotMarker | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [replacement, setReplacement] = useState<File | null>(null);

  const screenshot = detail?.screenshot ?? null;
  const bindings = useMemo(() => detail?.bindings ?? [], [detail]);
  const canManage = detail?.canManage ?? false;
  const title =
    screenshot?.name?.trim() || screenshot?.filename || intl.formatMessage(messages.untitled);

  // Forget a selection whose binding is gone, for example after a reject.
  const selectedExists = selectedId === null || bindings.some((item) => item.id === selectedId);
  const effectiveSelectedId = selectedExists ? selectedId : null;

  const markers = useMemo<ImageLightboxEditableMarker[]>(
    () =>
      bindings.flatMap((binding, index) => {
        const marker = markerOverrides[binding.id] ?? binding.marker;
        if (!marker) return [];
        return [
          {
            ...marker,
            id: binding.id,
            label: binding.key,
            number: index + 1,
            tone: bindingTone(binding),
          },
        ];
      }),
    [bindings, markerOverrides],
  );

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setDraft(null);
      setSelectedId(null);
      setReplacement(null);
    }
    onOpenChange(next);
  };

  const createBinding = (
    option: ProjectScreenshotKeyOption,
    marker: ProjectScreenshotMarker | null,
  ) => {
    const existing = bindings.find((binding) => binding.externalStringId === option.id);
    if (existing) {
      if (!marker || (existing.marker && !existing.missingFromImage)) return;
      onUpdateMarker(existing.id, marker);
      setSelectedId(existing.id);
    } else {
      onCreateBinding(option, marker);
    }
    setDraft(null);
  };

  const edit: ImageLightboxEditOptions = {
    markers,
    selectedMarkerId: effectiveSelectedId,
    onSelectMarker: setSelectedId,
    onChangeMarker: onUpdateMarker,
    onRemoveMarker: (id) => {
      onRemoveBinding(id);
      setSelectedId(null);
    },
    draft,
    onDraftChange: setDraft,
    dropDataType: SCREENSHOT_STRING_DRAG_TYPE,
    onDrop: (data, point, imageSize) => {
      const option = parseDraggedString(data);
      if (!option) return;
      createBinding(option, markerForDrop(point, option.sourceText || option.key, imageSize));
    },
    readOnly: !canManage,
  };

  const sidePanel = (
    <EditModeSidePanel
      detail={detail}
      isLoading={isLoading}
      isError={isError}
      canManage={canManage}
      bindings={bindings}
      selectedId={effectiveSelectedId}
      onSelect={setSelectedId}
      draft={draft}
      onCancelDraft={() => setDraft(null)}
      busyBindingIds={busyBindingIds}
      failure={failure}
      imageNotice={imageNotice}
      onSearchKeys={onSearchKeys}
      onPick={(option) => createBinding(option, draft)}
      onRemoveBinding={onRemoveBinding}
      onAcceptBinding={onAcceptBinding}
      open={open}
    />
  );

  return (
    <>
      <ImageLightbox
        open={open}
        onOpenChange={handleOpenChange}
        alt={title}
        title={title}
        imageUrl={screenshot?.imageUrl ?? ""}
        edit={screenshot ? edit : undefined}
        sidePanel={sidePanel}
        workspaceBackLabel={intl.formatMessage(messages.backToScreenshots)}
        headerActions={
          detail ? (
            canManage ? (
              <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
                <Button
                  size="sm"
                  variant="outline"
                  pending={isReplacing}
                  pendingLabel={<FormattedMessage {...messages.replacing} />}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImageIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.replaceImage} />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  pending={isMatching}
                  pendingLabel={<FormattedMessage {...messages.matching} />}
                  onClick={onMatchAgain}
                >
                  <UnicornIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.matchAgain} />
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ACCEPTED_IMAGE_TYPES}
                  hidden
                  data-testid="replace-image-input"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) setReplacement(file);
                  }}
                />
              </Row>
            ) : (
              <Badge variant="secondary">
                <FormattedMessage {...messages.viewOnly} />
              </Badge>
            )
          ) : null
        }
      />

      <AlertDialog
        open={open && canManage && replacement !== null}
        onOpenChange={(next) => {
          if (!next) setReplacement(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...messages.replacementTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage {...messages.replacementDescription} />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Box
            display="flex"
            minWidth="0"
            alignY="center"
            spacing="1u"
            borderRadius="medium"
            border="standard"
            background="muted"
            padding="1.5u"
          >
            <ImageIcon className="size-5 shrink-0 text-primary" />
            <Tooltip whenTruncated>
              <TooltipTrigger
                render={<Text tagName="span" lineClamp={1} weight="medium" size="inherit" />}
              >
                {replacement?.name}
              </TooltipTrigger>
              <TooltipContent>{replacement?.name}</TooltipContent>
            </Tooltip>
          </Box>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <FormattedMessage {...messages.cancelDraft} />
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (replacement) onReplaceImage(replacement);
                setReplacement(null);
              }}
            >
              <FormattedMessage {...messages.replaceImage} />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function parseDraggedString(data: string): ProjectScreenshotKeyOption | null {
  try {
    const value = JSON.parse(data) as Partial<ProjectScreenshotKeyOption>;
    if (typeof value.id !== "string" || typeof value.key !== "string") return null;
    return { id: value.id, key: value.key, sourceText: value.sourceText ?? "" };
  } catch {
    return null;
  }
}

function EditModeSidePanel({
  detail,
  isLoading,
  isError,
  canManage,
  bindings,
  selectedId,
  onSelect,
  draft,
  onCancelDraft,
  busyBindingIds,
  failure,
  imageNotice,
  onSearchKeys,
  onPick,
  onRemoveBinding,
  onAcceptBinding,
  open,
}: {
  detail: ProjectScreenshotDetailResponse | null;
  isLoading: boolean;
  isError: boolean;
  canManage: boolean;
  bindings: ProjectScreenshotBinding[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  draft: ProjectScreenshotMarker | null;
  onCancelDraft: () => void;
  busyBindingIds: ReadonlySet<string>;
  failure?: ReactNode;
  /** What is happening, or happened, to the tags after the image was replaced. */
  imageNotice?: ReactNode;
  onSearchKeys: (search: string, signal: AbortSignal) => Promise<ProjectScreenshotKeyOption[]>;
  onPick: (option: ProjectScreenshotKeyOption) => void;
  onRemoveBinding: (id: string) => void;
  onAcceptBinding: (id: string) => void;
  open: boolean;
}) {
  const [tab, setTab] = useState<"review" | "tagged" | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const taggedHeadingId = useId();

  useEffect(() => {
    if (!selectedId) return;
    const row = listRef.current?.querySelector<HTMLElement>(`[data-binding-id="${selectedId}"]`);
    row?.scrollIntoView?.({ block: "nearest" });
  }, [selectedId, bindings]);

  if (isError) {
    return (
      <Box tagName="p" padding="2u" textSize="small" textTone="critical">
        <FormattedMessage {...messages.loadFailed} />
      </Box>
    );
  }
  if (isLoading || !detail) {
    return (
      <Box
        tagName="p"
        display="flex"
        alignY="center"
        spacing="1u"
        padding="2u"
        textSize="small"
        textTone="subtle"
      >
        <Spinner />
        <FormattedMessage {...messages.loading} />
      </Box>
    );
  }

  const manualCount = bindings.filter((item) => item.source === "manual").length;
  const autoCount = bindings.length - manualCount;
  const missingCount = bindings.filter((item) => item.missingFromImage).length;
  const selectedBinding = bindings.find((binding) => binding.id === selectedId);
  const selectedTab = selectedBinding
    ? selectedBinding.source === "auto"
      ? "review"
      : "tagged"
    : null;
  const activeTab = selectedTab ?? tab ?? (autoCount > 0 ? "review" : "tagged");
  const shownBindings = bindings
    .map((binding, index) => ({ binding, number: index + 1 }))
    .filter(({ binding }) =>
      activeTab === "review" ? binding.source === "auto" : binding.source === "manual",
    );
  const showSearch = canManage && (addOpen || draft !== null);

  return (
    <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column">
      <Box
        display="flex"
        flexDirection="column"
        spacing="1u"
        border="bottom"
        paddingX={{ base: "2u", small: "2u" }}
        paddingY={{ base: "1.5u", small: "2u" }}
      >
        <Row
          spacing="1u"
          alignX="spaceBetween"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
        >
          <Title tagName="h2" typographyRole="section-title">
            <FormattedMessage {...messages.stringsTitle} />
          </Title>
          {canManage ? (
            <Button
              size="sm"
              variant="outline"
              aria-expanded={showSearch}
              onClick={() => {
                if (draft) onCancelDraft();
                setAddOpen(!showSearch);
              }}
            >
              <PlusIcon />
              <FormattedMessage {...messages.addTitle} />
            </Button>
          ) : null}
        </Row>
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.taggedCount} values={{ count: manualCount }} />
          {" · "}
          <FormattedMessage {...messages.reviewCount} values={{ count: autoCount }} />
        </Text>
        <Text size="small" tone="subtle">
          <FormattedMessage {...(canManage ? messages.hint : messages.readOnlyHint)} />
        </Text>
      </Box>

      {failure ? (
        <Box border="bottom" paddingX="2u" paddingY="1.5u">
          {failure}
        </Box>
      ) : null}
      {imageNotice ? (
        <Box border="bottom" paddingX="2u" paddingY="1.5u">
          {imageNotice}
        </Box>
      ) : null}

      <Box minHeight="0" flexSize="grow" overflow="scrollY">
        {draft && canManage ? (
          <Box paddingX={{ base: "2u", small: "2u" }} paddingTop="1.5u">
            <Box
              display="flex"
              alignX="spaceBetween"
              alignY="center"
              spacing="1u"
              borderRadius="medium"
              background="primary"
              paddingX="1.5u"
              paddingY="1u"
              textSize="small"
            >
              <Text tagName="span" weight="medium" size="inherit">
                <FormattedMessage {...messages.draftTitle} />
              </Text>
              <Button size="xs" variant="ghost" onClick={onCancelDraft}>
                <FormattedMessage {...messages.cancelDraft} />
              </Button>
            </Box>
          </Box>
        ) : null}

        {showSearch ? (
          <StringSearch
            bindings={bindings}
            hasDraft={draft !== null}
            onSearchKeys={onSearchKeys}
            onPick={onPick}
            open={open}
          />
        ) : null}

        {canManage && missingCount > 0 ? (
          <Box paddingX={{ base: "2u", small: "2u" }} paddingTop="1.5u">
            <Box
              tagName="p"
              display="flex"
              alignY="center"
              spacing="1u"
              borderRadius="medium"
              background="warn"
              paddingX="1.5u"
              paddingY="1u"
              textSize="small"
              textWeight="medium"
              textTone="warn"
            >
              <WarningCircleIcon className="size-4 shrink-0" />
              <FormattedMessage {...messages.missingCount} values={{ count: missingCount }} />
            </Box>
          </Box>
        ) : null}

        <Box display="flex" spacing="2u" border="bottom" paddingX={{ base: "2u", small: "2u" }}>
          {(["review", "tagged"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={activeTab === option}
              className={cn(
                "inline-flex items-center gap-2 border-b-2 border-transparent px-1 py-2.5 text-sm font-medium text-muted-foreground focus-visible:outline-ring",
                activeTab === option && "border-primary text-primary",
              )}
              onClick={() => {
                onSelect(null);
                setTab(option);
              }}
            >
              <FormattedMessage
                {...(option === "review" ? messages.reviewTab : messages.taggedTab)}
              />
              <Text tagName="span" size="xsmall" numeric="tabular">
                {option === "review" ? autoCount : manualCount}
              </Text>
            </button>
          ))}
        </Box>

        <Box tagName="section" paddingX={{ base: "2u", small: "2u" }} paddingY="1.5u">
          <VisuallyHidden tagName="h3" id={taggedHeadingId}>
            <FormattedMessage
              {...(activeTab === "review" ? messages.reviewTab : messages.taggedTitle)}
            />
          </VisuallyHidden>
          {shownBindings.length === 0 ? (
            <Text size="small" tone="subtle">
              <FormattedMessage
                {...(activeTab === "review" ? messages.noMatchesToReview : messages.noTags)}
              />
            </Text>
          ) : (
            <List ref={listRef} spacing="1u" aria-labelledby={taggedHeadingId}>
              {shownBindings.map(({ binding, number }) => (
                <BindingRow
                  key={binding.id}
                  binding={binding}
                  number={number}
                  canManage={canManage}
                  isSelected={binding.id === selectedId}
                  isBusy={busyBindingIds.has(binding.id)}
                  onSelect={() => onSelect(binding.id === selectedId ? null : binding.id)}
                  onRemove={() => onRemoveBinding(binding.id)}
                  onAccept={() => onAcceptBinding(binding.id)}
                />
              ))}
            </List>
          )}
        </Box>
      </Box>
    </Box>
  );
}

function BindingRow({
  binding,
  number,
  canManage,
  isSelected,
  isBusy,
  onSelect,
  onRemove,
  onAccept,
}: {
  binding: ProjectScreenshotBinding;
  number: number;
  canManage: boolean;
  isSelected: boolean;
  isBusy: boolean;
  onSelect: () => void;
  onRemove: () => void;
  onAccept: () => void;
}) {
  const intl = useIntl();
  const isAuto = binding.source === "auto";
  return (
    <li
      data-binding-id={binding.id}
      className={cn(
        "rounded-lg border border-transparent border-b-border px-2 py-2.5",
        isSelected &&
          (isAuto
            ? "border-warning-border bg-warning-muted"
            : "border-primary/30 bg-primary-muted"),
      )}
    >
      <Row spacing="1u" alignY="start" width="auto">
        <span
          className={cn(
            "grid min-w-6 shrink-0 place-items-center rounded-sm px-1 text-xs leading-6 font-semibold tabular-nums",
            isAuto || binding.missingFromImage
              ? "bg-warning-muted text-warning"
              : "bg-success-muted text-success",
            isSelected && "bg-primary-solid text-primary-foreground",
          )}
          aria-hidden="true"
        >
          {number}
        </span>
        <button
          type="button"
          className="min-w-0 flex-1 text-start"
          aria-pressed={isSelected}
          onClick={onSelect}
        >
          <Text tagName="span" lineClamp={2} size="small" weight="medium">
            <MessageText text={binding.sourceText} />
          </Text>
          <Tooltip whenTruncated>
            <TooltipTrigger
              render={
                <Text
                  tagName="span"
                  display="block"
                  lineClamp={1}
                  font="mono"
                  size="xsmall"
                  tone="subtle"
                />
              }
            >
              {binding.key}
            </TooltipTrigger>
            <TooltipContent>{binding.key}</TooltipContent>
          </Tooltip>
          <Box tagName="span" display="flex" flexWrap="wrap" spacing="0.5u" paddingTop="0.5u">
            <Badge variant={isAuto ? "warning" : "secondary"}>
              <FormattedMessage {...(isAuto ? messages.autoBadge : messages.manualBadge)} />
            </Badge>
            {binding.missingFromImage ? (
              <Badge variant="destructive">
                <FormattedMessage {...messages.missingBadge} />
              </Badge>
            ) : null}
            {binding.marker ? null : (
              <Badge variant="outline">
                <FormattedMessage {...messages.noBoxBadge} />
              </Badge>
            )}
          </Box>
        </button>
        {canManage ? (
          <Box display="flex" flexSize="fixed" alignY="center" spacing="0.5u">
            {isBusy ? <Spinner size="sm" /> : null}
            {isAuto ? (
              <>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        disabled={isBusy}
                        aria-label={intl.formatMessage(messages.acceptLabel, { key: binding.key })}
                        onClick={onAccept}
                      />
                    }
                  >
                    <CheckIcon />
                  </TooltipTrigger>
                  <TooltipContent>{intl.formatMessage(messages.accept)}</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        disabled={isBusy}
                        aria-label={intl.formatMessage(messages.rejectLabel, { key: binding.key })}
                        onClick={onRemove}
                      />
                    }
                  >
                    <XIcon />
                  </TooltipTrigger>
                  <TooltipContent>{intl.formatMessage(messages.reject)}</TooltipContent>
                </Tooltip>
              </>
            ) : (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      disabled={isBusy}
                      aria-label={intl.formatMessage(messages.removeLabel, { key: binding.key })}
                      onClick={onRemove}
                    />
                  }
                >
                  <TrashIcon />
                </TooltipTrigger>
                <TooltipContent>{intl.formatMessage(messages.remove)}</TooltipContent>
              </Tooltip>
            )}
          </Box>
        ) : null}
      </Row>
      {canManage && isSelected ? (
        <Box tagName="p" paddingTop="1u" paddingStart="4u" textSize="xsmall" textTone="subtle">
          <FormattedMessage
            {...(binding.marker ? messages.markerAutosave : messages.markerRepair)}
          />
          {binding.missingFromImage && binding.marker ? (
            <>
              {" "}
              <FormattedMessage {...messages.markerRepair} />
            </>
          ) : null}
        </Box>
      ) : null}
    </li>
  );
}

function StringSearch({
  bindings,
  hasDraft,
  onSearchKeys,
  onPick,
  open,
}: {
  bindings: ProjectScreenshotBinding[];
  hasDraft: boolean;
  onSearchKeys: (search: string, signal: AbortSignal) => Promise<ProjectScreenshotKeyOption[]>;
  onPick: (option: ProjectScreenshotKeyOption) => void;
  open: boolean;
}) {
  const intl = useIntl();
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<ProjectScreenshotKeyOption[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const headingId = useId();

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setStatus("loading");
      onSearchKeys(search.trim(), controller.signal)
        .then((options) => {
          setResults(options);
          setStatus("idle");
        })
        .catch(() => {
          if (!controller.signal.aborted) setStatus("error");
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, search, onSearchKeys]);

  const onDragStart = (event: DragEvent<HTMLLIElement>, option: ProjectScreenshotKeyOption) => {
    event.dataTransfer.setData(SCREENSHOT_STRING_DRAG_TYPE, JSON.stringify(option));
    event.dataTransfer.effectAllowed = "copy";
  };

  return (
    <Box tagName="section" paddingX={{ base: "2u", small: "2u" }} paddingY="1.5u">
      <VisuallyHidden tagName="h3" id={headingId}>
        <FormattedMessage {...messages.addTitle} />
      </VisuallyHidden>
      <SearchField
        autoFocus={hasDraft}
        value={search}
        onValueChange={setSearch}
        label={intl.formatMessage(messages.searchLabel)}
        placeholder={intl.formatMessage(messages.searchPlaceholder)}
      />
      <Box paddingTop="1u">
        {status === "loading" && results.length === 0 ? (
          <Row tagName="p" spacing="1u" alignY="center" textSize="small" textTone="subtle">
            <Spinner size="sm" />
            <FormattedMessage {...messages.searching} />
          </Row>
        ) : status === "error" ? (
          <Text size="small" tone="critical">
            <FormattedMessage {...messages.searchFailed} />
          </Text>
        ) : results.length === 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.noResults} />
          </Text>
        ) : (
          <List spacing="0.5u" aria-labelledby={headingId}>
            {results.map((option) => {
              const existing = bindings.find((binding) => binding.externalStringId === option.id);
              const canRepair = existing && (existing.missingFromImage || !existing.marker);
              const isBound = existing && !(hasDraft && canRepair);
              return (
                <li
                  key={option.id}
                  draggable={!isBound}
                  data-string-id={option.id}
                  aria-description={
                    isBound ? undefined : intl.formatMessage(messages.dragHint, { key: option.key })
                  }
                  onDragStart={(event) => onDragStart(event, option)}
                  className={cn(
                    "flex items-center gap-2 rounded-md border p-2",
                    isBound ? "opacity-60" : "cursor-grab active:cursor-grabbing",
                  )}
                >
                  <Box tagName="span" minWidth="0" flexSize="grow">
                    <Text tagName="span" display="block" lineClamp={1} font="mono" size="xsmall">
                      {option.key}
                    </Text>
                    <Text tagName="span" lineClamp={2} size="small">
                      <MessageText text={option.sourceText} />
                    </Text>
                  </Box>
                  {isBound ? (
                    <Badge variant="outline">
                      <FormattedMessage {...messages.tagged} />
                    </Badge>
                  ) : (
                    <Button
                      size="xs"
                      variant={hasDraft ? "default" : "outline"}
                      onClick={() => onPick(option)}
                    >
                      <FormattedMessage
                        {...(hasDraft
                          ? canRepair
                            ? messages.repairBox
                            : messages.tagDraft
                          : messages.add)}
                      />
                    </Button>
                  )}
                </li>
              );
            })}
          </List>
        )}
      </Box>
    </Box>
  );
}
