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
import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { List } from "@/components/ui/list";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/primitives/cn";
import {
  MAX_SOURCE_PATH_PATTERNS,
  sourcePathPatternError,
} from "@/lib/visual-workflows/dispatch/source-path-filter";
import type {
  VisualNodeConfig,
  VisualWorkflowRfEdge,
  VisualWorkflowRfNode,
  VisualWorkScope,
  VisualWorkScopeFiles,
  VisualWorkScopeLanguages,
  VisualWorkScopeStrings,
} from "@/lib/visual-workflows/schema/types";

import { LanguageGroupsDialog, parseLocaleCodes } from "./language-groups-dialog";
import {
  describeFiles,
  describeLanguages,
  describeStrings,
  earlierWorkSteps,
  isWorkStepConfig,
  scopeFromStepFields,
  workStepProjectId,
  workStepScope,
  workStepVerb,
  type WorkWhatLookups,
} from "./work-what";
import { workWhatMessages as messages } from "./work-what.messages";
import {
  useLanguageGroups,
  useProjectLanguages,
  useWorkFileOptions,
  useWorkStepCount,
  useWorkWhatSources,
  WORK_FILE_LIMIT,
  type LanguageGroup,
  type WorkStepCount,
  type WorkWhatSources,
} from "./work-what-sources";

/** The limits the workflow's own check puts on a What line (`definition-schema.ts`). */
const MAX_LOCALES = 200;
const MAX_PICKED_FILES = 500;
const MAX_TAGS = 10;
const MAX_KEYS = 500;
/** Files the picker lists at once; searching narrows to the rest. */
const LISTED_FILES = 200;

type Part = "files" | "languages" | "strings";

/**
 * A step's name as pickers list it. Assign task steps are told apart by what the task is, such as
 * "Assign task (Post-edit)".
 */
export function workStepName(
  intl: IntlShape,
  node: Pick<VisualWorkflowRfNode, "id" | "data">,
  stepTitle: (nodeId: string) => string,
): string {
  const title = stepTitle(node.id);
  const config = node.data.config;
  return config.kind === "action.create_task"
    ? intl.formatMessage(messages.afterStepNamed, { title, detail: workStepVerb(intl, config) })
    : title;
}

function localeName(intl: IntlShape, code: string): string {
  try {
    return intl.formatDisplayName(code, { type: "language" }) ?? code;
  } catch {
    return code;
  }
}

type Choice<T extends string> = {
  value: T;
  label: MessageDescriptor;
  hint?: MessageDescriptor;
  disabled?: boolean;
};

/** A short list where one choice is always made. */
function ChoiceList<T extends string>({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: T;
  choices: readonly Choice<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <RadioGroup aria-label={label} variant="menu" value={value} onValueChange={onChange}>
      {choices.map((choice) => (
        <RadioGroupItem
          key={choice.value}
          value={choice.value}
          disabled={choice.disabled}
          description={
            choice.hint && choice.value === value ? <FormattedMessage {...choice.hint} /> : null
          }
        >
          <FormattedMessage {...choice.label} />
        </RadioGroupItem>
      ))}
    </RadioGroup>
  );
}

/** One part of the sentence: a button that names the choice and opens its list. */
function PartPopover({
  title,
  label,
  accessibleName,
  open,
  onOpenChange,
  children,
}: {
  title: MessageDescriptor;
  label: string;
  accessibleName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={accessibleName}
            className="rounded-md bg-primary-muted px-1.5 py-0.5 text-start font-medium text-primary underline decoration-primary/40 decoration-dotted underline-offset-4 outline-none hover:bg-primary-muted-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-expanded:bg-primary-muted-hover"
          />
        }
      >
        {label}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        width="lg"
        padding="1.5u"
        spacing="1.5u"
        className="max-h-[70vh] overflow-y-auto"
      >
        <PopoverTitle className="text-xs font-medium text-muted-foreground">
          <FormattedMessage {...title} />
        </PopoverTitle>
        {children}
      </PopoverContent>
    </Popover>
  );
}

function ValueField({
  id,
  value,
  hint,
  placeholder,
  onChange,
}: {
  id: string;
  value: string;
  hint: MessageDescriptor;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  return (
    <Box display="grid" spacing="0.75u" border="top" paddingTop="1.5u">
      <Label htmlFor={id}>
        <FormattedMessage {...messages.valueLabel} />
      </Label>
      <Input
        id={id}
        value={value}
        font="mono"
        spellCheck={false}
        maxLength={2000}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...hint} />
      </Text>
    </Box>
  );
}

