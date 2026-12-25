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
import {
  ArrowSquareOutIcon,
  CodeIcon,
  FigmaLogoIcon,
  FileIcon,
  LinkIcon,
  MapPinIcon,
  PaletteIcon,
  PencilSimpleIcon,
  PlusIcon,
  TagIcon,
  XIcon,
} from "@phosphor-icons/react";
import { createContext, Fragment, useContext, useId, useRef, useState } from "react";
import { announce, isComposing } from "@ui-sdk/core";
import { FormattedMessage, useIntl } from "react-intl";

import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Button } from "@/components/ui/button";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { CopyButton } from "@/components/ui/copy-button";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";
import {
  StatusPanelProperties,
  StatusPanelProperty,
  StatusPanelPropertyActions,
  StatusPanelPropertyField,
} from "@/components/ui/status-panel";
import { Spinner } from "@/components/ui/spinner";
import { FieldError } from "@/components/ui/field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isValidLabelId } from "@/lib/projects/content-editor/label-id";
import { sanitizeExternalUrl } from "@/lib/security/safe-external-url";

import { contentEditorKeyDetailsMessages as messages } from "./key-details.messages";
import {
  useRemovedValue,
  type RemovedValueState,
} from "@/packages/content-editor/changing-strings/use-removed-value";

export type ContentEditorKeyDetailsEditing = {
  isSaving: boolean;
  /** Whether the string is in the loaded queue; the panel can still show one that a search left out. */
  canEditSegment: (segmentId: string) => boolean;
  onSetTags: (input: {
    segmentIds: string[];
    addTags: string[];
    removeTags: string[];
  }) => Promise<void>;
  onSetDesignUrl: (input: { segmentId: string; designUrl: string | null }) => Promise<void>;
  /** Sets or clears (null) the note that tells translators where the string is used. */
  onSetContext?: (input: { segmentId: string; context: string | null }) => Promise<void>;
};

/** Set by a native project's workspace when this person may edit tags and design links. */
export const ContentEditorKeyDetailsEditingContext =
  createContext<ContentEditorKeyDetailsEditing | null>(null);

export function useContentEditorKeyDetailsEditing() {
  return useContext(ContentEditorKeyDetailsEditingContext);
}

/** Set on native projects: filters the queue to strings carrying a tag clicked in the panel. */
export const ContentEditorKeyTagFilterContext = createContext<((tag: string) => void) | null>(null);

const tagKey = (tag: string) => tag;

