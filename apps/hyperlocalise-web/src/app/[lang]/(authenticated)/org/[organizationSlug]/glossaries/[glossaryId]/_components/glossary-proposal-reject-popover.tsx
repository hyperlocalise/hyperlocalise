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
import { useId, useState, type ReactElement } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Row } from "@/components/ui/layout/row";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import type { GlossaryRejectReason } from "@/lib/go-svc/go-svc-client.types";

import { glossaryProposalsMessages as messages } from "./glossary-proposals.messages";

export type GlossaryRejection = { reasonCode?: GlossaryRejectReason; note?: string };

const NOTE_MAX_LENGTH = 500;

const REASONS: { code: GlossaryRejectReason; message: MessageDescriptor }[] = [
  { code: "already_in_glossary", message: messages.reasonAlready },
  { code: "wrong_meaning", message: messages.reasonMeaning },
  { code: "style_guide_conflict", message: messages.reasonStyle },
];

/** Asks why before rejecting one or more proposed terms. */
export function GlossaryProposalRejectPopover({
  count,
  disabled,
  trigger,
  onReject,
}: {
  count: number;
  disabled?: boolean;
  trigger: ReactElement;
  onReject: (rejection: GlossaryRejection) => void;
}) {
  const intl = useIntl();
  const noteId = useId();
  const [open, setOpen] = useState(false);
  const [reasonCode, setReasonCode] = useState<GlossaryRejectReason | null>(null);
  const [note, setNote] = useState("");

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setReasonCode(null);
          setNote("");
        }
      }}
    >
      <PopoverTrigger disabled={disabled} render={trigger}>
        {null}
      </PopoverTrigger>
      <PopoverContent align="end" width="lg">
        <PopoverHeader>
          <PopoverTitle>
            <FormattedMessage {...messages.rejectTitle} values={{ count }} />
          </PopoverTitle>
          <PopoverDescription>
            <FormattedMessage {...messages.rejectDescription} />
          </PopoverDescription>
        </PopoverHeader>
        <Row
          role="group"
          aria-label={intl.formatMessage(messages.rejectReasons)}
          spacing="0.75u"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          {REASONS.map(({ code, message }) => (
            <Button
              key={code}
              type="button"
              variant="pill"
              size="sm"
              aria-pressed={reasonCode === code}
              onClick={() => setReasonCode(reasonCode === code ? null : code)}
            >
              <FormattedMessage {...message} />
            </Button>
          ))}
        </Row>
        <Field className="gap-1.5">
          <FieldLabel htmlFor={noteId}>
            <FormattedMessage {...messages.rejectNote} />
          </FieldLabel>
          <Textarea
            id={noteId}
            rows={2}
            maxLength={NOTE_MAX_LENGTH}
            value={note}
            placeholder={intl.formatMessage(messages.rejectNotePlaceholder)}
            onChange={(event) => setNote(event.currentTarget.value)}
          />
        </Field>
        <Row spacing="1u" alignX="end" width="auto">
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => {
              setOpen(false);
              onReject({
                ...(reasonCode ? { reasonCode } : {}),
                ...(note.trim() ? { note: note.trim() } : {}),
              });
            }}
          >
            <FormattedMessage {...messages.reject} />
          </Button>
        </Row>
      </PopoverContent>
    </Popover>
  );
}
