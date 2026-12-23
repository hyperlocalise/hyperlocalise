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
import { PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { List } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { ApiResponseError } from "@/lib/api-error";

import { workWhatMessages as messages } from "./work-what.messages";
import {
  languageGroupsQueryKey,
  useLanguageGroups,
  type LanguageGroup,
  type WorkWhatSources,
} from "./work-what-sources";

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

function errorMessage(error: unknown): MessageDescriptor {
  if (error instanceof ApiResponseError) {
    if (error.code === "language_group_name_taken") return messages.groupNameTaken;
    if (error.status === 403) return messages.groupNotAllowed;
  }
  return messages.groupSaveFailed;
}

type Draft = { name: string; locales: string };

/** The name and languages of one group, new or being changed. */
function GroupForm({
  idPrefix,
  initial,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  idPrefix: string;
  initial: Draft;
  submitLabel: MessageDescriptor;
  pending: boolean;
  error: MessageDescriptor | null;
  onSubmit: (body: { name: string; locales: string[] }, reset: () => void) => void;
  onCancel?: () => void;
}) {
  const intl = useIntl();
  const [draft, setDraft] = useState(initial);
  const [problem, setProblem] = useState<{ message: MessageDescriptor; value?: string } | null>(
    null,
  );
  const shown = problem ?? (error ? { message: error } : null);
  const errorId = `${idPrefix}-error`;

  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const name = draft.name.trim();
        const { locales, rejected } = parseLocaleCodes(draft.locales);
        if (rejected.length > 0) {
          setProblem({ message: messages.languagesCodeInvalid, value: rejected[0] });
          return;
        }
        if (!name || locales.length === 0) {
          setProblem({ message: messages.groupNeedsLanguages });
          return;
        }
        setProblem(null);
        onSubmit({ name, locales }, () => setDraft(initial));
      }}
    >
      <Box display="grid" spacing="0.75u">
        <Label htmlFor={`${idPrefix}-name`}>
          <FormattedMessage {...messages.groupName} />
        </Label>
        <Input
          id={`${idPrefix}-name`}
          value={draft.name}
          maxLength={80}
          placeholder={intl.formatMessage(messages.groupNamePlaceholder)}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
      </Box>
      <Box display="grid" spacing="0.75u">
        <Label htmlFor={`${idPrefix}-locales`}>
          <FormattedMessage {...messages.groupLocales} />
        </Label>
        <Input
          id={`${idPrefix}-locales`}
          value={draft.locales}
          font="mono"
          spellCheck={false}
          aria-invalid={shown ? true : undefined}
          aria-describedby={shown ? errorId : undefined}
          placeholder={intl.formatMessage(messages.groupLocalesPlaceholder)}
          onChange={(event) => setDraft({ ...draft, locales: event.target.value })}
        />
      </Box>
      {shown ? (
        <Text id={errorId} role="alert" size="xsmall" tone="critical">
          <FormattedMessage {...shown.message} values={{ value: problem?.value ?? "" }} />
        </Text>
      ) : null}
      <Row spacing="1u" alignY="center" width="auto">
        <Button type="submit" size="sm" disabled={pending}>
          <FormattedMessage {...submitLabel} />
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            <FormattedMessage {...messages.groupCancel} />
          </Button>
        ) : null}
      </Row>
    </form>
  );
}

/**
 * The workspace's language groups: named sets of languages such as "Tier 1" that a step's
 * Languages can point at. Create, rename, change the languages of, and delete them here.
 */
