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
import { useEffect, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Text, TypographyP } from "@/components/ui/typography";
import { SearchField } from "@/components/ui/search-field";

import { projectScreenshotsPageContentMessages as messages } from "./project-screenshots-page-content.messages";

/** The API takes at most this many strings in one match. */
export const PROJECT_SCREENSHOT_MATCH_MAX_KEYS = 500;

export type ProjectScreenshotKeyOption = {
  id: string;
  key: string;
  sourceText: string;
};

/** Which strings a match run looks for. Mirrors the match endpoint's scope. */
export type ProjectScreenshotMatchScope =
  | { kind: "project" }
  | { kind: "file"; sourcePath: string }
  | { kind: "keys"; keys: ProjectScreenshotKeyOption[] };

export function matchScopeBody(scope: ProjectScreenshotMatchScope) {
  switch (scope.kind) {
    case "project":
      return {};
    case "file":
      return { sourcePath: scope.sourcePath };
    case "keys":
      return { externalStringIds: scope.keys.map((key) => key.id) };
  }
}

export function isMatchScopeComplete(scope: ProjectScreenshotMatchScope) {
  switch (scope.kind) {
    case "project":
      return true;
    case "file":
      return scope.sourcePath.length > 0;
    case "keys":
      return scope.keys.length > 0 && scope.keys.length <= PROJECT_SCREENSHOT_MATCH_MAX_KEYS;
  }
}

const SEARCH_DEBOUNCE_MS = 250;