function PatternList({
  files,
  onChange,
}: {
  files: Extract<VisualWorkScopeFiles, { mode: "patterns" }>;
  onChange: (files: VisualWorkScopeFiles) => void;
}) {
  const intl = useIntl();
  const syntax = files.syntax ?? "glob";
  // One empty box is always there to type into.
  const patterns = files.patterns.length > 0 ? files.patterns : [""];
  const setPatterns = (next: string[]) => onChange({ ...files, patterns: next });

  return (
    <Box display="grid" spacing="1u" border="top" paddingTop="1.5u">
      <List spacing="1u">
        {patterns.map((pattern, index) => {
          const error = pattern.trim() ? sourcePathPatternError(pattern, syntax) : null;
          const errorId = `vw-what-pattern-${index}-error`;
          return (
            <Box key={index} tagName="li" display="grid" spacing="0.5u">
              <Row spacing="1u" alignY="center" width="auto">
                <Input
                  value={pattern}
                  font="mono"
                  spellCheck={false}
                  aria-label={intl.formatMessage(messages.patternLabel, { number: index + 1 })}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? errorId : undefined}
                  placeholder="locales/en/**"
                  onChange={(event) =>
                    setPatterns(
                      patterns.map((existing, at) =>
                        at === index ? event.target.value : existing,
                      ),
                    )
                  }
                />
                {patterns.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={intl.formatMessage(messages.removePattern, { number: index + 1 })}
                    onClick={() => setPatterns(patterns.filter((_, at) => at !== index))}
                  >
                    <XIcon aria-hidden />
                  </Button>
                ) : null}
              </Row>
              {error ? (
                <Text id={errorId} size="xsmall" tone="critical">
                  <FormattedMessage {...messages.patternInvalid} />
                </Text>
              ) : null}
            </Box>
          );
        })}
      </List>
      <Button
        type="button"
        variant="outline"
        size="xs"
        className="justify-self-start"
        disabled={patterns.length >= MAX_SOURCE_PATH_PATTERNS}
        onClick={() => setPatterns([...patterns, ""])}
      >
        <PlusIcon aria-hidden data-icon="inline-start" />
        <FormattedMessage {...messages.addPattern} />
      </Button>
      {syntax === "glob" ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.filesPatternsHint} />
        </Text>
      ) : null}
    </Box>
  );
}

