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
import { FloppyDiskIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { isComposing } from "@ui-sdk/core";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { List } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { OptionInput, OptionRow, OptionSection } from "@/components/ui/option-row";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { LanguageList } from "@/components/ui/language";
import { useAction } from "@/hooks/use-action";

import { workScopeMessages as messages } from "./work-scope.messages";
import type { LanguageGroup } from "./work-options";

/** Language codes as typed, separated by commas or spaces, in their standard spelling. */
export function parseLocaleCodes(text: string): { locales: string[]; rejected: string[] } {
  const locales: string[] = [];
  const rejected: string[] = [];
  for (const entry of text.split(/[\s,]+/).filter(Boolean)) {
    let code: string | undefined;
    try {
      code = Intl.getCanonicalLocales(entry)[0];
    } catch {
      code = undefined;
    }
    if (!code) rejected.push(entry);
    else if (!locales.includes(code)) locales.push(code);
  }
  return { locales, rejected };
}

/** Why a group could not be saved or deleted, where the person can do something about it. */
export type LanguageGroupProblem = "name_taken" | "not_allowed" | "failed";

export type LanguageGroupInput = { name: string; locales: string[] };

export type LanguageGroupActions = {
  onCreate: (input: LanguageGroupInput) => Promise<unknown>;
  onUpdate: (groupId: string, input: LanguageGroupInput) => Promise<unknown>;
  onDelete: (groupId: string) => Promise<unknown>;
  /** Reads what one of the actions above failed with. */
  problemOf: (error: unknown) => LanguageGroupProblem;
};

const PROBLEM_MESSAGES: Record<LanguageGroupProblem, MessageDescriptor> = {
  name_taken: messages.groupNameTaken,
  not_allowed: messages.groupNotAllowed,
  failed: messages.groupSaveFailed,
};

type Draft = { name: string; locales: readonly string[] };

const EMPTY_DRAFT: Draft = { name: "", locales: [] };

/** The name and languages of one group, new or being changed. */
function GroupFields({
  initial,
  submitLabel,
  submitIcon,
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  initial: Draft;
  submitLabel: MessageDescriptor;
  submitIcon: ReactNode;
  pending: boolean;
  error: MessageDescriptor | null;
  onSubmit: (body: { name: string; locales: string[] }, reset: () => void) => void;
  onCancel?: () => void;
}) {
  const intl = useIntl();
  const [draft, setDraft] = useState(initial);
  const [showErrors, setShowErrors] = useState(false);
  const name = draft.name.trim();
  const nameMissing = showErrors && !name;
  const localesMissing = showErrors && draft.locales.length === 0;

  const submit = () => {
    if (pending) return;
    if (!name || draft.locales.length === 0) {
      setShowErrors(true);
      return;
    }
    onSubmit({ name, locales: [...draft.locales] }, () => {
      setDraft(initial);
      setShowErrors(false);
    });
  };

  return (
    <Rows spacing="1u">
      <Box>
        <OptionRow
          label={<FormattedMessage {...messages.groupName} />}
          error={nameMissing ? intl.formatMessage(messages.groupNeedsName) : undefined}
        >
          <OptionInput
            label={intl.formatMessage(messages.groupName)}
            width="full"
            value={draft.name}
            maxLength={80}
            invalid={nameMissing}
            placeholder={intl.formatMessage(messages.groupNamePlaceholder)}
            onValueChange={(value) => setDraft({ ...draft, name: value })}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || isComposing(event)) return;
              event.preventDefault();
              submit();
            }}
          />
        </OptionRow>
        <OptionRow
          label={<FormattedMessage {...messages.groupLanguages} />}
          error={localesMissing ? intl.formatMessage(messages.groupNeedsLanguages) : undefined}
        >
          <LocalesMenu
            name={intl.formatMessage(messages.groupLanguages)}
            placeholder={intl.formatMessage(messages.groupAddLanguages)}
            value={draft.locales}
            showCaret
            onValueChange={(locales) => setDraft({ ...draft, locales })}
          />
        </OptionRow>
      </Box>
      {error ? (
        <Text role="alert" size="xsmall" tone="critical">
          <FormattedMessage {...error} />
        </Text>
      ) : null}
      <Row spacing="1u" alignY="center" alignX="end" width="full">
        {onCancel ? (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            <FormattedMessage {...messages.groupCancel} />
          </Button>
        ) : null}
        <Button type="button" variant="outline" size="sm" pending={pending} onClick={submit}>
          {submitIcon}
          <FormattedMessage {...submitLabel} />
        </Button>
      </Row>
    </Rows>
  );
}

/**
 * The workspace's language groups: named sets of languages such as "Tier 1" that a step's
 * Languages can point at. Create, rename, change the languages of, and delete them here.
 */
