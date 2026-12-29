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
import { PageHeader } from "@/components/ui/page-header";
import { type ReactNode, useCallback, useEffect, useEffectEvent, useState } from "react";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
} from "@/components/ui/command";
import { LockedNote } from "@/components/ui/locked";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { SortableArrows, SortableHandle, SortableList } from "@/components/ui/sortable-list";
import { TextSettingField } from "@/components/settings/text-setting";
import { useTextSetting } from "@/components/settings/use-text-setting";
import { useAction } from "@/hooks/use-action";
import { useChangesInTurn } from "@/hooks/use-changes-in-turn";
import { useRemovedRow } from "@/hooks/use-removed-row";
import {
  chatRepositorySelectionKey,
  type ChatRepository,
  type ChatRepositoryProvider,
} from "@/packages/inbox/following-conversations/chat-repository";
import { RepositoryProviderIcon } from "@/packages/inbox/following-conversations/repository-provider-icon";

import { projectRepositoriesPanelMessages as messages } from "./linked-repositories-panel.messages";

/** A code repository of a project. */
export type LinkedRepository = {
  provider: ChatRepositoryProvider;
  fullName: string;
  label: string | null;
  pathHint: string | null;
};

/** The repositories a project searches: its own, or the workspace's while it has none. */
export type LinkedRepositories = {
  source: "project" | "workspace";
  editable: boolean;
  repositories: LinkedRepository[];
};

/** Matches the server's limit. */
const MAX_PROJECT_REPOSITORIES = 10;

const PROVIDER_ORDER: ChatRepositoryProvider[] = ["github", "gitlab", "bitbucket"];

function repositorySearch(repository: { provider: ChatRepositoryProvider; fullName: string }) {
  return { label: repository.fullName, keywords: [repository.provider] };
}

function repositoryKey(repository: { provider: ChatRepositoryProvider; fullName: string }) {
  return chatRepositorySelectionKey(repository.provider, repository.fullName);
}

type RepositoryTextChange = Partial<Pick<LinkedRepository, "label" | "pathHint">>;

const NO_REPOSITORIES: LinkedRepository[] = [];

