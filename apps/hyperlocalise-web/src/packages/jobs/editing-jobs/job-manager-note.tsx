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
import { useState, type FocusEvent, type KeyboardEvent } from "react";
import { PencilSimpleIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { ExpandableContent } from "@/components/ui/expandable-content";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { PersonAvatar, type Person } from "@/components/ui/person-avatar";
import { RelativeTime } from "@/components/ui/relative-time";
import { Textarea } from "@/components/ui/textarea";
import { Text, Title } from "@/components/ui/typography";

import { jobManagerNoteMessages as messages } from "./job-manager-note.messages";
import { JobReadersLabel } from "./job-readers-label";

export type ManagerNote = {
  /** Empty when the job has no note. */
  text: string;
  /** Goes up with each save. A save names the version its writer read. */
  version: number;
  updatedAt: string | null;
  /** Null when nobody wrote one yet, and when the person has left. */
  updatedBy: Person | null;
};

/**
 * What managers tell each other about a job, such as its budget or the real deadline. Render it
 * for managers only: everyone else must not learn that there is one.
 */
export function JobManagerNote({
  note,
  maxLength,
  onSave,
}: {
  note: ManagerNote;
  maxLength: number;
  /**
   * Saves the text over `baseVersion`. An empty text removes the note. Answers "changed" when
   * another manager saved meanwhile; `note` is theirs by then.
   */
  onSave: (text: string, baseVersion: number) => Promise<"saved" | "changed">;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const failure = useFailureNotice();
  const [editing, setEditing] = useState<{ draft: string; base: ManagerNote } | null>(null);
  const [saving, setSaving] = useState(false);
  // The button that opened the text box is a new one after it closes, and takes the focus back.
  const [returnFocus, setReturnFocus] = useState(false);

  // Nothing typed yet, so there is nothing to choose between: go on from the new text.
  if (editing && editing.base.version !== note.version && editing.draft === editing.base.text) {
    setEditing({ draft: note.text, base: note });
  }

  const text = editing?.draft.trim() ?? "";
  const unchanged = text === note.text;
  const tooLong = text.length > maxLength;
  // Saved by another manager since this person started. They read it before they replace it.
  const changedMeanwhile = editing !== null && !saving && editing.base.version !== note.version;

  const open = () => {
    failure.clear();
    setEditing({ draft: note.text, base: note });
  };
  const close = () => {
    failure.clear();
    setReturnFocus(true);
    setEditing(null);
  };
  const save = async () => {
    if (saving || tooLong) return;
    if (unchanged) return close();
    failure.clear();
    setSaving(true);
    try {
      const result = await onSave(text, changedMeanwhile ? note.version : editing!.base.version);
      if (result === "changed") return;
      close();
      done.show(intl.formatMessage(text ? doneMarkMessages.saved : doneMarkMessages.removed));
    } catch (error) {
      failure.show(intl.formatMessage(messages.saveFailed), error);
    } finally {
      setSaving(false);
    }
  };

  if (!editing && !note.text) {
    return (
      <Row spacing="1u" alignY="center">
        <Button
          type="button"
          size="sm"
          variant="quiet"
          width="content"
          flushStart
          autoFocus={returnFocus}
          onClick={open}
        >
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...messages.add} />
        </Button>
        {done.markAt()}
      </Row>
    );
  }

  return (
    <Box
      tagName="section"
      aria-label={intl.formatMessage(messages.heading)}
      display="flex"
      flexDirection="column"
      spacing="1u"
      borderRadius="medium"
      background="muted"
      padding="2u"
    >
      <Row spacing="1u" alignY="center" alignX="spaceBetween" wrap="wrap">
        <Title tagName="h2" typographyRole="card-title">
          <FormattedMessage {...messages.heading} />
        </Title>
        {/* The mark takes the label's place. Beside it, the row would wrap and the note would jump. */}
        {done.markAt() ?? (
          <JobReadersLabel>
            <FormattedMessage {...messages.readers} />
          </JobReadersLabel>
        )}
      </Row>
      {editing ? (
        <Rows spacing="1.5u">
          <Textarea
            autoFocus
            aria-label={intl.formatMessage(messages.heading)}
            placeholder={intl.formatMessage(messages.placeholder)}
            value={editing.draft}
            aria-invalid={tooLong}
            // Not `disabled`, which dims the text for a moment and loses the cursor.
            readOnly={saving}
            minHeight="medium"
            onFocus={putCursorAtEnd}
            onChange={(event) => setEditing({ ...editing, draft: event.target.value })}
            onKeyDown={(event: KeyboardEvent) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                // A key held down must not replace another manager's text before it is read.
                if (!event.repeat) void save();
              } else if (event.key === "Escape" && unchanged) {
                // Only when nothing is lost. Cancel leaves with changes too.
                event.preventDefault();
                event.stopPropagation();
                close();
              }
            }}
          />
          {tooLong ? (
            <Text size="small" tone="critical" role="alert">
              <FormattedMessage {...messages.tooLong} values={{ max: maxLength }} />
            </Text>
          ) : null}
          {changedMeanwhile ? (
            // It comes unasked while someone types. Opening and closing the text box stays instant.
            <Box entrance="fade">
              <ChangedMeanwhile note={note} />
            </Box>
          ) : null}
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            <Button
              type="button"
              size="sm"
              pending={saving}
              pendingLabel={<FormattedMessage {...messages.saving} />}
              disabled={unchanged || tooLong}
              onClick={() => void save()}
            >
              <FormattedMessage {...(changedMeanwhile ? messages.replace : messages.save)} />
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={close}>
              <FormattedMessage {...messages.cancel} />
            </Button>
          </Row>
          {failure.notice}
        </Rows>
      ) : (
        <Rows spacing="1.5u">
          <ExpandableContent>
            <NoteText>{note.text}</NoteText>
          </ExpandableContent>
          <Row spacing="1u" alignY="center" alignX="spaceBetween">
            {note.updatedAt ? <Writer person={note.updatedBy} at={note.updatedAt} /> : <Box />}
            <Button type="button" size="sm" variant="quiet" autoFocus={returnFocus} onClick={open}>
              <PencilSimpleIcon data-icon="inline-start" />
              <FormattedMessage {...messages.edit} />
            </Button>
          </Row>
        </Rows>
      )}
    </Box>
  );
}

