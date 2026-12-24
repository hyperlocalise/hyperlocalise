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
import { CheckIcon } from "@phosphor-icons/react";
import type { MessageDescriptor } from "react-intl";
import { FormattedMessage } from "react-intl";
import { List } from "@/components/ui/list";

export function FeatureTeaserBenefits({ benefits }: { benefits: readonly MessageDescriptor[] }) {
  return (
    <List spacing="1u">
      {benefits.map((benefit) => (
        <li
          key={benefit.id}
          className="flex items-start gap-2 text-sm leading-6 text-muted-foreground"
        >
          <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" />
          <FormattedMessage {...benefit} />
        </li>
      ))}
    </List>
  );
}
