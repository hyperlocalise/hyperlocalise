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
import { FormattedMessage, useIntl } from "react-intl";

import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import type { HyperlabOtaDistribution, HyperlabVariantOta } from "./hyperlab-api";
import { hyperlabMessages as sharedMessages } from "./hyperlab.messages";

const NO_PACK = "none";

/** Which string distribution a version delivers. `current` keeps a revoked one in the list. */
export function HyperlabPackSelect({
  id,
  distributions,
  current,
  value,
  onChange,
  disabled,
}: {
  id: string;
  distributions: readonly HyperlabOtaDistribution[];
  current?: HyperlabVariantOta | null;
  value: string;
  onChange: (distributionId: string) => void;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const items = [
    { value: NO_PACK, label: intl.formatMessage(sharedMessages.variantOtaNone) },
    ...distributions.map((distribution) => ({
      value: distribution.id,
      label: `${distribution.name} · ${distribution.projectName} · ${distribution.branch}`,
    })),
  ];
  if (current && !items.some((item) => item.value === current.distributionId)) {
    items.push({ value: current.distributionId, label: `${current.name} · ${current.branch}` });
  }

  return (
    <Field>
      <FieldLabel htmlFor={id}>
        <FormattedMessage {...sharedMessages.variantOtaTitle} />
      </FieldLabel>
      {items.length === 1 ? (
        <FieldDescription>
          <FormattedMessage {...sharedMessages.variantOtaEmpty} />
        </FieldDescription>
      ) : (
        <Select
          value={value || NO_PACK}
          items={items}
          onValueChange={(next) => onChange(!next || next === NO_PACK ? "" : next)}
          disabled={disabled}
        >
          <SelectTrigger id={id} width="full" className="max-w-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value} label={item.label}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}
