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
import { ArrowsClockwiseIcon, CheckIcon, ImageIcon, TrashIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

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
      bindings.flatMap((binding) => {
        const marker = markerOverrides[binding.id] ?? binding.marker;
        if (!marker) return [];
        return [{ ...marker, id: binding.id, label: binding.key, tone: bindingTone(binding) }];
      }),
    [bindings, markerOverrides],
  );

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setDraft(null);
      setSelectedId(null);
    }
    onOpenChange(next);
  };

  const createBinding = (
    option: ProjectScreenshotKeyOption,
    marker: ProjectScreenshotMarker | null,
  ) => {
    onCreateBinding(option, marker);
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
      onMatchAgain={onMatchAgain}
      isMatching={isMatching}
      onReplaceImage={onReplaceImage}
      isReplacing={isReplacing}
      open={open}
    />
  );

  return (
    <ImageLightbox
      open={open}
      onOpenChange={handleOpenChange}
      alt={title}
      title={title}
      imageUrl={screenshot?.imageUrl ?? ""}
      edit={screenshot ? edit : undefined}
      sidePanel={sidePanel}
    />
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
  onMatchAgain,
  isMatching,
  onReplaceImage,
  isReplacing,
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
  onMatchAgain: () => void;
  isMatching: boolean;
  onReplaceImage: (file: File) => void;
  isReplacing: boolean;
  open: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const taggedHeadingId = useId();

  useEffect(() => {
    if (!selectedId) return;
    const row = listRef.current?.querySelector<HTMLElement>(`[data-binding-id="${selectedId}"]`);
    row?.scrollIntoView?.({ block: "nearest" });
  }, [selectedId]);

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
  const boundIds = new Set(bindings.map((item) => item.externalStringId));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 border-b p-4">
        <p className="text-sm text-muted-foreground">
          <FormattedMessage {...messages.taggedCount} values={{ count: manualCount }} />
          {" · "}
          <FormattedMessage {...messages.reviewCount} values={{ count: autoCount }} />
        </p>
        <p className="text-xs text-muted-foreground">
          <FormattedMessage {...(canManage ? messages.hint : messages.readOnlyHint)} />
        </p>
        {canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={onMatchAgain} disabled={isMatching}>
              {isMatching ? <Spinner className="size-3.5" /> : <ArrowsClockwiseIcon />}
              <FormattedMessage {...(isMatching ? messages.matching : messages.matchAgain)} />
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={isReplacing}
            >
              {isReplacing ? <Spinner className="size-3.5" /> : <ImageIcon />}
              <FormattedMessage {...(isReplacing ? messages.replacing : messages.replaceImage)} />
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_IMAGE_TYPES}
              className="hidden"
              data-testid="replace-image-input"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) onReplaceImage(file);
              }}
            />
          </div>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {draft && canManage ? (
          <div className="flex items-center justify-between gap-2 border-b bg-info-muted px-4 py-2 text-sm">
            <span className="font-medium">
              <FormattedMessage {...messages.draftTitle} />
            </span>
            <Button size="xs" variant="ghost" onClick={onCancelDraft}>
              <FormattedMessage {...messages.cancelDraft} />
            </Button>
          </div>
        ) : null}

        {draft && canManage ? (
          <StringSearch
            boundIds={boundIds}
            hasDraft
            onSearchKeys={onSearchKeys}
            onPick={onPick}
            open={open}
          />
        ) : null}

        <section className="p-4">
          <h3
            id={taggedHeadingId}
            className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase"
          >
            <FormattedMessage {...messages.taggedTitle} />
          </h3>
          {bindings.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              <FormattedMessage {...messages.noTags} />
            </p>
          ) : (
            <ul ref={listRef} className="space-y-1.5" aria-labelledby={taggedHeadingId}>
              {bindings.map((binding) => (
                <BindingRow
                  key={binding.id}
                  binding={binding}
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

        {!draft && canManage ? (
          <StringSearch
            boundIds={boundIds}
            hasDraft={false}
            onSearchKeys={onSearchKeys}
            onPick={onPick}
            open={open}
          />
        ) : null}
      </div>
    </div>
  );
}

function BindingRow({
  binding,
  canManage,
  isSelected,
  isBusy,
  onSelect,
  onRemove,
  onAccept,
}: {
  binding: ProjectScreenshotBinding;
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
        "flex items-start gap-2 rounded-md border p-2",
        isSelected && "border-primary bg-primary-muted",
        isAuto && !isSelected && "border-dashed",
      )}
    >
      <button
        type="button"
        className="min-w-0 flex-1 text-start"
        aria-pressed={isSelected}
        aria-label={intl.formatMessage(messages.selectLabel, { key: binding.key })}
        onClick={onSelect}
      >
        <span className="block truncate font-mono text-xs">{binding.key}</span>
        <span className="line-clamp-2 text-sm">{binding.sourceText}</span>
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
    </li>
  );
}

function StringSearch({
  boundIds,
  hasDraft,
  onSearchKeys,
  onPick,
  open,
}: {
  boundIds: ReadonlySet<string>;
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
    <section className="border-t p-4">
      <h3
        id={headingId}
        className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase"
      >
        <FormattedMessage {...messages.addTitle} />
      </h3>
      <Input
        value={search}
        autoFocus={hasDraft}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={intl.formatMessage(messages.searchPlaceholder)}
        aria-label={intl.formatMessage(messages.searchLabel)}
      />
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
              const isBound = boundIds.has(option.id);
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
                      <FormattedMessage {...(hasDraft ? messages.tagDraft : messages.add)} />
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
