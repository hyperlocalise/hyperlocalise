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
import { useMemo } from "react";
import { useIntl } from "react-intl";

import { LocaleDialog } from "@/components/locale-toggle/locale-dialog";
import { buildLocalePickerEntries } from "@/components/locale-toggle/locale-regions";
import { useUserPreferences } from "@/components/user-preferences/user-preferences-provider";
import { AppPreferencesForm } from "@/packages/workspace/setting-preferences/app-preferences-form";

/** The preferences of the signed-in person, which every page of the app reads. */
export function PreferencesForm() {
  const intl = useIntl();
  const { isError, isLoading, isRetrying, isSaving, preferences, retry, update } =
    useUserPreferences();
  const language = useMemo(
    () =>
      buildLocalePickerEntries(intl.locale).find((entry) => entry.locale === preferences.locale),
    [intl.locale, preferences.locale],
  );

  return (
    <AppPreferencesForm
      preferences={preferences}
      languageName={language?.nativeLanguage ?? preferences.locale}
      isLoading={isLoading}
      isError={isError}
      isRetrying={isRetrying}
      isSaving={isSaving}
      renderLanguageDialog={(props) => <LocaleDialog {...props} />}
      onRetry={retry}
      onChange={(change) => {
        // The provider says when a save failed, and shows the saved value again.
        void update(change)?.catch(() => undefined);
      }}
    />
  );
}