/** The code repositories of a project, in the order they are searched. Each change is saved at once. */
export function LinkedRepositoriesPanel({
  linked,
  isLoading,
  isError,
  connected,
  canManage,
  onRetry,
  onSave,
  onDirtyChange,
}: {
  linked: LinkedRepositories | undefined;
  isLoading: boolean;
  isError: boolean;
  /** The repositories of the workspace, to choose from. */
  connected: { repositories?: ChatRepository[]; isLoading: boolean; isError: boolean };
  canManage: boolean;
  onRetry: () => void;
  /** Resolves once the page has the new repositories. */
  onSave: (repositories: LinkedRepository[]) => Promise<unknown>;
  /** Whether a label or file patterns are typed and not saved. */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [dirtyKeys, setDirtyKeys] = useState<ReadonlySet<string>>(new Set());
  const done = useDoneMark();

  const saved = linked?.source === "project" ? linked.repositories : NO_REPOSITORIES;
  const changes = useChangesInTurn(saved, onSave);
  const removed = useRemovedRow(changes.value, repositoryKey);
  const { rows } = removed;

  const dirty = dirtyKeys.size > 0;
  const reportDirty = useEffectEvent((isDirty: boolean) => onDirtyChange?.(isDirty));
  useEffect(() => reportDirty(dirty), [dirty]);
  useEffect(() => () => reportDirty(false), []);

  const setRowDirty = useCallback((key: string, isDirty: boolean) => {
    setDirtyKeys((last) => {
      if (last.has(key) === isDirty) return last;
      const next = new Set(last);
      if (isDirty) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  type Change = {
    edit: (repositories: LinkedRepository[]) => LinkedRepository[];
    onDone?: () => void;
  };
  const saving = useAction({
    onStart: failure.clear,
    run: ({ edit }: Change) => changes.change(edit),
    onDone: (_result, change) => change.onDone?.(),
    onFail: (change, error) => {
      // A repository that couldn't be removed is still linked.
      removed.clear();
      failure.show(intl.formatMessage(messages.saveFailed), error, {
        label: intl.formatMessage(messages.tryAgain),
        onClick: () => saving.start(change),
      });
    },
  });

  const linkedKeys = new Set(changes.value.map(repositoryKey));
  const addable = (connected.repositories ?? []).filter(
    (repository) => !linkedKeys.has(repository.selectionKey),
  );
  const addableGroups = PROVIDER_ORDER.map((provider) => ({
    provider,
    repositories: addable.filter((repository) => repository.provider === provider),
  })).filter((group) => group.repositories.length > 0);
  const atLimit = changes.value.length >= MAX_PROJECT_REPOSITORIES;
  const editable = canManage && linked?.editable !== false;

  function addRepository({ provider, fullName, selectionKey }: ChatRepository) {
    setPickerOpen(false);
    removed.clear();
    saving.start({
      edit: (repositories) => [
        ...repositories,
        { provider, fullName, label: null, pathHint: null },
      ],
      onDone: () => done.show(intl.formatMessage(doneMarkMessages.added), selectionKey),
    });
  }

  function reorder(next: LinkedRepository[], moved: LinkedRepository) {
    const keys = next.map(repositoryKey);
    const placeOf = (repository: LinkedRepository) => keys.indexOf(repositoryKey(repository));
    removed.clear();
    saving.start({
      edit: (repositories) => repositories.toSorted((a, b) => placeOf(a) - placeOf(b)),
      onDone: () => done.show(intl.formatMessage(doneMarkMessages.moved), repositoryKey(moved)),
    });
  }

  function remove(repository: LinkedRepository) {
    const key = repositoryKey(repository);
    removed.remove(repository, intl.formatMessage(doneMarkMessages.removed), { canUndo: true });
    saving.start({
      edit: (repositories) => repositories.filter((other) => repositoryKey(other) !== key),
    });
  }

  function undoRemove(repository: LinkedRepository, index: number) {
    const key = repositoryKey(repository);
    removed.clear();
    saving.start({
      edit: (repositories) =>
        // Still there when removing it failed.
        repositories.some((other) => repositoryKey(other) === key)
          ? repositories
          : repositories.toSpliced(index, 0, repository),
      onDone: () => done.show(intl.formatMessage(doneMarkMessages.restored), key),
    });
  }

  /** Saves one text of a repository, whose field shows how that goes. */
  function saveText(key: string, change: RepositoryTextChange) {
    return changes.save((repositories) =>
      repositories.map((repository) =>
        repositoryKey(repository) === key ? { ...repository, ...change } : repository,
      ),
    );
  }

  const workspaceFallback = linked?.source === "workspace" ? linked.repositories : [];

  return (
    <Rows spacing="3u">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
        actions={
          editable ? (
            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
              <PopoverTrigger
                render={
                  <Button type="button" size="sm" disabled={atLimit || connected.isLoading} />
                }
              >
                <PlusIcon />
                <FormattedMessage {...messages.addRepository} />
              </PopoverTrigger>
              <PopoverContent align="end" width="lg" padding="0" sideOffset={4}>
                <Command>
                  <CommandInput placeholder={intl.formatMessage(messages.searchRepositories)} />
                  <CommandList>
                    <CommandItems
                      items={addableGroups}
                      search={(group) => group.repositories.map(repositorySearch)}
                    >
                      {(group) => (
                        <CommandGroup key={group.provider}>
                          <CommandItems items={group.repositories} search={repositorySearch}>
                            {(repository) => (
                              <CommandItem
                                key={repository.selectionKey}
                                value={repository.selectionKey}
                                onSelect={() => addRepository(repository)}
                              >
                                <RepositoryProviderIcon provider={repository.provider} />
                                <Text
                                  tagName="span"
                                  minWidth="0"
                                  flexSize="grow"
                                  lineClamp={1}
                                  size="inherit"
                                >
                                  {repository.fullName}
                                </Text>
                              </CommandItem>
                            )}
                          </CommandItems>
                        </CommandGroup>
                      )}
                    </CommandItems>
                  </CommandList>
                  <CommandEmpty>
                    {connected.isError ? (
                      <FormattedMessage {...messages.repositoriesUnavailable} />
                    ) : (
                      <FormattedMessage {...messages.noMoreRepositories} />
                    )}
                  </CommandEmpty>
                </Command>
              </PopoverContent>
            </Popover>
          ) : null
        }
      />

      {!canManage ? (
        <LockedNote kind="viewOnly">
          <FormattedMessage {...messages.managerOnly} />
        </LockedNote>
      ) : null}

      {isLoading ? (
        <Rows spacing="1u">
          <Skeleton shape="control" height={16} width="full" />
          <Skeleton shape="control" height={16} width="full" />
        </Rows>
      ) : isError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          onRetry={onRetry}
        />
      ) : rows.length === 0 ? (
        <Empty size="compact" frame="dashed">
          <EmptyHeader>
            <EmptyTitle>
              <FormattedMessage {...messages.emptyTitle} />
            </EmptyTitle>
            <EmptyDescription>
              {workspaceFallback.length > 0 ? (
                <FormattedMessage
                  {...messages.emptyWorkspaceFallback}
                  values={{
                    count: workspaceFallback.length,
                    repositories: workspaceFallback
                      .slice(0, 3)
                      .map((repository) => repository.fullName)
                      .join(", "),
                  }}
                />
              ) : (
                <FormattedMessage {...messages.emptyNoFallback} />
              )}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <SortableList
          numbered
          readOnly={!editable}
          variant="divided"
          items={rows}
          keyOf={repositoryKey}
          nameOf={(repository) => repository.fullName}
          isFixed={(repository) => removed.markAt(repositoryKey(repository)) !== null}
          onReorder={reorder}
        >
          {(repository) => {
            const key = repositoryKey(repository);
            return (
              <RepositoryRow
                repository={repository}
                editable={editable}
                done={done.markAt(key)}
                removedMark={removed.markAt(key)}
                onRemove={() => remove(repository)}
                onUndoRemove={() => undoRemove(repository, rows.indexOf(repository))}
                onSaveText={(change) => saveText(key, change)}
                onDirtyChange={setRowDirty}
              />
            );
          }}
        </SortableList>
      )}

      {rows.length > 0 ? (
        <TypographyP size="small" tone="subtle">
          {atLimit ? (
            <FormattedMessage {...messages.atLimit} values={{ max: MAX_PROJECT_REPOSITORIES }} />
          ) : (
            <FormattedMessage {...messages.orderHelp} />
          )}
        </TypographyP>
      ) : null}

      {failure.notice}
    </Rows>
  );
}

/** A repository with its label and file patterns, which are each saved by themselves. */
function RepositoryRow({
  repository,
  editable,
  done,
  removedMark,
  onRemove,
  onUndoRemove,
  onSaveText,
  onDirtyChange,
}: {
  repository: LinkedRepository;
  editable: boolean;
  /** What just worked, beside the name. */
  done: ReactNode;
  /** Set while the repository is gone and can still come back. */
  removedMark: ReactNode;
  onRemove: () => void;
  onUndoRemove: () => void;
  onSaveText: (change: RepositoryTextChange) => Promise<unknown>;
  onDirtyChange: (key: string, isDirty: boolean) => void;
}) {
  const intl = useIntl();
  const key = repositoryKey(repository);
  const names = { repository: repository.fullName };
  const failed = intl.formatMessage(messages.saveFailed);
  const label = useTextSetting({
    saved: repository.label ?? "",
    onSave: (value) => onSaveText({ label: value || null }),
    failed,
  });
  const pathHint = useTextSetting({
    saved: repository.pathHint ?? "",
    onSave: (value) => onSaveText({ pathHint: value || null }),
    failed,
  });

  const isDirty = !removedMark && (label.isDirty || pathHint.isDirty);
  useEffect(() => onDirtyChange(key, isDirty), [key, isDirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(key, false), [key, onDirtyChange]);

  // What nobody filled in is left out for people who can't change it.
  const texts = [repository.label, repository.pathHint].filter(Boolean);

  return (
    <>
      <Box display="flex" flexDirection="column" spacing="1u">
        <Box display="flex" alignY="center" spacing="1u" collapseBelow="small">
          <Row spacing="1u" alignY="center" minWidth="0">
            <SortableHandle />
            <RepositoryProviderIcon provider={repository.provider} className="size-4 shrink-0" />
            <Text tagName="span" minWidth="0" size="small" weight="medium">
              <MiddleCutText>{repository.fullName}</MiddleCutText>
            </Text>
            {removedMark ?? done ?? label.done ?? pathHint.done}
          </Row>
          {removedMark ? (
            <Button type="button" variant="outline" size="sm" onClick={onUndoRemove}>
              <FormattedMessage {...doneMarkMessages.undo} />
            </Button>
          ) : editable ? (
            <Box display="flex" flexSize="fixed" alignY="center">
              <SortableArrows />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={intl.formatMessage(messages.remove, names)}
                onClick={onRemove}
              >
                <TrashIcon />
              </Button>
            </Box>
          ) : null}
        </Box>
        {removedMark ? null : editable ? (
          <>
            <div className="grid gap-2 ps-7 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
              <TextSettingField
                label={intl.formatMessage(messages.labelAria, names)}
                hasLabel={false}
                setting={label}
                maxLength={40}
                placeholder={intl.formatMessage(messages.labelPlaceholder)}
              />
              <TextSettingField
                label={intl.formatMessage(messages.pathHintAria, names)}
                hasLabel={false}
                setting={pathHint}
                maxLength={255}
                textKind="code"
                placeholder={intl.formatMessage(messages.pathHintPlaceholder)}
              />
            </div>
            {label.failure}
            {pathHint.failure}
          </>
        ) : texts.length > 0 ? (
          <Box paddingStart="3u">
            <Text size="small">{texts.join(" · ")}</Text>
          </Box>
        ) : null}
      </Box>
    </>
  );
}