function FileChecklist({
  organizationSlug,
  projectId,
  sources,
  picked,
  onChange,
}: {
  organizationSlug: string | undefined;
  projectId: string | undefined;
  sources: WorkWhatSources;
  picked: readonly string[];
  onChange: (sourceFileIds: string[]) => void;
}) {
  const intl = useIntl();
  const [search, setSearch] = useState("");
  const filesQuery = useWorkFileOptions(organizationSlug, projectId, sources);
  if (!organizationSlug || !projectId) {
    return (
      <Box tagName="p" border="top" paddingTop="1.5u" textSize="xsmall" textTone="subtle">
        <FormattedMessage {...messages.filesPickedNeedsProject} />
      </Box>
    );
  }
  const files = filesQuery.data?.files ?? [];
  const complete = filesQuery.data?.complete ?? false;
  const query = search.trim().toLowerCase();
  const matching = query ? files.filter((file) => file.path.toLowerCase().includes(query)) : files;
  const known = new Set(files.map((file) => file.sourceFileId));
  const unlisted = filesQuery.data ? picked.filter((id) => !known.has(id)) : [];
  // Only a list that holds every file can say a picked file is gone. A cut-off list may simply
  // not reach it, and removing it then would drop a real file from the step.
  const unknown = complete ? unlisted : [];
  const pickedBeyondList = complete ? [] : unlisted;

  return (
    <Box display="grid" spacing="1u" border="top" paddingTop="1.5u">
      <Input
        value={search}
        aria-label={intl.formatMessage(messages.filesPickedSearch)}
        placeholder={intl.formatMessage(messages.filesPickedSearch)}
        onChange={(event) => setSearch(event.target.value)}
      />
      {filesQuery.data && !complete ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage
            {...messages.filesPickedTruncated}
            values={{ limit: WORK_FILE_LIMIT }}
          />
        </Text>
      ) : null}
      {filesQuery.isPending ? (
        <Row
          tagName="p"
          spacing="0.75u"
          alignY="center"
          textSize="xsmall"
          textTone="subtle"
          width="auto"
        >
          <Spinner size="xs" />
          <FormattedMessage {...messages.filesPickedLoading} />
        </Row>
      ) : matching.length === 0 ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.filesPickedNone} />
        </Text>
      ) : (
        <ScrollArea maxHeight="small">
          <List spacing="0.5u">
            {matching.slice(0, LISTED_FILES).map((file) => {
              const id = `vw-what-file-${file.sourceFileId}`;
              const checked = picked.includes(file.sourceFileId);
              return (
                <Row tagName="li" key={file.sourceFileId} spacing="1u" alignY="center" width="auto">
                  <Checkbox
                    id={id}
                    checked={checked}
                    disabled={!checked && picked.length >= MAX_PICKED_FILES}
                    onCheckedChange={(value) =>
                      onChange(
                        value === true
                          ? [...picked, file.sourceFileId]
                          : picked.filter((entry) => entry !== file.sourceFileId),
                      )
                    }
                  />
                  <Label htmlFor={id} lineClamp={1} font="mono" size="xsmall" weight="regular">
                    {file.path}
                  </Label>
                </Row>
              );
            })}
          </List>
        </ScrollArea>
      )}
      <Text size="xsmall" tone="subtle" aria-live="polite">
        <FormattedMessage {...messages.filesPickedCount} values={{ count: picked.length }} />
      </Text>
      {pickedBeyondList.length > 0 ? (
        <Box display="grid" spacing="0.5u">
          <Text size="xsmall" tone="subtle">
            <FormattedMessage
              {...messages.filesPickedUnlisted}
              values={{ count: pickedBeyondList.length }}
            />
          </Text>
          <ScrollArea maxHeight="xsmall">
            <List spacing="0.5u">
              {pickedBeyondList.map((sourceFileId) => {
                const id = `vw-what-file-${sourceFileId}`;
                return (
                  <Row tagName="li" key={sourceFileId} spacing="1u" alignY="center" width="auto">
                    <Checkbox
                      id={id}
                      checked
                      onCheckedChange={(value) => {
                        if (value !== true) {
                          onChange(picked.filter((entry) => entry !== sourceFileId));
                        }
                      }}
                    />
                    <Label htmlFor={id} lineClamp={1} font="mono" size="xsmall" weight="regular">
                      {sourceFileId}
                    </Label>
                  </Row>
                );
              })}
            </List>
          </ScrollArea>
        </Box>
      ) : null}
      {unknown.length > 0 ? (
        <Row
          tagName="p"
          spacing="1u"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          textSize="xsmall"
          textTone="subtle"
          width="auto"
        >
          <FormattedMessage {...messages.filesPickedUnknown} values={{ count: unknown.length }} />
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onChange(picked.filter((id) => known.has(id)))}
          >
            <FormattedMessage {...messages.filesPickedUnknownRemove} />
          </Button>
        </Row>
      ) : null}
    </Box>
  );
}