export function LanguageGroupsDialog({
  open,
  onOpenChange,
  ...groups
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
} & GroupsBodyProps) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      title={<FormattedMessage {...messages.groupsDialogTitle} />}
      description={<FormattedMessage {...messages.groupsDialogDescription} />}
      showDescription
      closeOnly={<FormattedMessage {...messages.groupDone} />}
    >
      {open ? <GroupsBody {...groups} /> : null}
    </FormDialog>
  );
}

type GroupsBodyProps = LanguageGroupActions & {
  /** The workspace's groups, or undefined until they are loaded. */
  groups: readonly LanguageGroup[] | undefined;
  loadFailed: boolean;
  onRetryLoad: () => void;
};

function GroupsBody({
  groups,
  loadFailed,
  onRetryLoad,
  onCreate,
  onUpdate,
  onDelete,
  problemOf,
}: GroupsBodyProps) {
  const intl = useIntl();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const create = useAction({
    run: (input: { body: LanguageGroupInput; reset: () => void }) => onCreate(input.body),
    onDone: (_result, { reset }) => reset(),
  });
  const update = useAction({
    run: (input: { groupId: string; body: LanguageGroupInput }) =>
      onUpdate(input.groupId, input.body),
    onDone: () => setEditingId(null),
  });
  const remove = useAction({ run: onDelete, onDone: () => setDeletingId(null) });
  const errorMessage = (error: unknown) => PROBLEM_MESSAGES[problemOf(error)];

  return (
    <Rows spacing="2u">
      {!groups && !loadFailed ? (
        <LoadingRows rows={3} density="two-lines" value flush />
      ) : !groups ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.groupsLoadFailed} />}
          onRetry={onRetryLoad}
        />
      ) : groups.length === 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.groupNone} />
        </Text>
      ) : (
        <List spacing="1u">
          {groups.map((group) => (
            <Box
              tagName="li"
              key={group.id}
              display="grid"
              spacing="1u"
              borderRadius="medium"
              border="standard"
              padding="1.5u"
            >
              {editingId === group.id ? (
                <GroupFields
                  initial={{ name: group.name, locales: group.locales }}
                  submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
                  submitLabel={messages.groupSave}
                  pending={update.isPending}
                  error={update.error ? errorMessage(update.error) : null}
                  onSubmit={(body) => update.start({ groupId: group.id, body })}
                  onCancel={() => {
                    update.clearError();
                    setEditingId(null);
                  }}
                />
              ) : (
                <>
                  <Row spacing="1u" alignX="spaceBetween" alignY="start" width="auto">
                    <Box display="grid" minWidth="0" spacing="0.25u">
                      <Text tagName="span" breakBehavior="anywhere" weight="medium" size="inherit">
                        {group.name}
                      </Text>
                      <Text tagName="span" size="xsmall">
                        <LanguageList locales={group.locales} />
                      </Text>
                    </Box>
                    <Box
                      tagName="span"
                      display="flex"
                      flexSize="fixed"
                      alignY="center"
                      spacing="0.5u"
                    >
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={intl.formatMessage(messages.groupEdit, {
                          name: group.name,
                        })}
                        onClick={() => {
                          update.clearError();
                          setDeletingId(null);
                          setEditingId(group.id);
                        }}
                      >
                        <PencilSimpleIcon aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={intl.formatMessage(messages.groupDelete, {
                          name: group.name,
                        })}
                        onClick={() => {
                          remove.clearError();
                          setDeletingId(group.id);
                        }}
                      >
                        <TrashIcon aria-hidden />
                      </Button>
                    </Box>
                  </Row>
                  {deletingId === group.id ? (
                    <Box display="grid" spacing="1u">
                      <Text size="xsmall" tone="subtle">
                        <FormattedMessage
                          {...messages.groupDeleteWarning}
                          values={{ name: group.name }}
                        />
                      </Text>
                      {remove.error ? (
                        <Text role="alert" size="xsmall" tone="critical">
                          <FormattedMessage {...errorMessage(remove.error)} />
                        </Text>
                      ) : null}
                      <Row spacing="1u" alignY="center" width="auto">
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={remove.isPending}
                          onClick={() => remove.start(group.id)}
                        >
                          <FormattedMessage {...messages.groupDeleteConfirm} />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeletingId(null)}
                        >
                          <FormattedMessage {...messages.groupCancel} />
                        </Button>
                      </Row>
                    </Box>
                  ) : null}
                </>
              )}
            </Box>
          ))}
        </List>
      )}
      <OptionSection title={<FormattedMessage {...messages.groupNewTitle} />}>
        <GroupFields
          initial={EMPTY_DRAFT}
          submitLabel={messages.groupCreate}
          submitIcon={<PlusIcon data-icon="inline-start" />}
          pending={create.isPending}
          error={create.error ? errorMessage(create.error) : null}
          onSubmit={(body, reset) => create.start({ body, reset })}
        />
      </OptionSection>
    </Rows>
  );
}
