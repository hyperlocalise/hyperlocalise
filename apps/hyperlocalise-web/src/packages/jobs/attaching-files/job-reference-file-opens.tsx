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
import { CaretDownIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { PersonAvatar } from "@/components/ui/person-avatar";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { RelativeTime } from "@/components/ui/relative-time";
import { Section } from "@/components/ui/section";
import { Text } from "@/components/ui/typography";

import { jobReferenceFileOpensMessages as messages } from "./job-reference-file-opens.messages";

export type JobReferenceFileOpen = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  /** They have the job or a step linked to it. */
  onJob: boolean;
  /** When they first read or downloaded the file. Null when they haven't. */
  openedAt: string | null;
};

/**
 * How many of the people on a job have opened a reference file, and on click who has and who
 * hasn't. Render it only for people who may manage the job.
 */
export function JobReferenceFileOpens({
  filename,
  opens,
}: {
  filename: string;
  opens: readonly JobReferenceFileOpen[];
}) {
  const waiting = opens.filter(({ openedAt }) => openedAt === null);
  const opened = opens.filter(({ onJob, openedAt }) => onJob && openedAt !== null);
  const others = opens.filter(({ onJob, openedAt }) => !onJob && openedAt !== null);
  const onJob = waiting.length + opened.length;

  if (opens.length === 0) return <FormattedMessage {...messages.nobody} />;

  return (
    <Popover>
      <PopoverTrigger
        render={<Button type="button" variant="link" size="xs" tone="muted" weight="regular" />}
      >
        {opened.length + others.length === 0 ? (
          <FormattedMessage {...messages.nobody} />
        ) : onJob === 0 ? (
          <FormattedMessage {...messages.openedByOthers} values={{ count: others.length }} />
        ) : waiting.length === 0 ? (
          <FormattedMessage {...messages.everyone} />
        ) : (
          <FormattedMessage
            {...messages.openedBy}
            values={{ opened: opened.length, total: onJob }}
          />
        )}
        <CaretDownIcon data-icon="inline-end" />
      </PopoverTrigger>
      <PopoverContent align="start" width="lg" overflow="auto">
        <Rows spacing="0.5u">
          <PopoverTitle>
            <FormattedMessage {...messages.title} values={{ name: filename }} />
          </PopoverTitle>
          <PopoverDescription>
            <FormattedMessage {...messages.description} />
          </PopoverDescription>
        </Rows>
        <People title={<FormattedMessage {...messages.waiting} />} people={waiting} />
        <People title={<FormattedMessage {...messages.opened} />} people={opened} />
        <People title={<FormattedMessage {...messages.others} />} people={others} />
      </PopoverContent>
    </Popover>
  );
}

function People({ title, people }: { title: ReactNode; people: readonly JobReferenceFileOpen[] }) {
  if (people.length === 0) return null;
  return (
    <Section level="group" title={title}>
      <List spacing="1u">
        {people.map(({ userId, name, avatarUrl, openedAt }) => (
          <ListItem key={userId}>
            <Row spacing="1u" alignY="center">
              <PersonAvatar userId={userId} name={name} avatarUrl={avatarUrl} size="xs" />
              <Text size="small" breakBehavior="word">
                {name}
              </Text>
              {openedAt ? (
                <Text tagName="span" size="xsmall" tone="subtle">
                  <RelativeTime value={openedAt} />
                </Text>
              ) : null}
            </Row>
          </ListItem>
        ))}
      </List>
    </Section>
  );
}
