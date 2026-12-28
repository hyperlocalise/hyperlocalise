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
import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import { FileTextIcon } from "@phosphor-icons/react";
import { siNotion } from "simple-icons";
import { FormattedMessage, useIntl } from "react-intl";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { RelativeTime } from "@/components/ui/relative-time";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";

import { notionPagePickerMessages as messages } from "./notion-page-picker.messages";

const SEARCH_DELAY_MS = 300;

/** A page or a database of the connected Notion workspace. `title` is empty for one without. */
export type NotionPage = {
  id: string;
  title: string;
  /** An emoji. */
  icon?: string | null;
  lastEditedAt?: string;
};

export type ChosenNotionPage = Pick<NotionPage, "id" | "title">;

export type NotionPages = {
  pages: NotionPage[];
  /** The first pages are on their way. */
  loading: boolean;
  /** Pages are on their way, also for another search. */
  searching: boolean;
  loadFailed: boolean;
  onRetry: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
};

/** `expired` when Notion has to be connected again. */
export type NotionConnection = "connected" | "missing" | "expired";

/** Calls `onChange` once people stop typing. */
function useDelayedChange(value: string, onChange: (value: string) => void) {
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  useEffect(() => {
    const timeout = window.setTimeout(() => onChangeRef.current(value), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [value]);
}

export function UntitledNotionPage() {
  return <FormattedMessage {...messages.untitled} />;
}

export function NotionPageList({
  label,
  pages,
  chosen,
  disabled,
  onToggle,
}: {
  label: string;
  pages: NotionPage[];
  chosen: ChosenNotionPage[];
  disabled: boolean;
  onToggle: (page: ChosenNotionPage, checked: boolean) => void;
}) {
  return (
    <List variant="rows" aria-label={label}>
      {pages.map((page) => (
        <ListItem key={page.id}>
          <label className="flex cursor-pointer items-start gap-2.5 has-data-disabled:cursor-not-allowed">
            <Checkbox
              align="text"
              checked={chosen.some(({ id }) => id === page.id)}
              disabled={disabled}
              onCheckedChange={(checked) => onToggle(page, checked === true)}
            />
            <Text tagName="span" size="small" tone="subtle" aria-hidden="true">
              {page.icon || <FileTextIcon className="mt-0.5 size-4" />}
            </Text>
            <Box tagName="span" minWidth="0" flexSize="grow">
              <Text tagName="span" display="block" size="small" breakBehavior="anywhere">
                {page.title || <UntitledNotionPage />}
              </Text>
              {page.lastEditedAt ? (
                <Text tagName="span" display="block" size="xsmall" tone="subtle">
                  <FormattedMessage
                    {...messages.edited}
                    values={{
                      time: (
                        <RelativeTime inSentence value={page.lastEditedAt} showTooltip={false} />
                      ),
                    }}
                  />
                </Text>
              ) : null}
            </Box>
          </label>
        </ListItem>
      ))}
    </List>
  );
}

function ConnectNotion({
  reconnect,
  integrationsLink,
}: {
  reconnect: boolean;
  integrationsLink: ReactElement;
}) {
  return (
    <Empty size="compact">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SimpleBrandIcon icon={siNotion} colored />
        </EmptyMedia>
        <EmptyTitle>
          <FormattedMessage {...(reconnect ? messages.reconnectTitle : messages.connectTitle)} />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage {...messages.connectHint} />
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="sm" render={integrationsLink}>
          <FormattedMessage {...messages.openIntegrations} />
        </Button>
      </EmptyContent>
    </Empty>
  );
}

type Choosing = {
  /** What there is to choose from. */
  kind?: "page" | "database";
  /** The pages, or databases, that fit the search. */
  found: NotionPages;
  /** Accessible name of the list. */
  label: string;
  chosen: ChosenNotionPage[];
  disabled?: boolean;
  onToggle: (page: ChosenNotionPage, checked: boolean) => void;
};

/** Searches and lists Notion pages to tick, or says why there is nothing to choose. */
export function NotionPagePicker({
  connection,
  onSearchChange,
  integrationsLink,
  ...choosing
}: Choosing & {
  connection: NotionConnection;
  /** Called once people stop typing. */
  onSearchChange: (search: string) => void;
  integrationsLink: ReactElement;
}) {
  const intl = useIntl();
  const [search, setSearch] = useState("");
  useDelayedChange(search.trim(), onSearchChange);
  const { kind = "page", found } = choosing;

  if (connection !== "connected") {
    return (
      <ConnectNotion reconnect={connection === "expired"} integrationsLink={integrationsLink} />
    );
  }

  // Enter in the search field looks for pages. It must not add the chosen ones.
  const keepEnterInSearch = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) event.preventDefault();
  };
  const searchLabel = intl.formatMessage(
    kind === "page" ? messages.search : messages.searchDatabases,
  );
  return (
    <>
      <SearchField
        autoFocus
        value={search}
        onValueChange={setSearch}
        onKeyDown={keepEnterInSearch}
        label={searchLabel}
        placeholder={searchLabel}
        pending={found.searching && !found.loadingMore}
      />
      <FoundPages {...choosing} />
    </>
  );
}

function FoundPages({ kind = "page", found, label, chosen, disabled = false, onToggle }: Choosing) {
  const { pages } = found;
  if (found.loadFailed && pages.length === 0) {
    return (
      <LoadError
        size="compact"
        title={
          <FormattedMessage
            {...(kind === "page" ? messages.loadFailed : messages.loadDatabasesFailed)}
          />
        }
        onRetry={found.onRetry}
      />
    );
  }
  if (found.loading) {
    return (
      <Rows spacing="1u" aria-busy="true">
        <Skeleton height={8} width="full" />
        <Skeleton height={8} width="full" />
        <Skeleton height={8} width="full" />
      </Rows>
    );
  }
  if (pages.length === 0) {
    return (
      <Empty size="compact">
        <EmptyHeader>
          <EmptyTitle>
            <FormattedMessage {...(kind === "page" ? messages.noPages : messages.noDatabases)} />
          </EmptyTitle>
          <EmptyDescription>
            <FormattedMessage
              {...(kind === "page" ? messages.noPagesHint : messages.noDatabasesHint)}
            />
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <Rows spacing="1u">
      <NotionPageList
        label={label}
        pages={pages}
        chosen={chosen}
        disabled={disabled}
        onToggle={onToggle}
      />
      {found.hasMore ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          width="content"
          pending={found.loadingMore}
          onClick={found.onLoadMore}
        >
          <FormattedMessage {...messages.showMore} />
        </Button>
      ) : null}
    </Rows>
  );
}
