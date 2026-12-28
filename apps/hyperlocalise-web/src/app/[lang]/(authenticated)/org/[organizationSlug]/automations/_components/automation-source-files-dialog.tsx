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
import { MagnifyingGlassIcon, PlayIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { PickList, PickRow } from "@/components/ui/pick-row";
import { SearchField } from "@/components/ui/search-field";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";

import { automationDetailPageContentMessages as messages } from "./automation-detail-page-content.messages";

/** Asks which files of the project an automation runs on now. Each file starts its own run. */
export function AutomationSourceFilesDialog({
  open,
  onOpenChange,
  search,
  onSearchChange,
  files,
  isLoading,
  onRetry,
  onLoadMore,
  isLoadingMore = false,
  selected,
  onSelectedChange,
  failure,
  pending = false,
  onRun,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  search: string;
  onSearchChange: (search: string) => void;
  /** The paths that match the search. */
  files: readonly string[];
  isLoading: boolean;
  /** Set when the files did not load. */
  onRetry?: () => void;
  /** Set while there are more files to load. */
  onLoadMore?: () => void;
  isLoadingMore?: boolean;
  selected: readonly string[];
  onSelectedChange: (selected: string[]) => void;
  failure?: ReactNode;
  pending?: boolean;
  onRun: () => void;
}) {
  const intl = useIntl();
  // A chosen file stays in view, also when the search leaves it out.
  const shown = [...selected.filter((path) => !files.includes(path)), ...files];

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      title={<FormattedMessage {...messages.selectSourceFilesTitle} />}
      description={<FormattedMessage {...messages.selectSourceFilesDescription} />}
      showDescription
      failure={failure}
      top={
        <SearchField
          value={search}
          onValueChange={onSearchChange}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
          placeholder={intl.formatMessage(messages.searchSourceFilesPlaceholder)}
          label={intl.formatMessage(messages.searchSourceFilesLabel)}
        />
      }
      submitIcon={<PlayIcon data-icon="inline-start" />}
      submitLabel={
        <FormattedMessage
          {...messages.runSelectedSourceFiles}
          values={{ count: selected.length }}
        />
      }
      submitDisabled={selected.length === 0}
      pending={pending}
      onSubmit={onRun}
    >
      <Rows spacing="1u">
        {shown.length > 0 ? (
          <PickList label={intl.formatMessage(messages.sourceFiles)}>
            {shown.map((path) => {
              const nameStart = path.lastIndexOf("/") + 1;
              return (
                <PickRow
                  key={path}
                  checked={selected.includes(path)}
                  disabled={pending}
                  onCheckedChange={(checked) =>
                    onSelectedChange(
                      checked ? [...selected, path] : selected.filter((other) => other !== path),
                    )
                  }
                  leading={<FileKindIcon path={path} size="small" />}
                  title={path.slice(nameStart)}
                  detail={
                    nameStart > 0 ? (
                      <MiddleCutText>{path.slice(0, nameStart - 1)}</MiddleCutText>
                    ) : null
                  }
                />
              );
            })}
          </PickList>
        ) : null}
        {isLoading ? (
          <Box
            display="flex"
            alignY="center"
            alignX="center"
            spacing="1u"
            padding="3u"
            textSize="small"
            textTone="subtle"
          >
            <Spinner />
            <FormattedMessage {...messages.loadingSourceFiles} />
          </Box>
        ) : onRetry ? (
          <LoadError
            size="compact"
            title={<FormattedMessage {...messages.loadSourceFilesError} />}
            onRetry={onRetry}
          />
        ) : files.length === 0 ? (
          <Box display="flex" alignY="center" spacing="1u" textTone="subtle" paddingY="1u">
            <MagnifyingGlassIcon aria-hidden />
            <Text size="small" tone="subtle" role="status">
              <FormattedMessage {...messages.noSourceFiles} />
            </Text>
          </Box>
        ) : null}
        {onLoadMore ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            width="full"
            pending={isLoadingMore}
            pendingLabel={<FormattedMessage {...messages.loadingMoreSourceFiles} />}
            onClick={onLoadMore}
          >
            <FormattedMessage {...messages.loadMoreSourceFiles} />
          </Button>
        ) : null}
      </Rows>
    </FormDialog>
  );
}