function LocaleChecklist({
  organizationSlug,
  projectId,
  sources,
  locales,
  onChange,
}: {
  organizationSlug: string | undefined;
  projectId: string | undefined;
  sources: WorkWhatSources;
  locales: readonly string[];
  onChange: (locales: string[]) => void;
}) {
  const intl = useIntl();
  const [draft, setDraft] = useState("");
  const [rejected, setRejected] = useState<string | null>(null);
  const languagesQuery = useProjectLanguages(organizationSlug, projectId, sources);
  const projectLocales = languagesQuery.data ?? [];
  // Languages chosen by hand that the project does not list stay shown, so they can be removed.
  const listed = [...projectLocales, ...locales.filter((code) => !projectLocales.includes(code))];
  const add = () => {
    const parsed = parseLocaleCodes(draft);
    setRejected(parsed.rejected[0] ?? null);
    setDraft(parsed.rejected.join(", "));
    const next = [...locales, ...parsed.locales.filter((code) => !locales.includes(code))];
    if (next.length !== locales.length) onChange(next.slice(0, MAX_LOCALES));
  };

  return (
    <Box display="grid" spacing="1u" border="top" paddingTop="1.5u">
      {organizationSlug && projectId && languagesQuery.isPending ? (
        <Row
          tagName="p"
          spacing="0.75u"
          alignY="center"
          textSize="xsmall"
          textTone="subtle"
          width="auto"
        >
          <Spinner size="xs" />
          <FormattedMessage {...messages.languagesLoading} />
        </Row>
      ) : listed.length > 0 ? (
        <ScrollArea maxHeight="small">
          <List aria-label={intl.formatMessage(messages.languagesPick)} spacing="0.5u">
            {listed.map((code) => {
              const id = `vw-what-locale-${code}`;
              return (
                <Row tagName="li" key={code} spacing="1u" alignY="center" width="auto">
                  <Checkbox
                    id={id}
                    checked={locales.includes(code)}
                    onCheckedChange={(value) =>
                      onChange(
                        value === true
                          ? [...locales, code].slice(0, MAX_LOCALES)
                          : locales.filter((entry) => entry !== code),
                      )
                    }
                  />
                  <Box minWidth="0">
                    <Label htmlFor={id} weight="regular">
                      <Text tagName="span" lineClamp={1} size="inherit">
                        {localeName(intl, code)}
                      </Text>
                      <Text tagName="span" font="mono" size="xxsmall" tone="subtle">
                        {code}
                      </Text>
                    </Label>
                  </Box>
                </Row>
              );
            })}
          </List>
        </ScrollArea>
      ) : (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.languagesNeedsProject} />
        </Text>
      )}
      <Row spacing="1u" alignY="center" width="auto">
        <Input
          value={draft}
          font="mono"
          spellCheck={false}
          aria-label={intl.formatMessage(messages.languagesAddCode)}
          aria-invalid={rejected ? true : undefined}
          placeholder="fr, de-DE"
          onChange={(event) => {
            setRejected(null);
            setDraft(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
        />
        <Button type="button" variant="outline" size="sm" disabled={!draft.trim()} onClick={add}>
          <FormattedMessage {...messages.languagesAdd} />
        </Button>
      </Row>
      {rejected ? (
        <Text role="alert" size="xsmall" tone="critical">
          <FormattedMessage {...messages.languagesCodeInvalid} values={{ value: rejected }} />
        </Text>
      ) : (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.languagesAddCodeHint} />
        </Text>
      )}
    </Box>
  );
}

function PlainSelect({
  id,
  label,
  value,
  items,
  placeholder,
  onChange,
}: {
  id: string;
  label: MessageDescriptor;
  value: string;
  items: { value: string; label: string }[];
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  const selected = items.find((item) => item.value === value);
  return (
    <Box display="grid" spacing="0.75u">
      <Label htmlFor={id}>
        <FormattedMessage {...label} />
      </Label>
      <Select
        value={selected ? value : null}
        items={items}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
      >
        <SelectTrigger id={id} width="full">
          <SelectValue placeholder={placeholder}>{selected?.label}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value} label={item.label}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Box>
  );
}

function FilesChoices({
  files,
  earlierSteps,
  organizationSlug,
  projectId,
  sources,
  onChange,
  onClose,
}: {
  files: VisualWorkScopeFiles;
  earlierSteps: { value: string; label: string }[];
  organizationSlug: string | undefined;
  projectId: string | undefined;
  sources: WorkWhatSources;
  onChange: (files: VisualWorkScopeFiles) => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const choices: Choice<VisualWorkScopeFiles["mode"]>[] = [
    { value: "trigger", label: messages.filesTriggerOption, hint: messages.filesTriggerHint },
    {
      value: "step",
      label: messages.filesStepOption,
      hint: messages.filesStepHint,
      disabled: earlierSteps.length === 0 && files.mode !== "step",
    },
    { value: "patterns", label: messages.filesPatternsOption },
    { value: "picked", label: messages.filesPickedOption, hint: messages.filesPickedHint },
    { value: "project", label: messages.filesProjectOption, hint: messages.filesProjectHint },
    { value: "value", label: messages.valueOption },
  ];
  const choose = (mode: VisualWorkScopeFiles["mode"]) => {
    if (mode === files.mode) return;
    switch (mode) {
      case "trigger":
      case "project":
        onChange({ mode });
        onClose();
        return;
      case "step":
        onChange({ mode, nodeId: earlierSteps[0]?.value ?? "" });
        return;
      case "patterns":
        onChange({ mode, patterns: [] });
        return;
      case "picked":
        onChange({ mode, sourceFileIds: [] });
        return;
      case "value":
        onChange({ mode, template: "" });
        return;
    }
  };

  return (
    <>
      <ChoiceList
        label={intl.formatMessage(messages.filesTitle)}
        value={files.mode}
        choices={choices}
        onChange={choose}
      />
      {files.mode === "step" ? (
        <Box border="top" paddingTop="1.5u">
          {earlierSteps.length > 0 ? (
            <PlainSelect
              id="vw-what-files-step"
              label={messages.filesStepSelect}
              value={files.nodeId}
              items={earlierSteps}
              onChange={(nodeId) => onChange({ mode: "step", nodeId })}
            />
          ) : (
            <Text size="xsmall" tone="subtle">
              <FormattedMessage {...messages.filesStepNone} />
            </Text>
          )}
        </Box>
      ) : null}
      {earlierSteps.length === 0 && files.mode !== "step" ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.filesStepNone} />
        </Text>
      ) : null}
      {files.mode === "patterns" ? <PatternList files={files} onChange={onChange} /> : null}
      {files.mode === "picked" ? (
        <FileChecklist
          organizationSlug={organizationSlug}
          projectId={projectId}
          sources={sources}
          picked={files.sourceFileIds}
          onChange={(sourceFileIds) => onChange({ mode: "picked", sourceFileIds })}
        />
      ) : null}
      {files.mode === "value" ? (
        <ValueField
          id="vw-what-files-value"
          value={files.template}
          hint={messages.filesValueHint}
          placeholder="{{ trigger.files }}"
          onChange={(template) => onChange({ mode: "value", template })}
        />
      ) : null}
    </>
  );
}

