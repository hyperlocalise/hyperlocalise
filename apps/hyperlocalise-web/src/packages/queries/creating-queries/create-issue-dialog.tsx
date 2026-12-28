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
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { isComposing } from "@ui-sdk/core";
import { useAction } from "@/hooks/use-action";
import { FormattedMessage, useIntl } from "react-intl";
import {
  DotsThreeCircleIcon,
  FileIcon,
  LinkIcon,
  PlusIcon,
  TagIcon,
  TranslateIcon,
} from "@phosphor-icons/react";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { IssueColumnIcon } from "@/packages/queries/customizing-columns/issue-column-icon";
import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";
import {
  findIssueSheetTemplate,
  issueSheetTemplateLabel,
  issueSheetTemplateSkeleton,
  issueSheetTemplates,
} from "./issue-sheet-templates";
import { issueSheetTemplateMessages } from "./issue-sheet-templates.messages";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Grid } from "@/components/ui/layout/grid";
import { Text } from "@/components/ui/typography";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Language } from "@/components/ui/language";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import type { MarkdownImages } from "@/packages/documents/editing-markdown/markdown-editor.types";
import { IssueAssigneePicker } from "@/packages/queries/tracking-queries/issue-assignee-picker";
import type { AssignableIssueMember } from "@/packages/queries/tracking-queries/issue-assignee-options";
import {
  issuePriorityValues,
  issueStatusLabel,
  issueStatusValues,
  issueTypeLabel,
  type IssuePriorityValue,
  type IssueStatusValue,
} from "@/packages/queries/tracking-queries/issue-labels";
import {
  buildIssueLocaleOptions,
  resolveIssueCreateLocaleOptions,
  sanitizeIssueCreateTargetLocale,
  shouldSanitizeIssueCreateTargetLocale,
} from "@/packages/queries/tracking-queries/issue-locale-picker";
import { issueLocalePickerMessages } from "@/packages/queries/tracking-queries/issue-locale-picker.messages";
import { issueLabelMessages } from "@/packages/queries/tracking-queries/issue-labels.messages";
import { IssuePriorityIcon } from "@/packages/queries/tracking-queries/issue-priority-icon";
import { IssueStatusIcon } from "@/packages/queries/tracking-queries/issue-status-icon";
import type { IssueSheetColumn } from "@/packages/queries/answering-queries/issue-sheet-column-types";
import { isIssueSheetColumnVisible } from "@/packages/queries/answering-queries/issue-sheet-column-utils";
import {
  issueTypeValues,
  type IssueTypeValue,
} from "@/packages/queries/tracking-queries/issue-labels";
import { issueSheetCreateIssueDialogMessages as messages } from "./create-issue-dialog.messages";
import {
  composeIssueDescription,
  resolveDescriptionOnTemplateChange,
  stripEmptySections,
  type IssueSheetTemplateChangeOrigin,
} from "./issue-sheet-template-description";

const CREATE_COMPACT_COLUMN_TYPES = new Set(["select", "user", "text"]);
const CREATE_EXCLUDED_COLUMN_KEYS = new Set(["priority", "owner_note"]);
const NO_TEMPLATE_VALUE = "__no_template__";
const ALL_LANGUAGES_VALUE = "__all_languages__";
const SOURCE_PATH_ID = "create-issue-source-path";
const LINK_LABEL_ID = "create-issue-link-label";

function customFieldId(column: IssueSheetColumn) {
  return `create-issue-custom-${column.key}`;
}

function isCreateCompactCustomColumn(column: IssueSheetColumn) {
  return (
    !column.hidden &&
    !CREATE_EXCLUDED_COLUMN_KEYS.has(column.key) &&
    CREATE_COMPACT_COLUMN_TYPES.has(column.type)
  );
}

function buildValuesPayload(drafts: Record<string, string>) {
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(drafts)) {
    const trimmed = value.trim();
    if (trimmed) {
      values[key] = trimmed;
    }
  }
  return Object.keys(values).length > 0 ? values : undefined;
}

function columnSelectOptions(config: { options?: unknown }) {
  if (!Array.isArray(config.options)) {
    return [];
  }
  return config.options.flatMap((option) => {
    if (
      !option ||
      typeof option !== "object" ||
      !("id" in option) ||
      !("label" in option) ||
      typeof option.id !== "string" ||
      typeof option.label !== "string"
    ) {
      return [];
    }
    return [{ id: option.id, label: option.label }];
  });
}

/** What is known of the project someone picked, some of it only after a moment. */
export type NewIssueProject = {
  members: AssignableIssueMember[];
  isLoadingMembers: boolean;
  columns: IssueSheetColumn[];
  /** The template that queries start with, and who gets the queries of each. */
  templates: {
    defaultTemplateKey: string | null;
    assigneeByTemplate: { templateKey: string; userId: string; assignable: boolean }[];
  } | null;
  /** They are still on their way, or could not be loaded. */
  areTemplatesMissing: boolean;
  /** The project these languages are of, which can still be the one picked before. */
  localesProjectId?: string;
  targetLocales?: string[];
  isLoadingLocales: boolean;
};

export type NewIssue = {
  title: string;
  description: string;
  issueType: IssueTypeValue;
  status: IssueStatusValue;
  priority: IssuePriorityValue;
  targetLocale?: string;
  sourcePath?: string;
  segmentId?: string;
  translationKeyId?: string;
  linkKind: "content_editor_segment" | "url" | "manual";
  linkLabel?: string;
  linkUrl?: string;
  assigneeUserId?: string;
  /** What was filled in for the fields of the project, by their key. */
  values?: Record<string, string>;
  templateKey?: string;
};