export function LanguageGroupsDialog({
  open,
  onOpenChange,
  organizationSlug,
  sources,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  sources: WorkWhatSources;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        {open ? (
          <GroupsBody
            organizationSlug={organizationSlug}
            sources={sources}
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function GroupsBody({
  organizationSlug,
  sources,
  onDone,
}: {
  organizationSlug: string;
  sources: WorkWhatSources;
  onDone: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const groupsQuery = useLanguageGroups(organizationSlug, sources);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const setGroups = (update: (groups: LanguageGroup[]) => LanguageGroup[]) =>
    queryClient.setQueryData<LanguageGroup[]>(languageGroupsQueryKey(organizationSlug), (current) =>
      update(current ?? []).toSorted((left, right) => left.name.localeCompare(right.name)),
    );

  const create = useMutation({
    mutationFn: (body: { name: string; locales: string[] }) =>
      sources.createGroup(organizationSlug, body),
    onSuccess: (group) => setGroups((groups) => [...groups, group]),
  });
  const update = useMutation({
    mutationFn: (input: { groupId: string; body: { name: string; locales: string[] } }) =>
      sources.updateGroup(organizationSlug, input.groupId, input.body),
    onSuccess: (group) => {
      setGroups((groups) => groups.map((entry) => (entry.id === group.id ? group : entry)));
      // A count that reads the group counted its old languages.
      void queryClient.invalidateQueries({ queryKey: ["work-what-preview", organizationSlug] });
      setEditingId(null);
    },
  });
  const remove = useMutation({
    mutationFn: (groupId: string) => sources.deleteGroup(organizationSlug, groupId),
    onSuccess: (_result, groupId) => {
      setGroups((groups) => groups.filter((entry) => entry.id !== groupId));
      void queryClient.invalidateQueries({ queryKey: ["work-what-preview", organizationSlug] });
      setDeletingId(null);
    },
  });
  const groups = groupsQuery.data ?? [];

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <FormattedMessage {...messages.groupsDialogTitle} />
        </DialogTitle>
        <DialogDescription>
          <FormattedMessage {...messages.groupsDialogDescription} />
        </DialogDescription>
      </DialogHeader>
      <ScrollArea overscroll="contain" className="max-h-[60vh]">
        <Box display="grid" spacing="2u">
          {groupsQuery.isPending ? (
            <Spinner />
          ) : groupsQuery.isError ? (
            <LoadError
              size="compact"
              title={<FormattedMessage {...messages.groupsLoadFailed} />}
              onRetry={() => void groupsQuery.refetch()}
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
                    <GroupForm
                      idPrefix={`vw-language-group-${group.id}`}
                      initial={{ name: group.name, locales: group.locales.join(", ") }}
                      submitLabel={messages.groupSave}
                      pending={update.isPending}
                      error={update.isError ? errorMessage(update.error) : null}
                      onSubmit={(body) => update.mutate({ groupId: group.id, body })}
                      onCancel={() => {
                        update.reset();
                        setEditingId(null);
                      }}
                    />
                  ) : (
                    <>
                      <Row spacing="1u" alignX="spaceBetween" alignY="start" width="auto">
                        <Box display="grid" minWidth="0" spacing="0.25u">
                          <Text tagName="span" lineClamp={1} weight="medium" size="inherit">
                            {group.name}
                          </Text>
                          <Text
                            tagName="span"
                            font="mono"
                            size="xsmall"
                            breakBehavior="word"
                            tone="subtle"
                          >
                            {group.locales.join(", ")}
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
                              update.reset();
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
                              remove.reset();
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
                          {remove.isError ? (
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
                              onClick={() => remove.mutate(group.id)}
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
          <Box tagName="section" display="grid" spacing="1u" border="top" paddingTop="2u">
            <Title tagName="h3" size="xxsmall" weight="medium">
              <FormattedMessage {...messages.groupNewTitle} />
            </Title>
            <GroupForm
              idPrefix="vw-language-group-new"
              initial={{ name: "", locales: "" }}
              submitLabel={messages.groupCreate}
              pending={create.isPending}
              error={create.isError ? errorMessage(create.error) : null}
              onSubmit={(body, reset) => create.mutate(body, { onSuccess: reset })}
            />
          </Box>
        </Box>
      </ScrollArea>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          <FormattedMessage {...messages.groupDone} />
        </Button>
      </DialogFooter>
    </>
  );
}
