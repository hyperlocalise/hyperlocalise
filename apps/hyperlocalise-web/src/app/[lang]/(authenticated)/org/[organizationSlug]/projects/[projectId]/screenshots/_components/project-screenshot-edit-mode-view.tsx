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
import { useEffect, useId, useMemo, useRef, useState, type DragEvent } from "react";
import {
  CheckIcon,
  ImageIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SparkleIcon,
  TrashIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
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
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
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
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isReplacing}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {isReplacing ? <Spinner /> : <ImageIcon />}
                  <FormattedMessage
                    {...(isReplacing ? messages.replacing : messages.replaceImage)}
                  />
                </Button>
                <Button size="sm" variant="outline" disabled={isMatching} onClick={onMatchAgain}>
                  {isMatching ? <Spinner /> : <SparkleIcon />}
                  <FormattedMessage {...(isMatching ? messages.matching : messages.matchAgain)} />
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
              </div>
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
          <div className="flex min-w-0 items-center gap-2 rounded-lg border bg-muted p-3">
            <ImageIcon className="size-5 shrink-0 text-primary" />
            <span className="truncate font-medium" title={replacement?.name}>
              {replacement?.name}
            </span>
          </div>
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
      <p className="p-4 text-sm text-destructive">
        <FormattedMessage {...messages.loadFailed} />
      </p>
    );
  }
  if (isLoading || !detail) {
    return (
      <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
        <Spinner className="size-4" />
        <FormattedMessage {...messages.loading} />
      </p>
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
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-2 border-b px-4 py-3 sm:px-5 sm:py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
            <FormattedMessage {...messages.stringsTitle} />
          </h2>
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
        </div>
        <p className="text-xs text-muted-foreground">
          <FormattedMessage {...messages.taggedCount} values={{ count: manualCount }} />
          {" · "}
          <FormattedMessage {...messages.reviewCount} values={{ count: autoCount }} />
        </p>
        <p className="text-xs text-muted-foreground">
          <FormattedMessage {...(canManage ? messages.hint : messages.readOnlyHint)} />
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {draft && canManage ? (
          <div className="mx-4 mt-3 flex items-center justify-between gap-2 rounded-lg bg-primary-muted px-3 py-2 text-sm sm:mx-5">
            <span className="font-medium">
              <FormattedMessage {...messages.draftTitle} />
            </span>
            <Button size="xs" variant="ghost" onClick={onCancelDraft}>
              <FormattedMessage {...messages.cancelDraft} />
            </Button>
          </div>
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
          <p className="mx-4 mt-3 flex items-center gap-2 rounded-lg bg-warning-muted px-3 py-2 text-sm font-medium text-warning sm:mx-5">
            <WarningCircleIcon className="size-4 shrink-0" />
            <FormattedMessage {...messages.missingCount} values={{ count: missingCount }} />
          </p>
        ) : null}

        <div className="flex gap-4 border-b px-4 sm:px-5">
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
              <span className="text-xs tabular-nums">
                {option === "review" ? autoCount : manualCount}
              </span>
            </button>
          ))}
        </div>

        <section className="px-4 py-3 sm:px-5">
          <h3 id={taggedHeadingId} className="sr-only">
            <FormattedMessage
              {...(activeTab === "review" ? messages.reviewTab : messages.taggedTitle)}
            />
          </h3>
          {shownBindings.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              <FormattedMessage
                {...(activeTab === "review" ? messages.noMatchesToReview : messages.noTags)}
              />
            </p>
          ) : (
            <ul ref={listRef} className="space-y-1.5" aria-labelledby={taggedHeadingId}>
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
            </ul>
          )}
        </section>
      </div>
    </div>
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
      <div className="flex items-start gap-2">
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
          aria-label={intl.formatMessage(messages.selectLabel, { key: binding.key })}
          onClick={onSelect}
        >
          <span className="line-clamp-2 text-sm font-medium">{binding.sourceText}</span>
          <span
            className="mt-0.5 block truncate font-mono text-xs text-muted-foreground"
            title={binding.key}
          >
            {binding.key}
          </span>
          <span className="mt-1 flex flex-wrap gap-1">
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
          </span>
        </button>
        {canManage ? (
          <div className="flex shrink-0 items-center gap-1">
            {isBusy ? <Spinner className="size-3.5" /> : null}
            {isAuto ? (
              <>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  disabled={isBusy}
                  aria-label={intl.formatMessage(messages.acceptLabel, { key: binding.key })}
                  title={intl.formatMessage(messages.accept)}
                  onClick={onAccept}
                >
                  <CheckIcon />
                </Button>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  disabled={isBusy}
                  aria-label={intl.formatMessage(messages.rejectLabel, { key: binding.key })}
                  title={intl.formatMessage(messages.reject)}
                  onClick={onRemove}
                >
                  <XIcon />
                </Button>
              </>
            ) : (
              <Button
                size="icon-xs"
                variant="ghost"
                disabled={isBusy}
                aria-label={intl.formatMessage(messages.removeLabel, { key: binding.key })}
                title={intl.formatMessage(messages.remove)}
                onClick={onRemove}
              >
                <TrashIcon />
              </Button>
            )}
          </div>
        ) : null}
      </div>
      {canManage && isSelected ? (
        <p className="mt-2 ms-8 text-xs text-muted-foreground">
          <FormattedMessage
            {...(binding.marker ? messages.markerAutosave : messages.markerRepair)}
          />
          {binding.missingFromImage && binding.marker ? (
            <>
              {" "}
              <FormattedMessage {...messages.markerRepair} />
            </>
          ) : null}
        </p>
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
    <section className="px-4 py-3 sm:px-5">
      <h3 id={headingId} className="sr-only">
        <FormattedMessage {...messages.addTitle} />
      </h3>
      <div className="relative">
        <MagnifyingGlassIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="ps-9"
          value={search}
          autoFocus={hasDraft}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={intl.formatMessage(messages.searchPlaceholder)}
          aria-label={intl.formatMessage(messages.searchLabel)}
        />
      </div>
      <div className="mt-2">
        {status === "loading" && results.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner className="size-3.5" />
            <FormattedMessage {...messages.searching} />
          </p>
        ) : status === "error" ? (
          <p className="text-sm text-destructive">
            <FormattedMessage {...messages.searchFailed} />
          </p>
        ) : results.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            <FormattedMessage {...messages.noResults} />
          </p>
        ) : (
          <ul className="space-y-1" aria-labelledby={headingId}>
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
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-xs">{option.key}</span>
                    <span className="line-clamp-2 text-sm">{option.sourceText}</span>
                  </span>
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
          </ul>
        )}
      </div>
    </section>
  );
}
