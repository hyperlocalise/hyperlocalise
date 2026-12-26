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
import { useId, type ComponentProps, type ReactNode } from "react";

import { Field, FieldLabel, FieldTitle, type FieldWidth } from "@/components/ui/field";
import { SelectTrigger } from "@/components/ui/select";

type FilterControlProps = {
  id: string;
  "aria-labelledby": string;
};

type FilterFieldProps = {
  label: string;
  width?: FieldWidth;
} & (
  | { children: ReactNode; renderControl?: never; controlId?: never; labelId?: never }
  | {
      children?: never;
      renderControl: (controlProps: FilterControlProps) => ReactNode;
      controlId?: string;
      labelId?: string;
    }
);

/** A filter with its label above it, for filter popovers and bars. */
export function FilterField({
  label,
  width,
  children,
  renderControl,
  controlId,
  labelId,
}: FilterFieldProps) {
  const id = useId();
  const fieldControlId = controlId ?? `${id}-control`;
  const fieldLabelId = labelId ?? `${id}-label`;

  return (
    <Field density="compact" width={width}>
      {renderControl ? (
        <>
          <FieldLabel id={fieldLabelId} htmlFor={fieldControlId} size="xsmall" tone="subtle">
            {label}
          </FieldLabel>
          {renderControl({ id: fieldControlId, "aria-labelledby": fieldLabelId })}
        </>
      ) : (
        <>
          <FieldTitle size="xsmall" tone="subtle">
            {label}
          </FieldTitle>
          {children}
        </>
      )}
    </Field>
  );
}

/** The trigger of a `Select` inside a `FilterField`. */
export function FilterSelectTrigger(props: ComponentProps<typeof SelectTrigger>) {
  return <SelectTrigger width="full" {...props} />;
}