function LanguagesChoices({
  languages,
  groups,
  groupsLoading,
  organizationSlug,
  projectId,
  sources,
  onChange,
  onClose,
  onManageGroups,
}: {
  languages: VisualWorkScopeLanguages;
  groups: readonly LanguageGroup[];
  groupsLoading: boolean;
  organizationSlug: string | undefined;
  projectId: string | undefined;
  sources: WorkWhatSources;
  onChange: (languages: VisualWorkScopeLanguages) => void;
  onClose: () => void;
  onManageGroups: () => void;
}) {
  const intl = useIntl();
  const choices: Choice<VisualWorkScopeLanguages["mode"]>[] = [
    { value: "project", label: messages.languagesProjectOption },
    { value: "only", label: messages.languagesOnlyOption },
    { value: "except", label: messages.languagesExceptOption },
    { value: "group", label: messages.languagesGroupOption },
    { value: "except_group", label: messages.languagesExceptGroupOption },
    { value: "value", label: messages.valueOption },
  ];
  const choose = (mode: VisualWorkScopeLanguages["mode"]) => {
    if (mode === languages.mode) return;
    switch (mode) {
      case "project":
        onChange({ mode });
        onClose();
        return;
      case "only":
      case "except":
        // Switching between the two keeps the languages ticked.
        onChange({
          mode,
          locales:
            languages.mode === "only" || languages.mode === "except" ? languages.locales : [],
        });
        return;
      case "group":
      case "except_group":
        onChange({
          mode,
          groupId:
            languages.mode === "group" || languages.mode === "except_group"
              ? languages.groupId
              : (groups[0]?.id ?? ""),
        });
        return;
      case "value":
        onChange({ mode, template: "" });
        return;
    }
  };
  const usesGroup = languages.mode === "group" || languages.mode === "except_group";

  return (
    <>
      <ChoiceList
        label={intl.formatMessage(messages.languagesTitle)}
        value={languages.mode}
        choices={choices}
        onChange={choose}
      />
      {languages.mode === "only" || languages.mode === "except" ? (
        <LocaleChecklist
          organizationSlug={organizationSlug}
          projectId={projectId}
          sources={sources}
          locales={languages.locales}
          onChange={(locales) => onChange({ mode: languages.mode, locales })}
        />
      ) : null}
      {usesGroup ? (
        <Box display="grid" spacing="1u" border="top" paddingTop="1.5u">
          {groups.length > 0 ? (
            <PlainSelect
              id="vw-what-language-group"
              label={messages.groupSelect}
              value={languages.groupId}
              items={groups.map((group) => ({
                value: group.id,
                label: `${group.name} · ${intl.formatMessage(messages.groupLanguageCount, {
                  count: group.locales.length,
                })}`,
              }))}
              placeholder={intl.formatMessage(messages.groupSelectPlaceholder)}
              onChange={(groupId) => onChange({ mode: languages.mode, groupId })}
            />
          ) : groupsLoading ? (
            <Spinner size="xs" />
          ) : (
            <Text size="xsmall" tone="subtle">
              <FormattedMessage {...messages.groupNone} />
            </Text>
          )}
          {!groupsLoading &&
          languages.groupId &&
          !groups.some((group) => group.id === languages.groupId) ? (
            <Text role="alert" size="xsmall" tone="critical">
              <FormattedMessage {...messages.groupMissing} />
            </Text>
          ) : null}
        </Box>
      ) : null}
      {languages.mode === "value" ? (
        <ValueField
          id="vw-what-languages-value"
          value={languages.template}
          hint={messages.languagesValueHint}
          placeholder="{{ trigger.targetLocales }}"
          onChange={(template) => onChange({ mode: "value", template })}
        />
      ) : null}
      {organizationSlug ? (
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="justify-self-start"
          onClick={onManageGroups}
        >
          <FormattedMessage {...messages.manageGroups} />
        </Button>
      ) : null}
    </>
  );
}

