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
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import { useEffect, useState, type ReactNode } from "react";
import { CheckIcon, CheckSquareIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ProjectFilesIcon, ProjectsIcon } from "@/components/ui/app-icons";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { PickList, PickRow } from "@/components/ui/pick-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { FormDialog } from "@/components/ui/form-dialog";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { SearchField } from "@/components/ui/search-field";

import { matchStringsDialogMessages as messages } from "./match-strings-dialog.messages";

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

export function MatchStringsDialog({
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
  const [showErrors, setShowErrors] = useState(false);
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
  const missing = showErrors && !isMatchScopeComplete(scope);
  const atLimit = picked.length >= PROJECT_SCREENSHOT_MATCH_MAX_KEYS;
  const scopeOptions = [
    {
      value: "project",
      label: intl.formatMessage(messages.scopeProject),
      icon: <ProjectsIcon aria-hidden className="size-4" />,
    },
    {
      value: "file",
      label: intl.formatMessage(messages.scopeFile),
      icon: <ProjectFilesIcon aria-hidden className="size-4" />,
    },
    {
      value: "keys",
      label: intl.formatMessage(messages.scopeKeys),
      icon: <CheckSquareIcon aria-hidden className="size-4" />,
    },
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
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        mode === "upload" ? (
          <FormattedMessage {...messages.matchUploadDialogTitle} />
        ) : (
          <FormattedMessage {...messages.matchDialogTitle} values={{ count: screenshotCount }} />
        )
      }
      description={<FormattedMessage {...messages.matchDialogDescription} />}
      showDescription
      progress={progress}
      failure={notice}
      note={
        kind === "keys" ? (
          <FormattedMessage {...messages.scopeKeysPicked} values={{ count: picked.length }} />
        ) : null
      }
      submitIcon={
        mode === "upload" ? (
          <CheckIcon data-icon="inline-start" />
        ) : (
          <MagnifyingGlassIcon data-icon="inline-start" />
        )
      }
      submitLabel={
        <FormattedMessage
          {...(mode === "upload" ? messages.matchUploadConfirm : messages.matchConfirm)}
        />
      }
      pending={isSubmitting}
      onSubmit={() => {
        if (isMatchScopeComplete(scope)) onConfirm(scope);
        else setShowErrors(true);
      }}
    >
      <Box>
        <OptionRow
          label={<FormattedMessage {...messages.scopeLabel} />}
          error={
            missing && kind === "keys" ? intl.formatMessage(messages.scopeKeysRequired) : undefined
          }
        >
          <OptionSelect
            label={intl.formatMessage(messages.scopeLabel)}
            value={kind}
            options={scopeOptions}
            disabled={isSubmitting}
            onValueChange={(value) => {
              setKind(value);
              setShowErrors(false);
            }}
          />
        </OptionRow>
        {kind === "file" ? (
          <OptionRow
            label={<FormattedMessage {...messages.scopeFileLabel} />}
            error={missing ? intl.formatMessage(messages.scopeFileRequired) : undefined}
          >
            <PropertyMenu
              name={intl.formatMessage(messages.scopeFileLabel)}
              value={
                sourcePath ? (
                  <MiddleCutText>{sourcePath}</MiddleCutText>
                ) : (
                  <FormattedMessage {...messages.scopeFilePlaceholder} />
                )
              }
              icon={sourcePath ? <FileKindIcon path={sourcePath} size="small" /> : undefined}
              empty={!sourcePath}
              searchPlaceholder={intl.formatMessage(messages.scopeFileSearch)}
              disabled={isSubmitting}
              width="2xl"
              showCaret
              groups={[
                {
                  id: "files",
                  options: files.map((file) => ({
                    value: file,
                    label: file,
                    cutLabel: "middle",
                    icon: <FileKindIcon path={file} size="small" />,
                    checked: file === sourcePath,
                    onSelect: () => setSourcePath(file),
                  })),
                },
              ]}
            />
          </OptionRow>
        ) : null}
      </Box>

      {kind === "keys" ? (
        <Rows spacing="1u">
          <SearchField
            value={search}
            onValueChange={setSearch}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
            placeholder={intl.formatMessage(messages.scopeKeysSearch)}
            label={intl.formatMessage(messages.scopeKeysSearch)}
          />
          {atLimit ? (
            <Text size="xsmall" tone="subtle" role="status">
              <FormattedMessage
                {...messages.scopeKeysLimit}
                values={{ max: PROJECT_SCREENSHOT_MATCH_MAX_KEYS }}
              />
            </Text>
          ) : null}
          <PickList label={intl.formatMessage(messages.scopeKeys)}>
            {[...picked, ...results.filter((key) => !pickedIds.has(key.id))].map((key) => (
              <PickRow
                key={key.id}
                checked={pickedIds.has(key.id)}
                disabled={isSubmitting || (atLimit && !pickedIds.has(key.id))}
                onCheckedChange={() => togglePicked(key)}
                title={<MessageText text={key.sourceText} />}
                detail={<MiddleCutText>{key.key}</MiddleCutText>}
              />
            ))}
          </PickList>
          {isSearching ? (
            <Box display="flex" alignX="center" paddingY="1u">
              <Spinner />
            </Box>
          ) : results.length === 0 && picked.length === 0 ? (
            <Text size="small" tone="subtle" role="status">
              <FormattedMessage {...messages.scopeKeysNoResults} />
            </Text>
          ) : null}
        </Rows>
      ) : null}
    </FormDialog>
  );
}
