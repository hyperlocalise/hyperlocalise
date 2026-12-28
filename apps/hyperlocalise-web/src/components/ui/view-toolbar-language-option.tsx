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
import type { IntlShape } from "react-intl";

import { LanguageFlag } from "@/components/ui/language";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import type { ViewToolbarFilterOption } from "./view-toolbar";

/** A language to filter by, with its flag. Use it for every filter field that lists languages. */
export function languageFilterOption(intl: IntlShape, locale: string): ViewToolbarFilterOption {
  return {
    value: locale,
    label: formatLocaleOptionLabel(intl, locale),
    icon: <LanguageFlag locale={locale} />,
  };
}