/** What another manager saved while this person was writing, so that they can bring it together. */
function ChangedMeanwhile({ note }: { note: ManagerNote }) {
  return (
    <Alert intent="warning" size="compact" announce="polite">
      <Box minWidth="0" display="flex" flexDirection="column" spacing="1u">
        <Text size="small" weight="medium" breakBehavior="anywhere">
          {!note.text ? (
            <FormattedMessage {...messages.removedMeanwhile} />
          ) : note.updatedBy ? (
            <FormattedMessage {...messages.changed} values={{ name: note.updatedBy.name }} />
          ) : (
            <FormattedMessage {...messages.changedBySomeone} />
          )}
        </Text>
        {note.text ? (
          <ExpandableContent>
            <NoteText>{note.text}</NoteText>
          </ExpandableContent>
        ) : null}
      </Box>
    </Alert>
  );
}

/** People write it in their own language, so no language is claimed for it. */
function NoteText({ children }: { children: string }) {
  return (
    <Text size="small" preserveWhitespace breakBehavior="anywhere" lang="" dir="auto">
      {children}
    </Text>
  );
}

function Writer({ person, at }: { person: Person | null; at: string }) {
  return (
    <Row spacing="1u" alignY="center" width="auto" minWidth="0">
      {person ? <PersonAvatar {...person} /> : null}
      <Text tagName="span" size="xsmall" tone="subtle" breakBehavior="anywhere">
        {person ? (
          <FormattedMessage
            {...messages.writer}
            values={{ name: person.name, when: <RelativeTime inSentence value={at} /> }}
          />
        ) : (
          <RelativeTime value={at} />
        )}
      </Text>
    </Row>
  );
}

function putCursorAtEnd(event: FocusEvent<HTMLTextAreaElement>) {
  const end = event.currentTarget.value.length;
  event.currentTarget.setSelectionRange(end, end);
}