function uniqueEntries(entries: string[], limit: number, maxLength: number): string[] {
  return [...new Set(entries.map((entry) => entry.trim()).filter(Boolean))]
    .filter((entry) => entry.length <= maxLength)
    .slice(0, limit);
}

function StringsChoices({
  strings,
  onChange,
}: {
  strings: VisualWorkScopeStrings;
  onChange: (strings: VisualWorkScopeStrings) => void;
}) {
  const intl = useIntl();
  // What is typed stays as typed; the step keeps the tidy list read from it.
  const [tagsText, setTagsText] = useState(() => (strings.tags ?? []).join(", "));
  const [keysText, setKeysText] = useState(() => (strings.keys ?? []).join("\n"));
  const choices: Choice<VisualWorkScopeStrings["state"]>[] = [
    { value: "all", label: messages.stringsAllOption },
    { value: "untranslated", label: messages.stringsUntranslatedOption },
    { value: "unapproved", label: messages.stringsUnapprovedOption },
  ];
  const set = (patch: Partial<VisualWorkScopeStrings>) => {
    const next = { ...strings, ...patch };
    // An empty narrowing is left out, as a step that never had it.
    if (!next.changedInBatch) delete next.changedInBatch;
    if (!next.tags?.length) delete next.tags;
    if (!next.keys?.length) delete next.keys;
    onChange(next);
  };

  return (
    <>
      <ChoiceList
        label={intl.formatMessage(messages.stringsState)}
        value={strings.state}
        choices={choices}
        onChange={(state) => set({ state })}
      />
      <Box display="grid" spacing="1.5u" border="top" paddingTop="1.5u">
        <Row spacing="1u" alignY="start" width="auto">
          <Checkbox
            id="vw-what-strings-changed"
            align="text"
            checked={strings.changedInBatch === true}
            onCheckedChange={(value) => set({ changedInBatch: value === true })}
          />
          <Label htmlFor="vw-what-strings-changed" weight="regular">
            <FormattedMessage {...messages.stringsChangedOption} />
          </Label>
        </Row>
        <Box display="grid" spacing="0.75u">
          <Label htmlFor="vw-what-strings-tags">
            <FormattedMessage {...messages.stringsTags} />
          </Label>
          <Input
            id="vw-what-strings-tags"
            value={tagsText}
            placeholder={intl.formatMessage(messages.stringsTagsPlaceholder)}
            onChange={(event) => {
              setTagsText(event.target.value);
              set({ tags: uniqueEntries(event.target.value.split(","), MAX_TAGS, 64) });
            }}
          />
        </Box>
        <Box display="grid" spacing="0.75u">
          <Label htmlFor="vw-what-strings-keys">
            <FormattedMessage {...messages.stringsKeys} />
          </Label>
          <Textarea
            id="vw-what-strings-keys"
            value={keysText}
            rows={3}
            font="mono"
            spellCheck={false}
            placeholder="checkout.title"
            onChange={(event) => {
              setKeysText(event.target.value);
              set({ keys: uniqueEntries(event.target.value.split("\n"), MAX_KEYS, 1000) });
            }}
          />
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...messages.stringsKeysHint} />
          </Text>
        </Box>
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.stringsNarrowHint} />
        </Text>
      </Box>
    </>
  );
}

