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
import { createContext, use, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { viewOnlyFieldsMessages as messages } from "./view-only-fields.messages";
import { VisuallyHidden } from "./visually-hidden";

const ViewOnlyContext = createContext(false);

/**
 * Shows the fields inside as plain values, for people who may not change them: an `Input` as its
 * text, a `Select` as what is chosen, a `Switch` as "On" or "Off". Put a `LockedNote` above that
 * says why. Buttons stay as they are: put those that this person can't use in `EditOnly`.
 *
 * It works for `Input`, `Textarea`, `Select`, `Switch`, `Checkbox`, `DateInput`, `TimeInput`, `PropertyMenu` and
 * the fields of `OptionRow`. A `SearchField` inside still searches.
 */
export function ViewOnlyFields({
  when = true,
  children,
}: {
  /** Whether this person may only view the fields. */
  when?: boolean;
  children: ReactNode;
}) {
  return <ViewOnlyContext value={when}>{children}</ViewOnlyContext>;
}

/** For a field of its own: whether it stands inside `ViewOnlyFields`. */
export function useViewOnly() {
  return use(ViewOnlyContext);
}

/**
 * What only people who can change the fields need, such as a Save or a Remove button, or the box for
 * a secret. Inside `ViewOnlyFields` it is left out, because a faded button says nothing.
 */
export function EditOnly({ children }: { children: ReactNode }) {
  return useViewOnly() ? null : children;
}

/** What a field shows inside `ViewOnlyFields`: its value in dark text, or "Not set". */
export function ViewOnlyValue({
  id,
  label,
  icon,
  font = "sans",
  lines = "one",
  dir,
  children,
}: {
  id?: string;
  /** Names the value for screen readers, where no label is visible. */
  label?: string;
  icon?: ReactNode;
  font?: "sans" | "mono";
  /** `several` keeps the line breaks of a longer text. */
  lines?: "one" | "several";
  dir?: string;
  children?: ReactNode;
}) {
  const isEmpty = children === undefined || children === null || children === "";
  return (
    <span
      id={id}
      data-slot="view-only-value"
      className={cn(
        "inline-flex min-w-0 max-w-full items-start gap-1.5 text-start text-sm text-foreground",
        lines === "several" && "whitespace-pre-wrap",
        font === "mono" && "font-mono",
      )}
    >
      {label ? (
        <>
          <VisuallyHidden>{label}</VisuallyHidden>{" "}
        </>
      ) : null}
      {icon ? (
        <span
          aria-hidden
          className="flex h-5 w-3.5 shrink-0 items-center justify-center [&_svg:not([class*=size-])]:size-3.5"
        >
          {icon}
        </span>
      ) : null}
      {isEmpty ? (
        <span className="text-muted-foreground">
          <FormattedMessage {...messages.notSet} />
        </span>
      ) : (
        <span dir={dir} className="min-w-0 wrap-anywhere">
          {children}
        </span>
      )}
    </span>
  );
}
