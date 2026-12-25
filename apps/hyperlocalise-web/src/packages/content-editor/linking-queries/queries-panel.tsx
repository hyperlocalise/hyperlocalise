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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { PlusIcon, XIcon } from "@phosphor-icons/react";

import { Box } from "@/components/ui/layout/box";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text, Title } from "@/components/ui/typography";
import { emptyStateSourceLabel } from "@/packages/strings/describing-strings/empty-state-source-label";

import { contentEditorEditorIssuesSectionMessages as messages } from "./queries-panel.messages";

const QUERIES_PANEL_CLASSNAME =
  "fixed inset-x-2 bottom-[calc(var(--app-shell-plan-footer-height)+0.5rem)] z-panel flex h-[min(44rem,calc(100svh-var(--app-shell-plan-footer-height)-1rem))] flex-col overflow-hidden rounded-xl border border-border bg-background shadow-floating sm:inset-x-auto sm:end-3 sm:w-[38rem]";

/** Says that the string has no queries yet. */
export function ContentEditorNoQueries({ sourceText }: { sourceText?: string }) {
  const source = emptyStateSourceLabel(sourceText);

  return (
    <Box display="flex" flexDirection="column" spacing="0.5u" paddingX="0.5u" paddingY="1u">
      <Text size="small" weight="medium" tone="content">
        {source ? (
          <FormattedMessage {...messages.emptyTitle} values={{ source }} />
        ) : (
          <FormattedMessage {...messages.emptyTitleUnnamed} />
        )}
      </Text>
      <Text size="small" tone="subtle">
        {source ? (
          <FormattedMessage {...messages.emptyDescription} values={{ source }} />
        ) : (
          <FormattedMessage {...messages.emptyDescriptionUnnamed} />
        )}
      </Text>
    </Box>
  );
}

/** The queries of the open string, in a panel over the corner of the editor. */
export function ContentEditorQueriesPanel({
  available,
  onCreate,
  onClose,
  children,
}: {
  /** False for a string that queries can't be linked to. */
  available: boolean;
  /** Left out for people who can't create queries. */
  onCreate?: () => void;
  onClose: () => void;
  /** The list of queries. */
  children: ReactNode;
}) {
  const intl = useIntl();

  return (
    <section className={QUERIES_PANEL_CLASSNAME} aria-label={intl.formatMessage(messages.title)}>
      <QueriesPanelHeader onCreate={available ? onCreate : undefined} onClose={onClose} />
      {available ? (
        <ScrollArea height="fill">
          <Box padding="2u">{children}</Box>
        </ScrollArea>
      ) : (
        <Box
          display="flex"
          minHeight="0"
          flexSize="grow"
          alignY="center"
          alignX="center"
          padding="2u"
        >
          <Box
            width="full"
            borderRadius="panel"
            border="standard"
            background="surface"
            paddingX="2u"
            paddingY="6u"
            textAlign="center"
          >
            <Text size="small" weight="medium" tone="content">
              <FormattedMessage {...messages.unavailable} />
            </Text>
          </Box>
        </Box>
      )}
    </section>
  );
}

function QueriesPanelHeader({ onCreate, onClose }: { onCreate?: () => void; onClose: () => void }) {
  const intl = useIntl();

  return (
    <Box
      tagName="header"
      display="flex"
      flexSize="fixed"
      minHeight="header"
      alignY="center"
      spacing="1u"
      border="bottom"
      paddingX="1.5u"
    >
      <Title
        tagName="h2"
        minWidth="0"
        flexSize="grow"
        lineClamp={1}
        typographyRole="card-title"
        tone="content"
      >
        <FormattedMessage {...messages.title} />
      </Title>
      {onCreate ? (
        <Button type="button" variant="ghost" size="sm" onClick={onCreate}>
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...messages.createIssue} />
        </Button>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={intl.formatMessage(messages.close)}
        onClick={onClose}
      >
        <XIcon className="size-3.5" />
      </Button>
    </Box>
  );
}