/** Splits typed tags on commas and spaces; the caller checks each against the tag rule. */
export function parseTagInput(value: string) {
  return [...new Set(value.split(/[\s,]+/).filter(Boolean))];
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** The editing callbacks when this person may edit this string's details, else null. */
export function useKeyDetailsEditingFor(segmentId: string | undefined) {
  const editing = useContentEditorKeyDetailsEditing();
  return editing && segmentId && editing.canEditSegment(segmentId) ? editing : null;
}

/** Whether the panel has anything to show for this string: values, or a way to add them. */
export function useContentEditorKeyDetailsVisible({
  segmentId,
  tags,
  designUrl,
}: {
  segmentId?: string;
  tags: string[];
  designUrl?: string;
}) {
  const editing = useKeyDetailsEditingFor(segmentId);
  return tags.length > 0 || Boolean(sanitizeExternalUrl(designUrl)) || editing !== null;
}

export type ContentEditorKeyPlaces = {
  location?: string | null;
  component?: string | null;
  filePath?: string | null;
};

const NO_PLACES: ContentEditorKeyPlaces = {};

export function hasKeyPlaces({ location, component, filePath }: ContentEditorKeyPlaces) {
  return Boolean(location || component || filePath);
}

/** Files are told apart by how their names end, so a long name is cut before this many letters. */
const FILE_NAME_END = 14;

/** Only the file's name. The whole path shows on hover and is what gets copied. */
function FileName({ path }: { path: string }) {
  const intl = useIntl();
  const name = path.split("/").findLast(Boolean) ?? path;
  return (
    <Row spacing="0.5u" alignY="center">
      <Tooltip>
        <TooltipTrigger render={<Box tagName="span" dir="ltr" display="flex" minWidth="0" />}>
          <Text tagName="span" size="inherit" lineClamp={1}>
            {name.slice(0, -FILE_NAME_END)}
          </Text>
          <Text flexSize="fixed" tagName="span" size="inherit">
            {name.slice(-FILE_NAME_END)}
          </Text>
        </TooltipTrigger>
        <TooltipContent>{path}</TooltipContent>
      </Tooltip>
      <StatusPanelPropertyActions>
        <CopyButton
          value={path}
          label={intl.formatMessage(messages.copyFilePath)}
          variant="quiet"
          size="icon-xs"
        />
      </StatusPanelPropertyActions>
    </Row>
  );
}

function designIcon(designUrl: string | undefined) {
  if (!designUrl) {
    return PaletteIcon;
  }
  return describeDesignUrl(designUrl).isFigma ? FigmaLogoIcon : LinkIcon;
}

/** A string's places, tags and design link as property rows, editable in place for people who may. */
export function ContentEditorKeyDetails({
  segmentId,
  tags,
  designUrl,
  places = NO_PLACES,
}: {
  segmentId?: string;
  tags: string[];
  designUrl?: string;
  /** Where in the product and its code the string is used. */
  places?: ContentEditorKeyPlaces;
}) {
  const editing = useKeyDetailsEditingFor(segmentId);
  const href = sanitizeExternalUrl(designUrl);
  // Kept here, because the link starts over whenever its address changes.
  const removedDesign = useRemovedValue({ scope: segmentId ?? "", hasValue: Boolean(designUrl) });
  const { location, component, filePath } = places;
  if (tags.length === 0 && !href && !editing && !hasKeyPlaces(places)) {
    return null;
  }
  return (
    <StatusPanelProperties labelWidth="fit">
      {location ? (
        <StatusPanelProperty
          icon={MapPinIcon}
          label={<FormattedMessage {...messages.locationLabel} />}
          labelHidden
        >
          {location}
        </StatusPanelProperty>
      ) : null}
      {href || editing ? (
        <StatusPanelProperty
          icon={designIcon(designUrl)}
          label={<FormattedMessage {...messages.designLabel} />}
          labelHidden
        >
          <DesignLink
            key={`${segmentId ?? ""}:${designUrl ?? ""}`}
            segmentId={segmentId}
            designUrl={designUrl}
            editing={editing}
            removed={removedDesign}
          />
        </StatusPanelProperty>
      ) : null}
      {tags.length > 0 || editing ? (
        <StatusPanelProperty
          icon={TagIcon}
          label={<FormattedMessage {...messages.tagsLabel} />}
          labelHidden
        >
          <KeyTags segmentId={segmentId} tags={tags} editing={editing} />
        </StatusPanelProperty>
      ) : null}
      {component ? (
        <StatusPanelProperty
          icon={CodeIcon}
          label={<FormattedMessage {...messages.componentLabel} />}
          labelHidden
        >
          {component}
        </StatusPanelProperty>
      ) : null}
      {filePath ? (
        <StatusPanelProperty
          icon={FileIcon}
          label={<FormattedMessage {...messages.fileLabel} />}
          labelHidden
        >
          <FileName path={filePath} />
        </StatusPanelProperty>
      ) : null}
    </StatusPanelProperties>
  );
}

// 20px high, the line height of the property rows, and lined up with the other values.
const chipClassName =
  "inline-flex h-5 max-w-full items-center gap-1 rounded-md border border-border bg-muted-faint px-1.5 text-xs font-medium text-foreground";

function KeyTags({
  segmentId,
  tags,
  editing,
}: {
  segmentId?: string;
  tags: string[];
  editing: ContentEditorKeyDetailsEditing | null;
}) {
  const intl = useIntl();
  const inputId = useId();
  const filterByTag = useContext(ContentEditorKeyTagFilterContext);
  const [isAdding, setIsAdding] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Blur also fires while a save runs or as the field closes; only a real click-away commits.
  const ignoreBlurRef = useRef(false);

  const removed = useRemovedRow(tags, tagKey, segmentId);

  async function remove(tag: string) {
    if (await change([], [tag])) {
      removed.remove(tag, intl.formatMessage(doneMarkMessages.removed), { canUndo: true });
    }
  }

  async function undoRemove(tag: string) {
    if (await change([tag], [])) {
      removed.clear();
      announce(intl.formatMessage(doneMarkMessages.restored));
    }
  }

  async function change(addTags: string[], removeTags: string[]) {
    if (!editing || !segmentId) {
      return false;
    }
    setError(null);
    setIsPending(true);
    ignoreBlurRef.current = true;
    try {
      await editing.onSetTags({ segmentIds: [segmentId], addTags, removeTags });
      return true;
    } catch (saveError) {
      setError(errorMessage(saveError, intl.formatMessage(messages.tagsFailed)));
      return false;
    } finally {
      setIsPending(false);
      ignoreBlurRef.current = false;
    }
  }

  async function add({ close }: { close: boolean }) {
    const typed = parseTagInput(draft);
    if (typed.length === 0) {
      if (close) {
        setIsAdding(false);
      }
      return;
    }
    if (!typed.every(isValidLabelId)) {
      setError(intl.formatMessage(messages.invalidTag));
      return;
    }
    const fresh = typed.filter((tag) => !tags.includes(tag));
    const saved = fresh.length === 0 || (await change(fresh, []));
    if (saved) {
      // The removed tag may be the one that was just added again.
      removed.clear();
      setDraft("");
      if (close) {
        ignoreBlurRef.current = true;
        setIsAdding(false);
      }
    }
  }

  function startAdding() {
    ignoreBlurRef.current = false;
    setIsAdding(true);
  }

  function cancel() {
    ignoreBlurRef.current = true;
    setDraft("");
    setError(null);
    setIsAdding(false);
  }

  const isSaving = editing?.isSaving ?? false;

  return (
    <Box>
      <Row spacing="0.5u" alignY="center" wrap="wrap" constrainChildren={false}>
        {removed.rows.map((tag) => {
          const mark = removed.markAt(tag);
          const chip = (
            <span className={chipClassName}>
              {filterByTag && !mark ? (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        className="min-w-0 truncate rounded-sm hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                        aria-label={intl.formatMessage(messages.filterByTag, { tag })}
                        onClick={() => filterByTag(tag)}
                      />
                    }
                  >
                    {tag}
                  </TooltipTrigger>
                  <TooltipContent>
                    {intl.formatMessage(messages.filterByTag, { tag })}
                  </TooltipContent>
                </Tooltip>
              ) : (
                <Text tagName="span" minWidth="0" lineClamp={1} size="inherit" dir="auto" lang="">
                  {tag}
                </Text>
              )}
              {editing && !mark ? (
                <Button
                  variant="quiet"
                  size="icon-2xs"

                  aria-label={intl.formatMessage(messages.removeTag, { tag })}
                  disabled={isSaving}
                  onClick={() => void remove(tag)}
                >
                  <XIcon />
                </Button>
              ) : null}
            </span>
          );
          return mark ? (
            <Row key={tag} spacing="0.5u" alignY="center" width="auto" minWidth="0">
              {chip}
              {mark}
              <Button
                type="button"
                variant="outline"
                size="xs"
                pending={isPending}
                disabled={isSaving}
                onClick={() => void undoRemove(tag)}
              >
                <FormattedMessage {...doneMarkMessages.undo} />
              </Button>
            </Row>
          ) : (
            <Fragment key={tag}>{chip}</Fragment>
          );
        })}
        {editing && isAdding ? (
          <form
            className="inline-flex"
            onSubmit={(event) => {
              event.preventDefault();
              void add({ close: false });
            }}
          >
            <label htmlFor={inputId} className="sr-only">
              <FormattedMessage {...messages.addTagLabel} />
            </label>
            <StatusPanelPropertyField>
              <Input
                id={inputId}
                value={draft}
                autoFocus
                placeholder={intl.formatMessage(messages.addTagPlaceholder)}
                aria-invalid={error ? true : undefined}
                size="compact"
                width="4xs"
                readOnly={isPending}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setError(null);
                }}
                onBlur={() => {
                  if (!ignoreBlurRef.current) {
                    void add({ close: true });
                  }
                }}
                onKeyDown={(event) => {
                  // Keep the editor's own shortcuts from acting on this field's keys.
                  event.stopPropagation();
                  if (isComposing(event)) return;
                  if (event.key === "Escape") {
                    event.preventDefault();
                    cancel();
                  }
                }}
              />
            </StatusPanelPropertyField>
          </form>
        ) : editing ? (
          <Tooltip disabled={!(tags.length > 0)}>
            <TooltipTrigger
              render={
                <Button
                  variant="quiet"
                  size={tags.length > 0 ? "icon-2xs" : "xs"}
                  flushStart={tags.length === 0}
                  weight="regular"
                  aria-label={intl.formatMessage(messages.addTag)}
                  disabled={isSaving}
                  onClick={startAdding}
                />
              }
            >
              {tags.length > 0 ? <PlusIcon /> : <FormattedMessage {...messages.addTag} />}
            </TooltipTrigger>
            <TooltipContent>
              {tags.length > 0 ? intl.formatMessage(messages.addTag) : undefined}
            </TooltipContent>
          </Tooltip>
        ) : null}
        {isPending ? <Spinner size="xs" tone="subtle" /> : null}
      </Row>
      {error ? <FieldError size="xsmall">{error}</FieldError> : null}
    </Box>
  );
}

