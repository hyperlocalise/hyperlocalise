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
import { useState, type ReactNode } from "react";
import { ListBulletsIcon, PlusIcon } from "@phosphor-icons/react";

import { FormDialog, FormDialogTextFrame } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

/** Adds things that are typed or pasted, one on each line, such as keywords or competitors. */
export function AddLinesDialog({
  open,
  title,
  description,
  label,
  placeholder,
  submitLabel,
  required,
  countLabel,
  pending = false,
  failure,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  title: string;
  description: string;
  label: string;
  placeholder: string;
  submitLabel: string;
  /** What to enter, such as "Enter at least one keyword." */
  required: string;
  /** Says beside the button how many there are, such as "12 keywords". */
  countLabel: (count: number) => string;
  pending?: boolean;
  /** Says why nothing was added. The dialog stays open. */
  failure?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSubmit: (value: string) => void | boolean | Promise<void | boolean>;
}) {
  const [value, setValue] = useState("");
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setValue("");
  }
  const count = new Set(
    value
      .split("\n")
      .map((line) => line.trim().toLowerCase())
      .filter(Boolean),
  ).size;

  async function submit() {
    const result = await onSubmit(value);
    if (result !== false) {
      onOpenChange(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      showDescription
      failure={failure}
      note={count > 0 ? countLabel(count) : null}
      submitIcon={<PlusIcon data-icon="inline-start" />}
      submitLabel={submitLabel}
      pending={pending}
      onSubmit={() => void submit()}
    >
      <FormDialogTextFrame
        heading={
          <Row spacing="0.5u" alignY="center" width="auto" constrainChildren={false}>
            <Box paddingStart="1u">
              <ListBulletsIcon aria-hidden className="size-4 text-muted-foreground" />
            </Box>
            <Text tagName="span" size="small" weight="medium">
              {label}
            </Text>
          </Row>
        }
        autoFocus
        label={label}
        placeholder={placeholder}
        value={value}
        required={required}
        disabled={pending}
        onValueChange={setValue}
      />
    </FormDialog>
  );
}
