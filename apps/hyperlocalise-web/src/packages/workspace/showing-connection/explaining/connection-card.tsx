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
import { ArrowSquareOutIcon, CheckIcon, HourglassIcon } from "@phosphor-icons/react";
import { useEffect, useState, type ReactNode } from "react";
import { useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { EmptyScene, type EmptySceneName } from "@/components/ui/empty-scene";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { PopoverTitle } from "@/components/ui/popover";
import { Text } from "@/components/ui/typography";

import type { ConnectionState } from "../connection-store";
import { connectionCardMessages as messages } from "../showing-connection.messages";
import { formatTimeOfDay } from "@/lib/time-zone/format-timestamp";

/** What this browser keeps on the open page until it can be sent. */
export type KeptWork = { strings: boolean; queries: boolean };

type Content = {
  scene?: EmptySceneName;
  title: MessageDescriptor;
  body: ReactNode;
};

function describe(state: ConnectionState, keeps: KeptWork, intl: IntlShape): Content {
  switch (state.kind) {
    case "offline":
    case "outage": {
      const isOffline = state.kind === "offline";
      const { kept, inTab } = state;
      const parts: string[] = [];
      if (kept > 0) {
        parts.push(
          intl.formatMessage(isOffline ? messages.keptOffline : messages.keptOutage, {
            count: kept,
          }),
        );
      }
      if (inTab > 0) parts.push(intl.formatMessage(messages.inTab, { count: inTab }));
      const keepsAny = keeps.strings || keeps.queries;
      if (parts.length === 0) {
        parts.push(intl.formatMessage(keepsAny ? messages.willKeep : messages.wontKeep));
      }
      let title = isOffline ? messages.offlineTitle : messages.outageTitle;
      if (inTab > 0) title = isOffline ? messages.offlineKeepTab : messages.outageKeepTab;
      else if (isOffline && keeps.strings) {
        title = messages.offlineKeepTranslating;
      }
      return { scene: state.kind, title, body: parts.join(" ") };
    }
    case "slow":
      return {
        title: messages.slowTitle,
        body: intl.formatMessage(messages.slowBody, { count: state.kept }),
      };
    case "paused":
      return {
        title: messages.pausedTitle,
        body: state.kept
          ? intl.formatMessage(messages.pausedKept, { count: state.kept })
          : intl.formatMessage(messages.pausedBody),
      };
    case "back": {
      const { sending, sent, refused } = state;
      if (sending > 0) {
        return {
          title: messages.backTitle,
          body: intl.formatMessage(messages.backSendingBody, { count: sending }),
        };
      }
      if (refused > 0) {
        return {
          title: messages.backTitle,
          body: intl.formatMessage(messages.backRefusedBody, { count: refused }),
        };
      }
      return sent > 0
        ? {
            scene: "back",
            title: messages.backSentTitle,
            body: intl.formatMessage(messages.backSentBody, { count: sent }),
          }
        : {
            scene: "back",
            title: messages.backTitle,
            body: intl.formatMessage(messages.backBody),
          };
    }
  }
}

function works({ strings, queries }: KeptWork): MessageDescriptor[] {
  return [
    ...(strings ? [messages.worksTranslate] : []),
    ...(queries ? [messages.worksQueries] : []),
    ...(strings ? [] : [messages.worksRead]),
  ];
}

function waits({ strings, queries }: KeptWork): MessageDescriptor[] {
  if (strings) return [messages.waitsHelp, messages.waitsFiles];
  return [...(queries ? [] : [messages.waitsSaving]), messages.waitsPages, messages.waitsHelp];
}

/** What is wrong, whether the person's work is safe, and what they can do meanwhile. */
export function ConnectionCard({
  state,
  keeps,
  statusPageUrl,
  onTryAgain,
}: {
  state: ConnectionState;
  keeps: KeptWork;
  statusPageUrl: string;
  onTryAgain: () => void;
}) {
  const intl = useIntl();
  const { scene, title, body } = describe(state, keeps, intl);
  const isLost = state.kind === "offline" || state.kind === "outage";

  return (
    <>
      {scene ? (
        <Box display="flex" alignX="center" background="muted" borderRadius="medium" paddingY="1u">
          <EmptyScene scene={scene} size="small" />
        </Box>
      ) : null}
      <Rows spacing="0.5u">
        <PopoverTitle>{intl.formatMessage(title)}</PopoverTitle>
        <Text size="inherit" wrapStyle="pretty">
          {body}
        </Text>
      </Rows>
      {isLost ? (
        <>
          <Lines
            title={messages.worksTitle}
            lines={works(keeps)}
            icon={
              <Text tagName="span" tone="positive" size="inherit">
                <CheckIcon className="size-4" weight="bold" aria-hidden />
              </Text>
            }
          />
          <Lines
            title={messages.waitsTitle}
            lines={waits(keeps)}
            icon={
              <Text tagName="span" tone="warn" size="inherit">
                <HourglassIcon className="size-4" aria-hidden />
              </Text>
            }
          />
          <Box border="top" paddingTop="1.5u">
            <Row alignY="center" alignX="spaceBetween" spacing="1u">
              <Text size="xsmall" tone="subtle" numeric="tabular">
                {state.kind === "offline" ? (
                  intl.formatMessage(messages.since, { time: formatTimeOfDay(state.since, intl) })
                ) : (
                  <NextTry at={state.nextTryAt} />
                )}
              </Text>
              <Row spacing="0.5u" width="auto">
                {state.kind === "outage" ? <StatusPageLink href={statusPageUrl} /> : null}
                <Button type="button" variant="outline" size="sm" onClick={onTryAgain}>
                  {intl.formatMessage(messages.tryAgain)}
                </Button>
              </Row>
            </Row>
          </Box>
        </>
      ) : null}
      {state.kind === "paused" ? (
        <Text size="xsmall" tone="subtle">
          {intl.formatMessage(messages.pausedMeta)}
        </Text>
      ) : null}
    </>
  );
}

export function StatusPageLink({ href }: { href: string }) {
  const intl = useIntl();
  return (
    <Button
      variant="ghost"
      size="sm"
      render={
        <a href={href} target="_blank" rel="noreferrer noopener">
          {intl.formatMessage(messages.statusPage)}
          <ArrowSquareOutIcon data-icon="inline-end" aria-hidden />
        </a>
      }
    />
  );
}

function NextTry({ at }: { at: number | null }) {
  const intl = useIntl();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [at]);
  if (at === null) return intl.formatMessage(messages.trying);
  return intl.formatMessage(messages.nextTry, {
    seconds: Math.max(1, Math.ceil((at - now) / 1_000)),
  });
}

function Lines({
  title,
  lines,
  icon,
}: {
  title: MessageDescriptor;
  lines: readonly MessageDescriptor[];
  icon: ReactNode;
}) {
  const intl = useIntl();
  return (
    <Rows spacing="0.5u">
      <Text size="xsmall" weight="medium" tone="subtle">
        {intl.formatMessage(title)}
      </Text>
      <List spacing="0.5u">
        {lines.map((line) => (
          <ListItem key={line.id}>
            <Row spacing="1u" alignY="center">
              {icon}
              {intl.formatMessage(line)}
            </Row>
          </ListItem>
        ))}
      </List>
    </Rows>
  );
}