export function ProjectScreenshotsMatchDialog({
  open,
  mode,
  screenshotCount,
  files,
  initialScope,
  isSubmitting = false,
  progress,
  notice,
  onSearchKeys,
  onConfirm,
  onOpenChange,
}: {
  open: boolean;
  /** `upload` picks the scope used after the next upload; `match` starts a run now. */
  mode: "match" | "upload";
  screenshotCount: number;
  files: string[];
  initialScope: ProjectScreenshotMatchScope;
  isSubmitting?: boolean;
  /** Shown above the buttons while match runs start. */
  progress?: ReactNode;
  /** The `notice` of `useFailureNotice`, shown above the buttons. */
  notice?: ReactNode;
  onSearchKeys: (search: string, signal: AbortSignal) => Promise<ProjectScreenshotKeyOption[]>;
  onConfirm: (scope: ProjectScreenshotMatchScope) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const intl = useIntl();
  const [kind, setKind] = useState(initialScope.kind);
  const [sourcePath, setSourcePath] = useState(
    initialScope.kind === "file" ? initialScope.sourcePath : "",
  );
  const [picked, setPicked] = useState<ProjectScreenshotKeyOption[]>(
    initialScope.kind === "keys" ? initialScope.keys : [],
  );
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<ProjectScreenshotKeyOption[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    if (!open || kind !== "keys") {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setIsSearching(true);
      onSearchKeys(search.trim(), controller.signal)
        .then((keys) => {
          if (!controller.signal.aborted) {
            setResults(keys);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setResults([]);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsSearching(false);
          }
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, kind, search, onSearchKeys]);

  const scope: ProjectScreenshotMatchScope =
    kind === "file"
      ? { kind, sourcePath }
      : kind === "keys"
        ? { kind, keys: picked }
        : { kind: "project" };
  const pickedIds = new Set(picked.map((key) => key.id));
  const scopeOptions = [
    { value: "project", label: intl.formatMessage(messages.scopeProject) },
    { value: "file", label: intl.formatMessage(messages.scopeFile) },
    { value: "keys", label: intl.formatMessage(messages.scopeKeys) },
  ] as const;

  const togglePicked = (key: ProjectScreenshotKeyOption) => {
    setPicked((current) =>
      current.some((item) => item.id === key.id)
        ? current.filter((item) => item.id !== key.id)
        : current.length >= PROJECT_SCREENSHOT_MATCH_MAX_KEYS
          ? current
          : [...current, key],
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" scroll="content" spacing="2u">
        <DialogHeader>
          <DialogTitle>
            {mode === "upload" ? (
              <FormattedMessage {...messages.matchUploadDialogTitle} />
            ) : (
              <FormattedMessage
                {...messages.matchDialogTitle}
                values={{ count: screenshotCount }}
              />
            )}
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.matchDialogDescription} />
          </DialogDescription>
        </DialogHeader>

        <Rows spacing="2u">
          <RadioGroup
            aria-label={intl.formatMessage(messages.scopeLabel)}
            variant="card"
            value={kind}
            onValueChange={setKind}
          >
            {scopeOptions.map((option) => (
              <RadioGroupItem key={option.value} value={option.value}>
                {option.label}
              </RadioGroupItem>
            ))}
          </RadioGroup>

          {kind === "file" ? (
            <Select
              value={sourcePath || null}
              items={files.map((file) => ({ value: file, label: file }))}
              onValueChange={(value) => setSourcePath(typeof value === "string" ? value : "")}
            >
              <SelectTrigger aria-label={intl.formatMessage(messages.scopeFile)}>
                <SelectValue placeholder={intl.formatMessage(messages.scopeFilePlaceholder)} />
              </SelectTrigger>
              <SelectContent>
                {files.map((file) => (
                  <SelectItem key={file} value={file} label={file}>
                    {file}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          {kind === "keys" ? (
            <Rows spacing="1u">
              <SearchField
                value={search}
                onValueChange={setSearch}
                placeholder={intl.formatMessage(messages.scopeKeysSearch)}
                label={intl.formatMessage(messages.scopeKeysSearch)}
              />
              <Row
                spacing="0"
                alignX="spaceBetween"
                alignY="center"
                textSize="xsmall"
                textTone="subtle"
              >
                <FormattedMessage {...messages.scopeKeysPicked} values={{ count: picked.length }} />
                {picked.length >= PROJECT_SCREENSHOT_MATCH_MAX_KEYS ? (
                  <FormattedMessage
                    {...messages.scopeKeysLimit}
                    values={{ max: PROJECT_SCREENSHOT_MATCH_MAX_KEYS }}
                  />
                ) : null}
              </Row>
              <ScrollArea maxHeight="medium" overscroll="contain" frame="outline">
                <Rows tagName="ul" role="list" spacing="0" dividers>
                  {[...picked, ...results.filter((key) => !pickedIds.has(key.id))].map((key) => (
                    <Box
                      tagName="li"
                      key={key.id}
                      background={pickedIds.has(key.id) ? "primary" : undefined}
                    >
                      <label className="flex cursor-pointer items-start gap-2 px-3 py-2 text-sm">
                        <Checkbox
                          checked={pickedIds.has(key.id)}
                          onCheckedChange={() => togglePicked(key)}
                          aria-label={key.key}
                        />
                        <Rows tagName="span" spacing="0" minWidth="0">
                          <Text tagName="span" lineClamp={1} size="inherit">
                            <MessageText text={key.sourceText} />
                          </Text>
                          <Text
                            tagName="span"
                            lineClamp={1}
                            font="mono"
                            size="xsmall"
                            tone="subtle"
                          >
                            {key.key}
                          </Text>
                        </Rows>
                      </label>
                    </Box>
                  ))}
                  {isSearching ? (
                    <Box tagName="li" display="flex" alignX="center" paddingY="1.5u">
                      <Spinner />
                    </Box>
                  ) : results.length === 0 && picked.length === 0 ? (
                    <Box tagName="li" paddingX="1.5u" paddingY="1.5u">
                      <TypographyP size="small" tone="subtle">
                        <FormattedMessage {...messages.scopeKeysNoResults} />
                      </TypographyP>
                    </Box>
                  ) : null}
                </Rows>
              </ScrollArea>
            </Rows>
          ) : null}
        </Rows>

        {progress}
        {notice}

        <DialogFooter>
          <Button variant="outline" disabled={isSubmitting} onClick={() => onOpenChange(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            disabled={!isMatchScopeComplete(scope) || isSubmitting}
            onClick={() => onConfirm(scope)}
          >
            {mode === "upload" ? (
              <FormattedMessage {...messages.matchUploadConfirm} />
            ) : (
              <FormattedMessage {...messages.matchConfirm} />
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
