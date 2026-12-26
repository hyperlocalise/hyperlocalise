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
import { CheckSquareIcon, SquareIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { NoValue } from "@/components/ui/no-value";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import {
  chosenOptions,
  isEmptyValue,
  type CustomField,
  type CustomFieldValue,
} from "@/packages/custom-fields/defining-fields/custom-field";
import { FieldOptionDot } from "@/packages/custom-fields/defining-fields/field-type";

import { fieldText } from "./field-text";

/** The color of the one choice, or a ticked or empty box. */
export function FieldValueIcon({
  field,
  value,
}: {
  field: CustomField;
  value: CustomFieldValue | undefined;
}) {
  if (field.type === "single_select") {
    const [first] = chosenOptions(field, value);
    return first ? <FieldOptionDot field={field} optionId={first.id} /> : null;
  }
  if (field.type !== "checkbox") return null;
  return value ? <CheckSquareIcon weight="fill" className="text-primary" /> : <SquareIcon />;
}

/** Words of people in one line, cut off at the end of their own direction. */
export function CutValue({ children }: { children: string }) {
  return (
    <Row tagName="span" spacing="0" minWidth="0">
      <Text tagName="span" size="inherit" minWidth="0" lineClamp={1} dir="auto" lang="">
        {children}
      </Text>
    </Row>
  );
}

/** The value of a field, to read. A link opens its page. */
export function FieldValue({
  field,
  value,
  oneLine = false,
}: {
  field: CustomField;
  value: CustomFieldValue | undefined;
  /** Cuts a long value off, and shows all of it in a tooltip. */
  oneLine?: boolean;
}) {
  const intl = useIntl();
  const text = fieldText(field, value, intl);
  if (isEmptyValue(value) || !text) return <NoValue />;
  if (field.type === "url") {
    return (
      <Tooltip whenTruncated>
        <TooltipTrigger
          render={
            <a
              href={String(value)}
              target="_blank"
              rel="noopener noreferrer"
              dir="ltr"
              className="block min-w-0 truncate rounded-xs text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              {text}
            </a>
          }
        />
        <TooltipContent>{String(value)}</TooltipContent>
      </Tooltip>
    );
  }
  const words = (
    <Text
      tagName="span"
      size="inherit"
      minWidth="0"
      breakBehavior="anywhere"
      lineClamp={oneLine ? 1 : undefined}
      numeric={field.type === "number" ? "tabular" : undefined}
      dir="auto"
      lang=""
    >
      {text}
    </Text>
  );
  return (
    <Row
      tagName="span"
      spacing="1u"
      alignY={oneLine ? "center" : "start"}
      width="auto"
      minWidth="0"
    >
      {field.type === "single_select" || field.type === "checkbox" ? (
        <Row tagName="span" spacing="0" alignY="center" width="auto">
          {/* As high as a line, so the icon stands beside the first one. */}
          <Text tagName="span" size="inherit" aria-hidden>
            {"\u200b"}
          </Text>
          <FieldValueIcon field={field} value={value} />
        </Row>
      ) : null}
      {oneLine ? (
        <Tooltip whenTruncated>
          <TooltipTrigger render={words} />
          <TooltipContent>{text}</TooltipContent>
        </Tooltip>
      ) : (
        words
      )}
    </Row>
  );
}