const COUNT_STATUS_MESSAGES = {
  needs_project: messages.countNeedsProject,
  at_run: messages.countAtRun,
  unfinished: messages.countUnfinished,
  step_missing: messages.countStepMissing,
  failed: messages.countFailed,
} as const;

/** What the line covers in the project right now, or why that cannot be said yet. */
function WorkWhatCount({
  count,
  wholeFiles,
  fromTrigger,
}: {
  count: WorkStepCount;
  wholeFiles: boolean;
  fromTrigger: boolean;
}) {
  const intl = useIntl();
  if (count.status === "loading") {
    return (
      <Row
        tagName="p"
        spacing="0.75u"
        alignY="center"
        textSize="xsmall"
        textTone="subtle"
        width="auto"
        aria-live="polite"
      >
        <Spinner size="xs" />
        <FormattedMessage {...messages.countLoading} />
      </Row>
    );
  }
  if (count.status !== "ready") {
    return (
      <Text size="xsmall" tone="subtle" aria-live="polite">
        <FormattedMessage {...COUNT_STATUS_MESSAGES[count.status]} />
      </Text>
    );
  }
  const { counts } = count.preview;
  const parts = [
    intl.formatMessage(messages.countFiles, { count: counts.files }),
    intl.formatMessage(messages.countLanguages, { count: counts.languages }),
    // QA checks whole files, so strings and words say nothing about what it does.
    ...(wholeFiles
      ? []
      : [
          intl.formatMessage(messages.countStrings, { count: counts.strings }),
          intl.formatMessage(messages.countWords, { count: counts.words }),
        ]),
  ];
  return (
    <Box
      display="grid"
      spacing="0.25u"
      borderRadius="standard"
      background="faint"
      paddingX="1.5u"
      paddingY="1u"
      aria-live="polite"
    >
      <p
        data-testid="vw-what-count"
        className={cn("font-mono text-xs text-foreground", count.stale && "opacity-60")}
      >
        {parts.join(" · ")}
      </p>
      {fromTrigger ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.countTriggerNote} />
        </Text>
      ) : null}
    </Box>
  );
}

/**
 * The What line of a work step: a sentence saying which files, languages and strings the step
 * works on, where each part is a button that opens its choices, and under it how much that is in
 * the project right now. Shown for a step that has a `scope`.
 */