export type NewIssueStringLink = {
  translationKeyId?: string;
  segmentId: string;
  sourcePath: string;
  targetLocale: string;
  defaultTitle?: string;
  // CAT segment source text. Quoted as a blockquote below the applied template's description
  // skeleton (or alone, if no template is applied) — not used as the literal description. This
  // is the only place the source survives once a template takes over, for segments without a
  // translationKeyId.
  defaultDescription?: string;
  linkUrl?: string;
  linkLabel?: string;
};

/** The language a query about a string is for, or all of them when it is empty. */
function StringLanguage({ locale }: { locale: string }) {
  return locale ? (
    <Language locale={locale} show="name" />
  ) : (
    <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
      <TranslateIcon aria-hidden className="h-3.5 w-5" />
      <FormattedMessage {...issueLabelMessages.allLanguages} />
    </Row>
  );
}

/** Asks a query, about a string when it is given one. */
export function CreateIssueDialog({
  open,
  onOpenChange,
  projectId,
  projects,
  selectedProjectId,
  onSelectProject,
  project,
  images,
  stringLink,
  onCreate,
  defaultCreateMore = false,
  initialTemplateKey = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The project it is for, when that is fixed. */
  projectId?: string;
  projects?: { id: string; name: string; targetLocales?: string[] }[];
  /** The one of `projects` that someone picked, or "". */
  selectedProjectId: string;
  onSelectProject: (projectId: string) => void;
  project: NewIssueProject;
  images: MarkdownImages;
  stringLink?: NewIssueStringLink;
  /** Throws when the query was not saved, after it has said why. */
  onCreate: (issue: NewIssue) => Promise<void>;
  defaultCreateMore?: boolean;
  // A fixed starting template that outranks the project's configured default (e.g. CAT always
  // preselects "tpl_context_request"). Still swappable/removable like any other template pick;
  // this only sets what the dialog opens with.
  initialTemplateKey?: string | null;
}) {
  const intl = useIntl();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<IssueStatusValue>("open");
  const [issueType, setIssueType] = useState<IssueTypeValue>("general_question");
  const [priority, setPriority] = useState<IssuePriorityValue>("P2");
  const [targetLocale, setTargetLocale] = useState("");
  const [sourcePath, setSourcePath] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [assigneeUserId, setAssigneeUserId] = useState<string | null>(null);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  // The text fields someone asked for in the menu, by the id of their input. A menu can't hold a
  // field that screen readers reach, so they show in the form.
  const [shownFields, setShownFields] = useState<readonly string[]>([]);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const fieldToFocusRef = useRef<string | null>(null);
  const [createMore, setCreateMore] = useState(defaultCreateMore);
  const [templateKey, setTemplateKeyRaw] = useState<string | null>(null);
  // Set true only by the MarkdownEditor's onChange (genuine user input); never by our own
  // programmatic setDescription calls below. MarkdownEditor syncs external `value` changes via
  // setContent(..., { emitUpdate: false }), which provably cannot fire onChange, so this flag is
  // exact rather than a fragile description-string comparison (markdown round-trips through
  // TipTap and can normalize whitespace).
  const [descriptionDirty, setDescriptionDirty] = useState(false);
  // True once the user has explicitly picked or cleared a template this session. Blocks the
  // project-default resolution effect below from overriding that choice, including across a
  // project switch in the org-scoped dialog.
  const [templateUserOverridden, setTemplateUserOverridden] = useState(false);
  // True once the user has picked an assignee by hand via the picker below. Ref, not state — read
  // only inside applyBindingIfUnset, never rendered. Blocks every future template-binding
  // auto-apply this session (switching templates, "create more") from overwriting a deliberate
  // pick; reset on dialog close/reopen and on project switch, matching templateUserOverridden's
  // scope, so a fresh project's binding can still apply.
  const assigneeManuallySetRef = useRef(false);

  const {
    segmentId: linkSegmentId = null,
    sourcePath: linkSourcePath = null,
    translationKeyId: linkTranslationKeyId = null,
    targetLocale: linkTargetLocale = null,
    defaultTitle: linkDefaultTitle = null,
    defaultDescription: linkDefaultDescription = null,
    linkLabel: linkDefaultLinkLabel = null,
    linkUrl: linkDefaultLinkUrl = null,
  } = stringLink ?? {};
  // Only a query linked to the string itself can be found from its other languages.
  const canAskForAllLanguages = Boolean(linkTranslationKeyId && linkTargetLocale);
  const onlyProjectId = projects?.length === 1 ? projects[0].id : null;

  // Applies (or clears) a template's type/priority/description skeleton. `origin` controls the
  // clobber rule (see IssueSheetTemplateChangeOrigin): an explicit pick always wins, an explicit
  // clear only drops the skeleton while pristine and never touches type/priority, and an
  // automatic application (project default, or re-resolving after a project switch) is
  // all-or-nothing — it applies nothing at all, including the template tag, while the
  // description is dirty.
  // Returns whether the template (type/priority/tag) actually applied — false only for the
  // "automatic && dirty" no-op. Callers that also want to apply an assignee binding for the
  // template must check this first: the binding is part of the same all-or-nothing guarantee,
  // not something that should slip through when the template itself was skipped.
  function applyTemplateChange(
    nextKey: string | null,
    origin: IssueSheetTemplateChangeOrigin,
  ): boolean {
    const template = findIssueSheetTemplate(nextKey);
    const rawSkeleton = template ? issueSheetTemplateSkeleton(intl, template.key) : null;
    // CAT segment source text has no other home once a template's skeleton takes over the
    // description: for file-backed segments without a translationKeyId, this copy is the only
    // place the source survives.
    const nextSkeleton = linkSegmentId
      ? composeIssueDescription({
          skeleton: rawSkeleton,
          sourceText: linkDefaultDescription,
          sourceLabel: intl.formatMessage(messages.sourceLabel),
        })
      : rawSkeleton;

    const wasDirty = descriptionDirty;
    setDescription((current) =>
      resolveDescriptionOnTemplateChange({
        currentDescription: current,
        isDirty: wasDirty,
        nextSkeleton,
        origin,
      }),
    );
    // Once we've (possibly) overwritten the description, it is pristine relative to what we just
    // wrote — the MarkdownEditor sync effect that applies it back cannot fire onChange, so this
    // is safe even when the write was a no-op.
    if (origin === "explicit_pick" || !wasDirty) {
      setDescriptionDirty(false);
    }

    if (origin === "explicit_clear") {
      setTemplateKeyRaw(null);
      return true;
    }
    if (origin === "automatic" && wasDirty) {
      return false;
    }
    setTemplateKeyRaw(nextKey);
    if (template) {
      setPriority(template.defaultPriority);
      if (template.issueType) {
        setIssueType(template.issueType);
      }
    }
    return true;
  }

  function selectTemplate(nextKey: string) {
    setTemplateUserOverridden(true);
    applyTemplateChange(nextKey, "explicit_pick");
  }

  function clearTemplate() {
    setTemplateUserOverridden(true);
    applyTemplateChange(null, "explicit_clear");
  }

  // Applies (or clears) the given template's assignee binding, unless the user has picked an
  // assignee by hand this session (assigneeManuallySetRef). Unconditional otherwise — not "only if
  // currently unset" — so switching from a template bound to Alice to one bound to Bob actually
  // reassigns to Bob, and switching to a template with no binding clears Alice rather than leaving
  // her stuck from the previous template. Shared by the resolution effect below and
  // resetAfterCreateMore, so "create more" reapplies the same binding a fresh dialog open would.
  function applyTemplateAssigneeBinding(key: string | null) {
    if (!key || assigneeManuallySetRef.current) {
      return;
    }
    const binding = project.templates?.assigneeByTemplate.find(
      (entry) => entry.templateKey === key && entry.assignable,
    );
    setAssigneeUserId(binding?.userId ?? null);
  }

  useEffect(() => {
    if (!open) {
      onSelectProject("");
      setTitle("");
      setDescription("");
      setStatus("open");
      setIssueType("general_question");
      setPriority("P2");
      setTargetLocale("");
      setSourcePath("");
      setLinkLabel("");
      setLinkUrl("");
      setAssigneeUserId(null);
      assigneeManuallySetRef.current = false;
      setCustomValues({});
      setShownFields([]);
      setCreateMore(defaultCreateMore);
      setTemplateKeyRaw(null);
      setDescriptionDirty(false);
      setTemplateUserOverridden(false);
      return;
    }
    if (linkSegmentId) {
      setTitle(linkDefaultTitle ?? "");
      setStatus("open");
      setTargetLocale(linkTargetLocale ?? "");
      setSourcePath(linkSourcePath ?? "");
      setLinkLabel(linkDefaultLinkLabel ?? "");
      setLinkUrl(linkDefaultLinkUrl ?? "");
      setCustomValues({});
      setShownFields([
        ...(linkSourcePath ? [SOURCE_PATH_ID] : []),
        ...(linkDefaultLinkLabel || linkDefaultLinkUrl ? [LINK_LABEL_ID] : []),
      ]);
    }
    // Starting template: initialTemplateKey (e.g. CAT's fixed "tpl_context_request") outranks
    // the project's configured default. The project-default resolution effect below only adopts
    // a default when there is no initialTemplateKey and no in-session override yet, so it will
    // not fight with this. Origin "automatic" is safe here even for an explicit caller default —
    // the description was just reset to empty above, so it is trivially pristine.
    applyTemplateChange(initialTemplateKey, "automatic");
    if (projectId) {
      onSelectProject(projectId);
      return;
    }
    if (onlyProjectId) {
      onSelectProject(onlyProjectId);
    }
    // applyTemplateChange, selectTemplate, and clearTemplate close over component state each
    // render and are intentionally omitted from deps (they are not stable references); the
    // effect keys strictly off open/link/project inputs, matching the reset semantics above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    defaultCreateMore,
    initialTemplateKey,
    linkDefaultDescription,
    linkDefaultLinkLabel,
    linkDefaultLinkUrl,
    linkDefaultTitle,
    linkSegmentId,
    linkSourcePath,
    linkTargetLocale,
    onlyProjectId,
    open,
    projectId,
  ]);

  const resolvedProjectId = projectId ?? selectedProjectId;

  const showProjectPicker = Boolean(projects && projects.length > 0 && !projectId);
  const isOrganizationScoped = !projectId;
  const fetchedProjectLocales =
    project.localesProjectId === resolvedProjectId ? project.targetLocales : undefined;
  const localeOptions = useMemo(
    () =>
      resolveIssueCreateLocaleOptions({
        resolvedProjectId: resolvedProjectId || undefined,
        projects,
        projectTargetLocales: fetchedProjectLocales,
        fetchedProjectId: project.localesProjectId,
      }),
    [fetchedProjectLocales, project.localesProjectId, projects, resolvedProjectId],
  );

  useEffect(() => {
    setAssigneeUserId(null);
    // A project switch lets that project's own template binding apply fresh (see the resolution
    // effect below), same as if the dialog had just opened on it.
    assigneeManuallySetRef.current = false;
    setCustomValues({});
  }, [resolvedProjectId]);

  // Kept apart from the reset above: it also runs each time the project loads again, which must
  // not clear an assignee or values that are already in the form.
  useEffect(() => {
    if (!resolvedProjectId || linkSegmentId) {
      return;
    }
    if (
      !shouldSanitizeIssueCreateTargetLocale({
        resolvedProjectId,
        projects,
        fetchedProjectId: project.localesProjectId,
        isProjectLocalesFetching: project.isLoadingLocales,
      })
    ) {
      return;
    }
    setTargetLocale((current) =>
      sanitizeIssueCreateTargetLocale({
        currentLocale: current,
        resolvedProjectId,
        projects,
        projectTargetLocales: fetchedProjectLocales,
        fetchedProjectId: project.localesProjectId,
      }),
    );
  }, [
    fetchedProjectLocales,
    linkSegmentId,
    project.localesProjectId,
    project.isLoadingLocales,
    projects,
    resolvedProjectId,
  ]);

  // Resolves the project's default template (and its assignee binding) once the config loads or
  // the selected project changes — precedence: in-session pick > initialTemplateKey > project
  // default > none. Runs after the reset effect above, which already set assigneeUserId to null on
  // this same project change, so "assignee still unset" naturally holds when a binding should
  // apply. A loading or errored config means no template applies (correct failure direction: an
  // admin's misconfiguration should never block issue creation).
  useEffect(() => {
    if (!open || !resolvedProjectId) {
      return;
    }

    // An in-session pick or initialTemplateKey outranks the project default: nothing to resolve
    // for the template itself, but a newly selected project's binding for that template can
    // still apply.
    if (templateUserOverridden) {
      applyTemplateAssigneeBinding(templateKey);
      return;
    }
    if (initialTemplateKey) {
      applyTemplateAssigneeBinding(initialTemplateKey);
      return;
    }
    if (project.areTemplatesMissing) {
      return;
    }

    const defaultKey = project.templates?.defaultTemplateKey ?? null;
    // Same all-or-nothing guarantee applies to the binding: if the template itself didn't apply
    // (dirty description), the binding must not apply either, or the issue ends up silently
    // assigned via a template that was never actually applied.
    const applied = defaultKey === templateKey || applyTemplateChange(defaultKey, "automatic");
    if (applied) {
      applyTemplateAssigneeBinding(defaultKey);
    }
    // applyTemplateChange and applyTemplateAssigneeBinding close over component state each render
    // and are not stable references; the effect keys off the resolved template config and project
    // instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    resolvedProjectId,
    project.templates,
    project.areTemplatesMissing,
    templateUserOverridden,
    initialTemplateKey,
    templateKey,
  ]);

  const compactCustomColumns = useMemo(
    () => project.columns.filter(isCreateCompactCustomColumn),
    [project.columns],
  );
  const shownTextColumns = compactCustomColumns.filter(
    (column) => column.type === "text" && shownFields.includes(customFieldId(column)),
  );
  const showPriorityField = isIssueSheetColumnVisible(project.columns, "priority");

  const statusItems = useMemo(
    () =>
      issueStatusValues.map((value) => ({
        value,
        label: issueStatusLabel(intl, value),
      })),
    [intl],
  );
  const priorityItems = useMemo(
    () => issuePriorityValues.map((value) => ({ value, label: value })),
    [],
  );
  const templateItems = useMemo(
    () => [
      {
        value: NO_TEMPLATE_VALUE,
        label: intl.formatMessage(issueSheetTemplateMessages.noTemplateLabel),
      },
      ...issueSheetTemplates.map((template) => ({
        value: template.key,
        label: issueSheetTemplateLabel(intl, template.key),
      })),
    ],
    [intl],
  );
  const stringLanguageItems = [
    {
      value: linkTargetLocale ?? "",
      label: linkTargetLocale ? formatLocaleDisplayName(intl, linkTargetLocale) : "",
    },
    { value: ALL_LANGUAGES_VALUE, label: intl.formatMessage(issueLabelMessages.allLanguages) },
  ];
  const projectItems =
    projects?.map((project) => ({ value: project.id, label: project.name })) ?? [];
  const selectedProjectName =
    projects?.find((project) => project.id === selectedProjectId)?.name ??
    intl.formatMessage(messages.projectPlaceholder);

  /** Adds a text field to the form, and puts focus in it once the menu has closed. */
  function showField(id: string) {
    fieldToFocusRef.current = id;
    setShownFields((current) => (current.includes(id) ? current : [...current, id]));
  }

  function resetAfterCreateMore() {
    setTitle("");
    setCustomValues({});
    // Clear first, then let applyTemplateAssigneeBinding reapply the still-selected template's
    // configured assignee for issue #2 — matches the skeleton reapplication below (issueType and
    // priority also persist across "create more"). Order matters: applyTemplateAssigneeBinding is
    // a no-op when the user picked an assignee by hand on issue #1 (assigneeManuallySetRef is
    // deliberately left set, not reset here — a manual pick on issue #1 should not silently
    // persist onto issue #2 either), so the null set immediately before it is what actually clears
    // that case.
    setAssigneeUserId(null);
    applyTemplateAssigneeBinding(templateKey);
    // Re-derive the skeleton for the still-selected template (issueType/priority chips
    // deliberately persist across "create more", matching prior behavior; only the skeleton is
    // reapplied here so issue #2 isn't tagged with a template but no prompts).
    const template = findIssueSheetTemplate(templateKey);
    const rawSkeleton = template ? issueSheetTemplateSkeleton(intl, template.key) : null;
    setDescription(
      linkSegmentId
        ? composeIssueDescription({
            skeleton: rawSkeleton,
            sourceText: linkDefaultDescription,
            sourceLabel: intl.formatMessage(messages.sourceLabel),
          })
        : (rawSkeleton ?? ""),
    );
    setDescriptionDirty(false);
    if (linkSegmentId) {
      setTargetLocale(linkTargetLocale ?? "");
      setSourcePath(linkSourcePath ?? "");
      setLinkLabel(linkDefaultLinkLabel ?? "");
      setLinkUrl(linkDefaultLinkUrl ?? "");
    } else {
      setTargetLocale("");
      setSourcePath("");
      setLinkLabel("");
      setLinkUrl("");
    }
  }

  // Only seen with "Create more", which keeps the dialog open.
  const created = useDoneMark();
  const createIssue = useAction({
    run: () => {
      const trimmedTitle = title.trim();
      const values = buildValuesPayload(customValues);
      // Structural, not a diff against the original skeleton (markdown normalizes through
      // TipTap): drops any heading with nothing under it. A template's own headings are never
      // parsed back out of the body afterward — templateKey is the only machine-readable
      // provenance. Only runs when a template is attached: this exists to drop unfilled template
      // prompts, not to "clean up" a manually-typed description — a user who writes their own
      // `## Follow-up` heading with nothing under it yet is not asking for it to be deleted.
      const submittedDescription = templateKey ? stripEmptySections(description) : description;
      const issue: NewIssue = stringLink
        ? {
            title: trimmedTitle,
            description: submittedDescription,
            issueType,
            status,
            targetLocale: canAskForAllLanguages
              ? targetLocale || undefined
              : stringLink.targetLocale,
            sourcePath: stringLink.sourcePath,
            segmentId: stringLink.segmentId,
            translationKeyId: stringLink.translationKeyId,
            linkKind: "content_editor_segment",
            linkLabel: linkLabel.trim() || stringLink.linkLabel || undefined,
            linkUrl: linkUrl.trim() || stringLink.linkUrl || undefined,
            priority,
            ...(assigneeUserId ? { assigneeUserId } : {}),
            ...(values ? { values } : {}),
            ...(templateKey ? { templateKey } : {}),
          }
        : {
            title: trimmedTitle,
            description: submittedDescription,
            issueType,
            status,
            targetLocale: targetLocale.trim() || undefined,
            sourcePath: sourcePath.trim() || undefined,
            linkKind: linkUrl.trim() ? "url" : "manual",
            linkLabel: linkLabel.trim() || undefined,
            linkUrl: linkUrl.trim() || undefined,
            priority,
            ...(assigneeUserId ? { assigneeUserId } : {}),
            ...(values ? { values } : {}),
            ...(templateKey ? { templateKey } : {}),
          };
      return onCreate(issue);
    },
    onDone: () => {
      if (createMore) {
        created.show(intl.formatMessage(doneMarkMessages.created));
        resetAfterCreateMore();
        return;
      }
      onOpenChange(false);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    createIssue.start(undefined);
  }

  function handleFormKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && !isComposing(event)) {
      event.preventDefault();
      if (canSubmit) {
        createIssue.start(undefined);
      }
    }
  }

  const canSubmit = !createIssue.isPending && Boolean(resolvedProjectId) && title.trim().length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The dialog that FormDialog is modelled on. Its text and files need more room. */}
      {/* oxlint-disable-next-line hyperlocalise/dialog-shape */}
      <DialogContent size="xl" scroll="body" padding="0" spacing="0" closeCorner="snug">
        <form
          onSubmit={submit}
          onKeyDown={handleFormKeyDown}
          className="flex min-h-0 flex-1 flex-col"
        >
          <DialogHeader inset="compact">
            <DialogTitle variant="label">
              <FormattedMessage {...messages.title} />
            </DialogTitle>
            <DialogDescription visuallyHidden>
              <FormattedMessage {...messages.description} />
            </DialogDescription>
          </DialogHeader>

          <ScrollArea overscroll="contain" height="fill">
            <Box
              display="flex"
              flexDirection="column"
              spacing="1.5u"
              paddingX="2u"
              paddingBottom="1.5u"
            >
              <Input
                id="create-issue-title"
                name="title"
                value={title}
                onChange={(event) => setTitle(event.currentTarget.value)}
                placeholder={intl.formatMessage(messages.titlePlaceholder)}
                aria-label={intl.formatMessage(messages.titleLabel)}
                required
                autoFocus
                maxLength={256}
                variant="title"
              />

              <MarkdownEditor
                value={description}
                onChange={(value) => {
                  setDescription(value);
                  setDescriptionDirty(true);
                }}
                disabled={createIssue.isPending}
                placeholder={intl.formatMessage(messages.descriptionPlaceholder)}
                ariaLabel={intl.formatMessage(messages.descriptionLabel)}
                variant="minimal"
                images={images}
                className="min-h-28 bg-transparent px-0"
              />

              <Box display="flex" flexWrap="wrap" alignY="center" spacing="0.25u" paddingTop="0.5u">
                <Select
                  value={status}
                  items={statusItems}
                  onValueChange={(value) => {
                    if (value && issueStatusValues.includes(value as IssueStatusValue)) {
                      setStatus(value as IssueStatusValue);
                    }
                  }}
                  disabled={createIssue.isPending}
                >
                  <SelectTrigger
                    aria-label={intl.formatMessage(messages.statusLabel)}
                    showIcon={false}
                    variant="ghost"
                    size="compact"
                    tone="subtle"
                  >
                    <Row tagName="span" spacing="1u" alignY="center" width="auto">
                      <IssueStatusIcon status={status} />
                      {issueStatusLabel(intl, status)}
                    </Row>
                  </SelectTrigger>
                  <SelectContent>
                    {statusItems.map((item) => (
                      <SelectItem key={item.value} value={item.value} label={item.label}>
                        <Row tagName="span" spacing="1u" alignY="center" width="auto">
                          <IssueStatusIcon status={item.value} />
                          {item.label}
                        </Row>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {showPriorityField ? (
                  <Select
                    value={priority}
                    items={priorityItems}
                    onValueChange={(value) => {
                      if (value && issuePriorityValues.includes(value as IssuePriorityValue)) {
                        setPriority(value as IssuePriorityValue);
                      }
                    }}
                    disabled={createIssue.isPending}
                  >
                    <SelectTrigger
                      aria-label={intl.formatMessage(messages.priorityLabel)}
                      showIcon={false}
                      variant="ghost"
                      size="compact"
                      tone="subtle"
                    >
                      <Row tagName="span" spacing="1u" alignY="center" width="auto">
                        <IssuePriorityIcon priority={priority} size="sm" />
                        {priority}
                      </Row>
                    </SelectTrigger>
                    <SelectContent>
                      {priorityItems.map((item) => (
                        <SelectItem key={item.value} value={item.value} label={item.label}>
                          <Row tagName="span" spacing="1u" alignY="center" width="auto">
                            <IssuePriorityIcon priority={item.value} size="sm" />
                            {item.label}
                          </Row>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}

                <Select
                  value={templateKey ?? NO_TEMPLATE_VALUE}
                  items={templateItems}
                  onValueChange={(value) => {
                    if (!value || value === NO_TEMPLATE_VALUE) {
                      clearTemplate();
                      return;
                    }
                    selectTemplate(value);
                  }}
                  disabled={createIssue.isPending}
                >
                  <SelectTrigger
                    aria-label={intl.formatMessage(messages.setTemplate)}
                    showIcon={false}
                    variant="ghost"
                    size="compact"
                    tone="subtle"
                  >
                    <Row tagName="span" spacing="1u" alignY="center" width="auto">
                      <TagIcon className="size-3.5" />
                      {templateKey
                        ? issueSheetTemplateLabel(intl, templateKey)
                        : intl.formatMessage(issueSheetTemplateMessages.noTemplateLabel)}
                    </Row>
                  </SelectTrigger>
                  <SelectContent>
                    {templateItems.map((item) => (
                      <SelectItem key={item.value} value={item.value} label={item.label}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {resolvedProjectId ? (
                  <IssueAssigneePicker
                    value={assigneeUserId}
                    members={project.members}
                    locales={targetLocale ? [targetLocale] : undefined}
                    isLoading={project.isLoadingMembers}
                    disabled={createIssue.isPending}
                    onChange={(userId) => {
                      assigneeManuallySetRef.current = true;
                      setAssigneeUserId(userId);
                    }}
                    size="compact"
                  />
                ) : null}

                {canAskForAllLanguages && linkTargetLocale ? (
                  <Select
                    value={targetLocale || ALL_LANGUAGES_VALUE}
                    items={stringLanguageItems}
                    onValueChange={(value) => {
                      setTargetLocale(value === ALL_LANGUAGES_VALUE ? "" : linkTargetLocale);
                    }}
                    disabled={createIssue.isPending}
                  >
                    <SelectTrigger
                      aria-label={intl.formatMessage(messages.localeLabel)}
                      showIcon={false}
                      variant="ghost"
                      size="compact"
                      tone="subtle"
                    >
                      <StringLanguage locale={targetLocale} />
                    </SelectTrigger>
                    <SelectContent align="start" alignItemWithTrigger={false} width="content">
                      {stringLanguageItems.map((item) => (
                        <SelectItem key={item.value} value={item.value} label={item.label}>
                          <StringLanguage
                            locale={item.value === ALL_LANGUAGES_VALUE ? "" : item.value}
                          />
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}

                {showProjectPicker ? (
                  <Select
                    value={selectedProjectId || null}
                    items={projectItems}
                    onValueChange={(value) => {
                      onSelectProject(value ?? "");
                      setAssigneeUserId(null);
                      setCustomValues({});
                    }}
                    disabled={createIssue.isPending}
                  >
                    <SelectTrigger
                      aria-label={intl.formatMessage(messages.projectLabel)}
                      showIcon={false}
                      variant="ghost"
                      size="compact"
                      tone="subtle"
                    >
                      <Text tagName="span" lineClamp={1} size="inherit">
                        {selectedProjectName}
                      </Text>
                    </SelectTrigger>
                    <SelectContent>
                      {projects?.map((project) => (
                        <SelectItem key={project.id} value={project.id} label={project.name}>
                          {project.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}

                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        ref={moreButtonRef}
                        type="button"
                        variant="quiet"
                        size="icon-compact"
                        aria-label={intl.formatMessage(messages.moreProperties)}
                        disabled={createIssue.isPending}
                      />
                    }
                  >
                    <DotsThreeCircleIcon className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    minWidth="xs"
                    sideOffset={6}
                    finalFocus={() => {
                      const id = fieldToFocusRef.current;
                      fieldToFocusRef.current = null;
                      return id ? document.getElementById(id) : moreButtonRef.current;
                    }}
                  >
                    <DropdownMenuGroup>
                      <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                          <TagIcon className="size-4" />
                          <FormattedMessage {...messages.setType} />
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent minWidth="xs">
                          <DropdownMenuRadioGroup
                            value={issueType}
                            onValueChange={(value) => {
                              if (issueTypeValues.includes(value as IssueTypeValue)) {
                                setIssueType(value as IssueTypeValue);
                              }
                            }}
                          >
                            {issueTypeValues.map((value) => (
                              <DropdownMenuRadioItem key={value} value={value}>
                                {issueTypeLabel(intl, value)}
                              </DropdownMenuRadioItem>
                            ))}
                          </DropdownMenuRadioGroup>
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>

                      {/* A query about a string has its languages in the form. */}
                      {stringLink ? null : (
                        <DropdownMenuSub>
                          <DropdownMenuSubTrigger
                            disabled={
                              createIssue.isPending || (!isOrganizationScoped && !resolvedProjectId)
                            }
                          >
                            <TranslateIcon className="size-4" />
                            <FormattedMessage {...messages.setLocale} />
                          </DropdownMenuSubTrigger>
                          <DropdownMenuSubContent minWidth="xs">
                            <DropdownMenuRadioGroup
                              aria-label={intl.formatMessage(messages.localeLabel)}
                              value={targetLocale}
                              onValueChange={setTargetLocale}
                            >
                              <DropdownMenuRadioItem value="">
                                <FormattedMessage {...issueLocalePickerMessages.clearLocale} />
                              </DropdownMenuRadioItem>
                              {buildIssueLocaleOptions(localeOptions, targetLocale).map(
                                (locale) => (
                                  <DropdownMenuRadioItem key={locale} value={locale}>
                                    <Language locale={locale} />
                                  </DropdownMenuRadioItem>
                                ),
                              )}
                            </DropdownMenuRadioGroup>
                          </DropdownMenuSubContent>
                        </DropdownMenuSub>
                      )}

                      <DropdownMenuItem onClick={() => showField(SOURCE_PATH_ID)}>
                        <FileIcon className="size-4" />
                        <FormattedMessage {...messages.setSourcePath} />
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => showField(LINK_LABEL_ID)}>
                        <LinkIcon className="size-4" />
                        <FormattedMessage {...messages.addLink} />
                      </DropdownMenuItem>
                    </DropdownMenuGroup>

                    {compactCustomColumns.length > 0 ? (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuGroup>
                          {compactCustomColumns.map((column) => {
                            const setLabel = intl.formatMessage(messages.setColumn, {
                              label: column.label,
                            });

                            if (column.type === "select") {
                              const options = columnSelectOptions(column.config);
                              return (
                                <DropdownMenuSub key={column.id}>
                                  <DropdownMenuSubTrigger>
                                    <IssueColumnIcon iconId={column.icon} className="size-4" />
                                    {setLabel}
                                  </DropdownMenuSubTrigger>
                                  <DropdownMenuSubContent minWidth="2xs">
                                    <DropdownMenuRadioGroup
                                      value={customValues[column.key] || ""}
                                      onValueChange={(next) => {
                                        setCustomValues((current) => ({
                                          ...current,
                                          [column.key]: next,
                                        }));
                                      }}
                                    >
                                      {options.map((option) => (
                                        <DropdownMenuRadioItem key={option.id} value={option.id}>
                                          {option.label}
                                        </DropdownMenuRadioItem>
                                      ))}
                                    </DropdownMenuRadioGroup>
                                    {customValues[column.key] ? (
                                      <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          onClick={() => {
                                            setCustomValues((current) => {
                                              const next = { ...current };
                                              delete next[column.key];
                                              return next;
                                            });
                                          }}
                                        >
                                          <FormattedMessage {...messages.clearValue} />
                                        </DropdownMenuItem>
                                      </>
                                    ) : null}
                                  </DropdownMenuSubContent>
                                </DropdownMenuSub>
                              );
                            }

                            if (column.type === "user") {
                              const members = project.members;
                              const selectedUserId = customValues[column.key] || null;
                              return (
                                <DropdownMenuSub key={column.id}>
                                  <DropdownMenuSubTrigger>
                                    <IssueColumnIcon iconId={column.icon} className="size-4" />
                                    {setLabel}
                                  </DropdownMenuSubTrigger>
                                  <DropdownMenuSubContent minWidth="xs">
                                    <DropdownMenuItem
                                      onClick={() => {
                                        setCustomValues((current) => {
                                          const next = { ...current };
                                          delete next[column.key];
                                          return next;
                                        });
                                      }}
                                    >
                                      <FormattedMessage {...messages.unassigned} />
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    {members.map((member) => (
                                      <DropdownMenuItem
                                        key={member.userId}
                                        onClick={() => {
                                          setCustomValues((current) => ({
                                            ...current,
                                            [column.key]: member.userId,
                                          }));
                                        }}
                                      >
                                        <Text tagName="span" lineClamp={1} size="inherit">
                                          {member.displayName.trim() || member.email}
                                        </Text>
                                        {selectedUserId === member.userId ? (
                                          <Box
                                            tagName="span"
                                            pushToEnd
                                            textSize="xsmall"
                                            textTone="subtle"
                                          >
                                            ✓
                                          </Box>
                                        ) : null}
                                      </DropdownMenuItem>
                                    ))}
                                  </DropdownMenuSubContent>
                                </DropdownMenuSub>
                              );
                            }

                            return (
                              <DropdownMenuItem
                                key={column.id}
                                onClick={() => showField(customFieldId(column))}
                              >
                                <IssueColumnIcon iconId={column.icon} className="size-4" />
                                {setLabel}
                              </DropdownMenuItem>
                            );
                          })}
                        </DropdownMenuGroup>
                      </>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              </Box>

              {shownFields.includes(SOURCE_PATH_ID) ||
              shownFields.includes(LINK_LABEL_ID) ||
              shownTextColumns.length > 0 ? (
                <FieldGroup density="compact">
                  {shownFields.includes(SOURCE_PATH_ID) ? (
                    <Field density="compact">
                      <FieldLabel htmlFor={SOURCE_PATH_ID}>
                        <FormattedMessage {...messages.sourcePathLabel} />
                      </FieldLabel>
                      <Input
                        id={SOURCE_PATH_ID}
                        name="sourcePath"
                        value={sourcePath}
                        onChange={(event) => setSourcePath(event.currentTarget.value)}
                        placeholder={intl.formatMessage(messages.sourcePathPlaceholder)}
                        // A query about a string always goes with the file of that string.
                        readOnly={Boolean(stringLink)}
                        disabled={createIssue.isPending}
                      />
                    </Field>
                  ) : null}
                  {shownFields.includes(LINK_LABEL_ID) ? (
                    <Grid columns={{ small: 2, base: 1 }} spacing="1.5u">
                      <Field density="compact">
                        <FieldLabel htmlFor={LINK_LABEL_ID}>
                          <FormattedMessage {...messages.linkLabelLabel} />
                        </FieldLabel>
                        <Input
                          id={LINK_LABEL_ID}
                          name="linkLabel"
                          value={linkLabel}
                          onChange={(event) => setLinkLabel(event.currentTarget.value)}
                          placeholder={intl.formatMessage(messages.linkLabelPlaceholder)}
                          disabled={createIssue.isPending}
                        />
                      </Field>
                      <Field density="compact">
                        <FieldLabel htmlFor="create-issue-link-url">
                          <FormattedMessage {...messages.linkUrlLabel} />
                        </FieldLabel>
                        <Input
                          id="create-issue-link-url"
                          name="linkUrl"
                          type="url"
                          value={linkUrl}
                          onChange={(event) => setLinkUrl(event.currentTarget.value)}
                          placeholder={intl.formatMessage(messages.linkUrlPlaceholder)}
                          disabled={createIssue.isPending}
                        />
                      </Field>
                    </Grid>
                  ) : null}
                  {shownTextColumns.map((column) => (
                    <Field key={column.id} density="compact">
                      <FieldLabel htmlFor={customFieldId(column)}>{column.label}</FieldLabel>
                      <Input
                        id={customFieldId(column)}
                        value={customValues[column.key] ?? ""}
                        onChange={(event) => {
                          const nextValue = event.currentTarget.value;
                          setCustomValues((current) => ({ ...current, [column.key]: nextValue }));
                        }}
                        disabled={createIssue.isPending}
                      />
                    </Field>
                  ))}
                </FieldGroup>
              ) : null}
            </Box>
          </ScrollArea>

          {createIssue.error ? (
            <Box paddingX="2u" paddingBottom="1.5u">
              <FailureNotice
                title={intl.formatMessage(messages.createFailed)}
                reason={createIssue.error.message}
                onDismiss={createIssue.clearError}
              />
            </Box>
          ) : null}
          <DialogFooter inset="compact" divider layout="row" align="spaceBetween">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                className="size-4 rounded-sm border border-input accent-primary"
                checked={createMore}
                disabled={createIssue.isPending}
                onChange={(event) => setCreateMore(event.currentTarget.checked)}
              />
              <FormattedMessage {...messages.createMore} />
            </label>
            <Row spacing="1u" alignY="center" width="auto">
              <Button
                type="button"
                variant="outline"
                disabled={createIssue.isPending}
                onClick={() => onOpenChange(false)}
              >
                <FormattedMessage {...messages.cancel} />
              </Button>
              <Button
                type="submit"
                pending={createIssue.isPending}
                done={created.labelAt()}
                disabled={!canSubmit}
              >
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...messages.submit} />
              </Button>
            </Row>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
