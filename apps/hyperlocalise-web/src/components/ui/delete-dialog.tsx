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
import * as React from "react";
import { CheckCircleIcon, TrashIcon, WarningIcon, type Icon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { ConfirmDialog, type ConfirmDialogProps } from "@/components/ui/confirm-dialog";
import { deleteDialogMessages as messages } from "@/components/ui/delete-dialog.messages";
import { Field, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ScrollArea } from "@/components/ui/scroll-area";

type DeleteDialogProps = Omit<
  ConfirmDialogProps,
  "cancelLabel" | "destructive" | "error" | "title" | "description"
> & {
  /** The question, with the name of what goes: "Delete Product terminology?". */
  title: React.ReactNode;
  /** What goes with it, with numbers, and what stays: "Its 240 concepts are deleted too". */
  description: React.ReactNode;
  /**
   * Shown under the description, beside an amber icon. It says "You can't undo this." unless something more exact
   * is true, such as "To connect again, you need the API key".
   */
  warning?: React.ReactNode;
  /**
   * The name people have to type first. Only for a whole project, translation memory or glossary,
   * which holds months of work of many people.
   */
  typeName?: string;
};

/** Phones and Macs type curly quotes, and a name can hold spaces that look like one. */
function asTyped(name: string) {
  return name
    .normalize("NFC")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/** Upper and lower case count, so that "website" doesn't delete "Website". */
function isTypedName(typed: string, name: string) {
  return asTyped(typed) !== "" && asTyped(typed) === asTyped(name);
}

/**
 * Asks before something is deleted or removed for good. If it can come back, don't ask: do it, and
 * offer Undo where it was. What it affects, such as the projects that use it, goes in `children`
 * as a `DeleteDialogAffected`.
 */
function DeleteDialog({
  open: openProp,
  onOpenChange,
  description,
  warning,
  typeName,
  icon = TrashIcon,
  confirmDisabled = false,
  children,
  onConfirm,
  ...props
}: DeleteDialogProps) {
  const [openState, setOpenState] = React.useState(false);
  const open = openProp ?? openState;
  const [wasOpen, setWasOpen] = React.useState(open);
  const [typed, setTyped] = React.useState("");
  if (open !== wasOpen) {
    setWasOpen(open);
    // On opening, because the dialog still shows the name while it fades out.
    if (open) setTyped("");
  }

  const matches = typeName === undefined || isTypedName(typed, typeName);
  const disabled = confirmDisabled || !matches;

  return (
    <ConfirmDialog
      {...props}
      open={open}
      onOpenChange={(next) => {
        setOpenState(next);
        onOpenChange?.(next);
      }}
      // Read out together when the dialog opens, so the warning is part of the description.
      description={
        <>
          <span>{description}</span>{" "}
          <span className="mt-2 flex items-start justify-center gap-2 font-medium text-foreground sm:justify-start">
            <WarningIcon weight="fill" className="mt-1 size-4 shrink-0 text-warning" aria-hidden />
            <span className="min-w-0">
              {warning ?? <FormattedMessage {...messages.permanent} />}
            </span>
          </span>
        </>
      }
      icon={icon}
      destructive
      cancelLabel={<FormattedMessage {...messages.cancel} />}
      confirmDisabled={disabled}
      onConfirm={onConfirm}
    >
      {children}
      {typeName === undefined ? null : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (open && !disabled && !props.pending) onConfirm();
          }}
        >
          <Field density="compact">
            <FieldLabel>
              {/* In one element, because the label lays out its children in a row. */}
              <span className="min-w-0 font-normal wrap-anywhere">
                <FormattedMessage
                  {...messages.typeName}
                  values={{
                    thing: typeName,
                    name: (chunks) => (
                      <bdi className="font-semibold whitespace-pre-wrap select-text">{chunks}</bdi>
                    ),
                  }}
                />
              </span>
            </FieldLabel>
            <InputGroup disabled={props.pending}>
              <InputGroupInput
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                dir="auto"
                lang=""
                value={typed}
                disabled={props.pending}
                onChange={(event) => setTyped(event.target.value)}
              />
              {matches ? (
                <InputGroupAddon align="inline-end">
                  <CheckCircleIcon weight="fill" className="text-success" aria-hidden />
                </InputGroupAddon>
              ) : null}
            </InputGroup>
          </Field>
        </form>
      )}
    </ConfirmDialog>
  );
}

/**
 * Who or what notices that it is gone, in a `DeleteDialog`: a title with the count, then each one
 * with its icon. A long list scrolls.
 */
function DeleteDialogAffected({
  title,
  items,
  icon: Icon,
  note,
}: {
  /** With the count: "12 projects stop getting matches from it". */
  title: React.ReactNode;
  items: readonly { id: string; name: React.ReactNode }[];
  /** What kind of thing the items are, such as `ProjectsIcon`. */
  icon?: Icon;
  /** What stays as it is. */
  note?: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-border p-3 text-sm">
      <p className="font-medium text-pretty text-foreground">{title}</p>
      {items.length === 0 ? null : (
        <ScrollArea maxHeight="xsmall" overscroll="contain">
          <ul role="list" className="flex list-none flex-col gap-1.5">
            {items.map((item) => (
              <li key={item.id} className="flex min-w-0 items-start gap-2">
                {Icon ? (
                  <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                ) : null}
                <span className="min-w-0 wrap-anywhere">{item.name}</span>
              </li>
            ))}
          </ul>
        </ScrollArea>
      )}
      {note ? <p className="text-pretty text-muted-foreground">{note}</p> : null}
    </div>
  );
}

export { DeleteDialog, DeleteDialogAffected };
