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
import { ArrowUUpLeftIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useEffect, useRef, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Meter } from "@/components/ui/meter";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { StatusMark } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { contentLang } from "@/lib/i18n/content-language";
import { cn } from "@/lib/primitives/cn";

import { MessageText } from "@/packages/strings/showing-messages/message-text";

import { KEEP_ALL, type DifferingText } from "./differing-texts";
import { useChoosingStore } from "./store/choosing-store-context";
import { textListMessages as messages } from "./text-list.messages";

const TextItem = observer(function TextItem({
  text,
  isCurrent,
  showsLanguage,
}: {
  text: DifferingText;
  isCurrent: boolean;
  showsLanguage: boolean;
}) {
  const intl = useIntl();
  const store = useChoosingStore();
  const choice = store.choiceFor(text.id);
  const kept = text.translations.find(({ entry }) => entry.id === choice)?.entry;
  const count = text.translations.length;
  return (
    <button
      type="button"
      aria-current={isCurrent || undefined}
      onClick={(event) => store.open(text.id, event.detail > 0)}
      className={cn(
        "flex w-full items-start gap-2 rounded-lg px-2 py-2 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        isCurrent ? "bg-primary-muted" : "hover:bg-accent-muted",
      )}
    >
      <StatusMark
        status={choice ? "done" : "queued"}
        label={intl.formatMessage(choice ? messages.isDecided : messages.isOpen)}
      />
      <Box tagName="span" display="flex" flexDirection="column" minWidth="0" flexSize="fill">
        <Text
          tagName="span"
          size="small"
          weight="medium"
          lineClamp={1}
          lang={contentLang(text.sourceLocale)}
          dir="auto"
        >
          <MessageText text={text.sourceText} />
        </Text>
        <Row tagName="span" spacing="1u" alignY="center" textSize="xsmall">
          {showsLanguage ? <Language locale={text.targetLocale} show="code" /> : null}
          <Text
            tagName="span"
            size="inherit"
            tone="subtle"
            lineClamp={1}
            lang={kept ? contentLang(text.targetLocale) : undefined}
            dir={kept ? "auto" : undefined}
          >
            {kept ? (
              <MessageText text={kept.targetText} />
            ) : (
              <FormattedMessage
                {...(choice === KEEP_ALL ? messages.keptAll : messages.translations)}
                values={{ count }}
              />
            )}
          </Text>
        </Row>
      </Box>
    </button>
  );
});

/** Every text, what was chosen for it, and Undo. */
export const TextList = observer(function TextList({
  texts,
  total,
  currentId,
  showsLanguage,
  onUndo,
  end,
}: {
  texts: readonly DifferingText[];
  /** How many texts there are, also the ones that did not load yet. */
  total: number;
  currentId: string | undefined;
  showsLanguage: boolean;
  onUndo: (byPointer: boolean) => void;
  /** Below the last text, such as a spinner. */
  end?: ReactNode;
}) {
  const intl = useIntl();
  const store = useChoosingStore();
  const done = store.decidedCount;
  const drafts = store.archivedDrafts;

  // Only the list scrolls to the text, never the page around it.
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = listRef.current?.querySelector<HTMLElement>("[aria-current=true]");
    const viewport = row?.closest<HTMLElement>("[data-slot='scroll-area-viewport']");
    if (!row || !viewport) return;
    const [rowBox, box] = [row.getBoundingClientRect(), viewport.getBoundingClientRect()];
    const room = rowBox.height;
    if (rowBox.bottom + room > box.bottom) viewport.scrollTop += rowBox.bottom + room - box.bottom;
    else if (rowBox.top - room < box.top) viewport.scrollTop -= box.top - rowBox.top + room;
  }, [currentId]);

  return (
    <Rows spacing="1.5u">
      <Row spacing="1u" alignX="spaceBetween" alignY="center">
        <Text size="small" weight="medium" numeric="tabular">
          <FormattedMessage {...messages.decided} values={{ done, total }} />
        </Text>
        <Button
          size="sm"
          variant="quiet"
          disabled={store.steps.length === 0}
          pending={store.isMovingDrafts}
          onClick={(event) => onUndo(event.detail > 0)}
        >
          <ArrowUUpLeftIcon />
          <FormattedMessage {...messages.undo} />
          <Shortcut keys="z" hideBelow="small" />
        </Button>
      </Row>
      <Meter value={done} max={total} tone="positive" animated={false} />
      {drafts > 0 ? (
        <Row spacing="1u" alignY="center" width="auto">
          <StatusMark status="done" />
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.draftsArchived} values={{ count: drafts }} />
          </Text>
        </Row>
      ) : null}
      {texts.length > 0 ? (
        // On a phone one text shows at a time, and Undo goes back.
        <Box ref={listRef} hideBelow="large">
          <List spacing="0.5u" maxHeight="screen" aria-label={intl.formatMessage(messages.list)}>
            {texts.map((text) => (
              <ListItem key={text.id}>
                <TextItem
                  text={text}
                  isCurrent={text.id === currentId}
                  showsLanguage={showsLanguage}
                />
              </ListItem>
            ))}
            {end ? <ListItem>{end}</ListItem> : null}
          </List>
        </Box>
      ) : null}
    </Rows>
  );
});
