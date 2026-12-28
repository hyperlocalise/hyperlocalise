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
"use client";
import { FormattedMessage } from "react-intl";

import { optionalMarkMessages } from "@/components/ui/optional-mark.messages";

/**
 * Says that people can leave a field empty. `FieldLabel`, `Label` and `OptionRow` show it with
 * `optional`, as part of the field's name, so that screen readers say it too.
 * It is smaller and paler than the name, because the name of an `OptionRow` is grey itself.
 */
export function OptionalMark() {
  return (
    <span data-slot="optional-mark" className="ms-1 text-xs font-normal text-subtle-foreground">
      <FormattedMessage {...optionalMarkMessages.optional} />
    </span>
  );
}