function DesignLink({
  segmentId,
  designUrl,
  editing,
  removed,
}: {
  segmentId?: string;
  designUrl?: string;
  editing: ContentEditorKeyDetailsEditing | null;
  removed: RemovedValueState;
}) {
  const intl = useIntl();
  const inputId = useId();
  const hintId = useId();
  const [isEditing, setIsEditing] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [draft, setDraft] = useState(designUrl ?? "");
  const [error, setError] = useState<string | null>(null);
  // Blur also fires while a save runs or as the field closes; only a real click-away commits.
  const ignoreBlurRef = useRef(false);

  async function save(next: string | null) {
    if (!editing || !segmentId) {
      return;
    }
    if (next !== null && !isHttpUrl(next)) {
      setError(intl.formatMessage(messages.invalidDesignUrl));
      return;
    }
    setError(null);
    setIsPending(true);
    ignoreBlurRef.current = true;
    try {
      await editing.onSetDesignUrl({ segmentId, designUrl: next });
      setIsEditing(false);
      if (next === null && designUrl) {
        removed.show(() => editing.onSetDesignUrl({ segmentId, designUrl }));
      }
    } catch (saveError) {
      setError(errorMessage(saveError, intl.formatMessage(messages.designUrlFailed)));
      ignoreBlurRef.current = false;
    } finally {
      setIsPending(false);
    }
  }

  function startEditing() {
    setDraft(designUrl ?? "");
    setError(null);
    ignoreBlurRef.current = false;
    setIsEditing(true);
  }

  function cancel() {
    ignoreBlurRef.current = true;
    setDraft(designUrl ?? "");
    setError(null);
    setIsEditing(false);
  }

  function submit() {
    const trimmed = draft.trim();
    if (trimmed === (designUrl ?? "")) {
      cancel();
      return;
    }
    void save(trimmed === "" ? null : trimmed);
  }

  const isSaving = editing?.isSaving ?? false;

  if (editing && isEditing) {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          <FormattedMessage {...messages.designUrlLabel} />
        </label>
        <StatusPanelPropertyField>
          <InputGroup size="compact">
            <InputGroupInput
              id={inputId}
              // Not type="url": the browser's own check would block the message below.
              type="text"
              inputMode="url"
              value={draft}
              autoFocus
              onFocus={({ currentTarget }) => {
                // Selected backwards, so that a long address shows how it starts.
                currentTarget.setSelectionRange(0, currentTarget.value.length, "backward");
                currentTarget.scrollLeft = 0;
              }}
              placeholder="https://www.figma.com/…"
              aria-invalid={error ? true : undefined}
              aria-describedby={hintId}
              readOnly={isPending}
              onChange={(event) => {
                setDraft(event.target.value);
                setError(null);
              }}
              onBlur={() => {
                if (!ignoreBlurRef.current && !error) {
                  submit();
                }
              }}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (isComposing(event)) return;
                if (event.key === "Escape") {
                  event.preventDefault();
                  cancel();
                }
              }}
            />
            {isPending ? (
              <InputGroupAddon align="inline-end">
                <Spinner size="xs" tone="subtle" />
              </InputGroupAddon>
            ) : null}
          </InputGroup>
        </StatusPanelPropertyField>
        {error ? (
          <FieldError size="xsmall">{error}</FieldError>
        ) : (
          <Box tagName="p" id={hintId} textSize="xxsmall" textTone="subtlest" paddingTop="1u">
            <FormattedMessage {...messages.designUrlHint} />
          </Box>
        )}
      </form>
    );
  }

  if (!designUrl) {
    if (!editing) {
      return null;
    }
    return (
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        {removed.notice}
        <Button
          variant="quiet"
          size="xs"
          flushStart={!removed.notice}
          weight="regular"
          disabled={isSaving}
          onClick={startEditing}
        >
          <FormattedMessage {...messages.addDesignUrl} />
        </Button>
      </Row>
    );
  }

  const href = sanitizeExternalUrl(designUrl);
  const target = describeDesignUrl(href ?? designUrl);
  const name = (
    <Text tagName="span" minWidth="0" lineClamp={1} size="inherit" dir="auto" lang="">
      {target.name}
    </Text>
  );

  return (
    <Box>
      <Row spacing="0.5u" alignY="center" minWidth="0">
        {href ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={intl.formatMessage(messages.openDesign, { name: target.name })}
                  className="inline-flex min-w-0 items-center gap-1.5 rounded-sm text-foreground hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                />
              }
            >
              {name}
              <ArrowSquareOutIcon
                aria-hidden
                className="size-3 shrink-0 text-subtle-foreground rtl:-scale-x-100"
              />
            </TooltipTrigger>
            <TooltipContent>{href}</TooltipContent>
          </Tooltip>
        ) : (
          <Box
            tagName="span"
            display="inline-flex"
            minWidth="0"
            alignY="center"
            spacing="1u"
            textTone="content"
          >
            {name}
          </Box>
        )}
        {editing ? (
          <StatusPanelPropertyActions end>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={intl.formatMessage(messages.editDesignUrl)}
                    disabled={isSaving}
                    onClick={startEditing}
                  />
                }
              >
                <PencilSimpleIcon className="size-3" />
              </TooltipTrigger>
              <TooltipContent>{intl.formatMessage(messages.editDesignUrl)}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={intl.formatMessage(messages.removeDesignUrl)}
                    pending={isPending}
                    disabled={isSaving}
                    onClick={() => void save(null)}
                  />
                }
              >
                <XIcon className="size-3" />
              </TooltipTrigger>
              <TooltipContent>{intl.formatMessage(messages.removeDesignUrl)}</TooltipContent>
            </Tooltip>
          </StatusPanelPropertyActions>
        ) : null}
      </Row>
      {error ? <FieldError size="xsmall">{error}</FieldError> : null}
    </Box>
  );
}

const FIGMA_FILE_SEGMENTS = new Set(["file", "design", "proto", "board", "slides"]);

/** A readable name for a design link: the Figma file name when there is one, else the host. */
export function describeDesignUrl(value: string): { name: string; isFigma: boolean } {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { name: value, isFigma: false };
  }
  const host = url.hostname.replace(/^www\./, "");
  const isFigma = host === "figma.com" || host.endsWith(".figma.com");
  if (isFigma) {
    const [kind, key, slug] = url.pathname.split("/").filter(Boolean);
    if (kind && FIGMA_FILE_SEGMENTS.has(kind) && key && slug) {
      try {
        const name = decodeURIComponent(slug).replace(/-/g, " ").trim();
        if (name) {
          return { name, isFigma };
        }
      } catch {
        // A malformed escape falls back to the host below.
      }
    }
  }
  return { name: host || value, isFigma };
}

/** The design link rule: an http or https address with a host, as internal/keymeta checks. */
function isHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && url.host !== "";
  } catch {
    return false;
  }
}
