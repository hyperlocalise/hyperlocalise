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
import { PlusIcon } from "@phosphor-icons/react";
import { useId } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { WorkspaceListHeader } from "@/components/workspace-list-header";
import { Box } from "@/components/ui/layout/box";
import { Textarea } from "@/components/ui/textarea";

import { WorkspacePageShell } from "../../_components/workspace-resource-shared";
import type { DictionaryCreateForm } from "../store/dictionaries-page-store";
import type { DictionaryListRow } from "./dictionary-list";
import { DictionariesEmptyState } from "./dictionaries-empty-state";
import { DictionariesTable } from "./dictionaries-table";
import { dictionariesPageViewMessages } from "./dictionaries-page-view.messages";

export type { DictionaryCreateForm };

export function DictionariesPageView({
  organizationSlug,
  dictionaries,
  isLoading,
  isError,
  isSuccess,
  error,
  canWriteDictionaries,
  searchQuery,
  onSearchQueryChange,
  createDialogOpen,
  onCreateDialogOpenChange,
  createForm,
  onCreateFormChange,
  createErrors,
  isCreating,
  onSubmitCreateDictionary,
  hasNextPage = false,
  isFetchingNextPage = false,
  onLoadMore,
  onRetry,
  totalCount,
}: {
  organizationSlug: string;
  dictionaries: DictionaryListRow[];
  isLoading: boolean;
  isError: boolean;
  isSuccess: boolean;
  error: Error | null;
  canWriteDictionaries: boolean;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  createDialogOpen: boolean;
  onCreateDialogOpenChange: (open: boolean) => void;
  createForm: DictionaryCreateForm;
  onCreateFormChange: (form: DictionaryCreateForm) => void;
  createErrors: { name?: string; submit?: string };
  isCreating: boolean;
  onSubmitCreateDictionary: () => void;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  onLoadMore?: () => void;
  onRetry?: () => void;
  totalCount?: number;
}) {
  const intl = useIntl();
  const nameId = useId();
  const descriptionId = useId();
  const showFirstRunExplainer =
    canWriteDictionaries && isSuccess && dictionaries.length === 0 && !searchQuery.trim();

  return (
    <WorkspacePageShell data-testid="page-dictionaries">
      <WorkspaceListHeader
        title={intl.formatMessage(dictionariesPageViewMessages.pageTitle)}
        statusLabel={
          isError
            ? undefined
            : intl.formatMessage(dictionariesPageViewMessages.dictionaryCount, {
                count: searchQuery.trim()
                  ? dictionaries.length
                  : (totalCount ?? dictionaries.length),
              })
        }
        actions={
          canWriteDictionaries && !showFirstRunExplainer ? (
            <Button
              type="button"
              size="sm"
              width="full-on-mobile"
              onClick={() => onCreateDialogOpenChange(true)}
            >
              <PlusIcon />
              <FormattedMessage {...dictionariesPageViewMessages.createDictionary} />
            </Button>
          ) : null
        }
        views={[
          { value: "all", label: intl.formatMessage(dictionariesPageViewMessages.pageTitle) },
        ]}
        selectedView="all"
        search={{
          value: searchQuery,
          onChange: onSearchQueryChange,
          placeholder: intl.formatMessage(dictionariesPageViewMessages.searchPlaceholder),
        }}
      />

      {showFirstRunExplainer ? (
        <DictionariesEmptyState onCreate={() => onCreateDialogOpenChange(true)} />
      ) : (
        <DictionariesTable
          organizationSlug={organizationSlug}
          dictionaries={dictionaries}
          query={{ isLoading, isError, isSuccess, error, refetch: onRetry }}
          emptyTitle={intl.formatMessage(dictionariesPageViewMessages.emptyTitle)}
          emptyDescription={intl.formatMessage(dictionariesPageViewMessages.emptyDescription)}
          noResults={
            searchQuery.trim()
              ? {
                  title: intl.formatMessage(dictionariesPageViewMessages.noFilterMatches),
                  description: intl.formatMessage(dictionariesPageViewMessages.noResultsHelp),
                }
              : undefined
          }
          count={totalCount ?? dictionaries.length}
          hasMore={hasNextPage}
          isLoadingMore={isFetchingNextPage}
          onLoadMore={onLoadMore}
        />
      )}

      <Dialog open={createDialogOpen} onOpenChange={onCreateDialogOpenChange}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...dictionariesPageViewMessages.createDialogTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...dictionariesPageViewMessages.createDialogDescription} />
            </DialogDescription>
          </DialogHeader>
          <Box display="grid" spacing="2u">
            <Field className="gap-1.5">
              <FieldLabel htmlFor={nameId}>
                <FormattedMessage {...dictionariesPageViewMessages.nameLabel} />
              </FieldLabel>
              <Input
                id={nameId}
                value={createForm.name}
                onChange={(event) =>
                  onCreateFormChange({ ...createForm, name: event.target.value })
                }
                placeholder={intl.formatMessage(dictionariesPageViewMessages.namePlaceholder)}
              />
              {createErrors.name ? <FieldError>{createErrors.name}</FieldError> : null}
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor={descriptionId}>
                <FormattedMessage {...dictionariesPageViewMessages.descriptionLabel} />
              </FieldLabel>
              <Textarea
                id={descriptionId}
                value={createForm.description}
                onChange={(event) =>
                  onCreateFormChange({ ...createForm, description: event.target.value })
                }
                placeholder={intl.formatMessage(
                  dictionariesPageViewMessages.descriptionPlaceholder,
                )}
              />
            </Field>
            {createErrors.submit ? <FieldError>{createErrors.submit}</FieldError> : null}
          </Box>
          <DialogFooter>
            <Button variant="outline" onClick={() => onCreateDialogOpenChange(false)}>
              <FormattedMessage {...dictionariesPageViewMessages.cancel} />
            </Button>
            <Button onClick={onSubmitCreateDictionary} disabled={isCreating}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...dictionariesPageViewMessages.createDictionary} />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </WorkspacePageShell>
  );
}
