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
import { CheckSquareIcon, SquareIcon, TagIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SelectionBarAction } from "@/components/ui/selection-bar";
import type {
  CustomField,
  CustomFieldValue,
} from "@/packages/custom-fields/defining-fields/custom-field";
import { FieldOptionDot, fieldTypes } from "@/packages/custom-fields/defining-fields/field-type";
import { fillingInFieldsMessages } from "@/packages/custom-fields/filling-in-fields/filling-in-fields.messages";

import { listingByFieldsMessages as messages } from "./listing-by-fields.messages";

/**
 * Gives every selected row the same value of a field. Only for one choice and yes or no: the same
 * text or number is rarely right for all, and several choices would replace what each row has.
 */
export function FieldSelectionAction({
  fields,
  onSet,
}: {
  fields: readonly CustomField[];
  onSet: (field: CustomField, value: CustomFieldValue) => void;
}) {
  const settable = fields.filter(
    (field) =>
      field.type === "checkbox" || (field.type === "single_select" && field.options.length),
  );
  if (settable.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<SelectionBarAction icon={<TagIcon />} opensMenu />}>
        <FormattedMessage {...messages.setField} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {settable.map((field) => {
          const FieldIcon = fieldTypes[field.type].icon;
          return (
            <DropdownMenuSub key={field.id}>
              <DropdownMenuSubTrigger>
                <FieldIcon />
                {field.name}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {field.type === "checkbox" ? (
                  <>
                    <DropdownMenuItem onClick={() => onSet(field, true)}>
                      <CheckSquareIcon />
                      <FormattedMessage {...fillingInFieldsMessages.yes} />
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onSet(field, false)}>
                      <SquareIcon />
                      <FormattedMessage {...fillingInFieldsMessages.no} />
                    </DropdownMenuItem>
                  </>
                ) : (
                  field.options.map((option) => (
                    <DropdownMenuItem key={option.id} onClick={() => onSet(field, option.id)}>
                      <FieldOptionDot field={field} optionId={option.id} />
                      {option.value}
                    </DropdownMenuItem>
                  ))
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => onSet(field, null)}>
                  <XIcon />
                  <FormattedMessage {...messages.clearValue} />
                </DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