export function WorkWhatLine({
  node,
  nodes,
  edges,
  organizationSlug,
  stepTitle,
  invalid = false,
  onChangeConfig,
  sources: sourcesOverride,
}: {
  node: VisualWorkflowRfNode;
  nodes: readonly VisualWorkflowRfNode[];
  edges: readonly VisualWorkflowRfEdge[];
  organizationSlug?: string;
  /** A step's name as the panel shows it. */
  stepTitle: (nodeId: string) => string;
  /** Whether the workflow's check rejects this line. */
  invalid?: boolean;
  onChangeConfig: (config: VisualNodeConfig) => void;
  sources?: WorkWhatSources;
}) {
  const intl = useIntl();
  const sources = useWorkWhatSources(sourcesOverride);
  const [openPart, setOpenPart] = useState<Part | null>(null);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const config = node.data.config;
  const scope = workStepScope(config);
  const projectId = workStepProjectId(config, nodes);
  const groupsQuery = useLanguageGroups(organizationSlug, sources);
  const filesQuery = useWorkFileOptions(
    organizationSlug,
    projectId,
    sources,
    scope?.files.mode === "picked",
  );
  const count = useWorkStepCount({ config, nodes, organizationSlug, sources });
  if (!scope || !isWorkStepConfig(config)) return null;

  const groups = groupsQuery.data ?? [];
  const lookups: WorkWhatLookups = {
    stepName: (nodeId) => {
      const step = nodes.find((entry) => entry.id === nodeId);
      return step ? workStepName(intl, step, stepTitle) : undefined;
    },
    groupName: (groupId) => groups.find((group) => group.id === groupId)?.name,
    fileName: (sourceFileId) =>
      filesQuery.data?.files.find((file) => file.sourceFileId === sourceFileId)?.path,
  };
  const setScope = (next: VisualWorkScope) => onChangeConfig({ ...config, scope: next });
  const wholeFiles = config.kind === "action.run_qa" || config.kind === "action.apply_job_template";
  const filesLabel = describeFiles(intl, scope.files, lookups);
  const languagesLabel = describeLanguages(intl, scope.languages, lookups);
  const stringsLabel = describeStrings(intl, scope.strings);
  const toggle = (part: Part) => (open: boolean) => setOpenPart(open ? part : null);
  const sentence = wholeFiles
    ? messages.sentenceWholeFiles
    : config.kind === "action.machine_translate" ||
        (config.kind === "action.create_task" && config.step === "translate")
      ? messages.sentenceInto
      : messages.sentenceIn;

  return (
    <Box tagName="section" display="grid" spacing="1u" aria-labelledby="vw-what-label">
      <Title tagName="h3" id="vw-what-label" size="xxsmall" weight="medium">
        <FormattedMessage {...messages.whatLabel} />
      </Title>
      <p
        data-testid="vw-what-sentence"
        className={cn(
          "rounded-lg border border-border px-3 py-2 text-sm leading-8",
          invalid && "border-destructive",
        )}
      >
        <FormattedMessage
          {...sentence}
          values={{
            verb: workStepVerb(intl, config),
            files: (
              <PartPopover
                title={messages.filesTitle}
                label={filesLabel}
                accessibleName={intl.formatMessage(messages.changeFiles, { value: filesLabel })}
                open={openPart === "files"}
                onOpenChange={toggle("files")}
              >
                <FilesChoices
                  files={scope.files}
                  earlierSteps={earlierWorkSteps(node.id, nodes, edges).map((step) => ({
                    value: step.id,
                    label: workStepName(intl, step, stepTitle),
                  }))}
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  sources={sources}
                  onChange={(files) => setScope({ ...scope, files })}
                  onClose={() => setOpenPart(null)}
                />
              </PartPopover>
            ),
            languages: (
              <PartPopover
                title={messages.languagesTitle}
                label={languagesLabel}
                accessibleName={intl.formatMessage(messages.changeLanguages, {
                  value: languagesLabel,
                })}
                open={openPart === "languages"}
                onOpenChange={toggle("languages")}
              >
                <LanguagesChoices
                  languages={scope.languages}
                  groups={groups}
                  groupsLoading={groupsQuery.isPending && Boolean(organizationSlug)}
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  sources={sources}
                  onChange={(languages) => setScope({ ...scope, languages })}
                  onClose={() => setOpenPart(null)}
                  onManageGroups={() => {
                    setOpenPart(null);
                    setGroupsOpen(true);
                  }}
                />
              </PartPopover>
            ),
            strings: (
              <PartPopover
                title={messages.stringsTitle}
                label={stringsLabel}
                accessibleName={intl.formatMessage(messages.changeStrings, {
                  value: stringsLabel,
                })}
                open={openPart === "strings"}
                onOpenChange={toggle("strings")}
              >
                <StringsChoices
                  strings={scope.strings}
                  onChange={(strings) => setScope({ ...scope, strings })}
                />
              </PartPopover>
            ),
          }}
        />
      </p>
      {invalid ? (
        <Text role="alert" size="xsmall" tone="critical">
          <FormattedMessage {...messages.whatInvalid} />
        </Text>
      ) : null}
      {count ? (
        <WorkWhatCount
          count={count}
          wholeFiles={wholeFiles}
          fromTrigger={scope.files.mode === "trigger"}
        />
      ) : null}
      {config.kind === "action.run_qa" ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.qaWholeFilesNote} />
        </Text>
      ) : null}
      {organizationSlug ? (
        <LanguageGroupsDialog
          open={groupsOpen}
          onOpenChange={setGroupsOpen}
          organizationSlug={organizationSlug}
          sources={sources}
        />
      ) : null}
    </Box>
  );
}

/**
 * For a step from before the What line: one button that swaps its single file and language boxes
 * for the line, starting from what those boxes say now.
 */
export function WorkWhatConvertButton({
  node,
  edges,
  onChangeConfig,
}: {
  node: VisualWorkflowRfNode;
  edges: readonly VisualWorkflowRfEdge[];
  onChangeConfig: (config: VisualNodeConfig) => void;
}) {
  const config = node.data.config;
  if (!isWorkStepConfig(config) || config.scope) return null;
  return (
    <Box display="grid" spacing="0.75u">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={() => onChangeConfig({ ...config, scope: scopeFromStepFields(node, edges) })}
      >
        <FormattedMessage {...messages.convertButton} />
      </Button>
      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...messages.convertHint} />
      </Text>
    </Box>
  );
}
