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
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { IntlProvider, useIntl } from "react-intl";
import { toast } from "sonner";

import { navigateToAppLocale } from "@/components/locale-toggle/navigate-to-app-locale";
import { DEFAULT_APP_LOCALE } from "@/lib/app-i18n/locales";
import { useAppLocale } from "@/lib/app-i18n/use-app-locale";
import type { UserEditorLayoutFamily } from "@/lib/database/schema/user-editor-layouts";
import type {
  SaveEditorLayoutBody,
  SavedEditorLayout,
  SessionAccount,
} from "@/lib/go-svc/go-svc-account-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  USER_PREFERENCES_QUERY_KEY,
  buildDefaultUserPreferences,
  formattingLocaleForPreferences,
  parseUserPreferences,
  type UserPreferences,
} from "@/lib/user-preferences/user-preferences";

import { userPreferencesProviderMessages as messages } from "./user-preferences-provider.messages";

/** The account's content editor layouts, one per family. */
export type UserEditorLayoutsApi = {
  load: (family: UserEditorLayoutFamily) => Promise<SavedEditorLayout | null>;
  save: (family: UserEditorLayoutFamily, body: SaveEditorLayoutBody) => Promise<SavedEditorLayout>;
};

type UserPreferencesContextValue = {
  isLoading: boolean;
  /** The account did not load: `preferences` holds defaults, not the person's own. */
  isError: boolean;
  isRetrying: boolean;
  retry: () => void;
  isSaving: boolean;
  preferences: UserPreferences;
  /** When the person signed up, or null when that is not known. */
  joinedAt: Date | null;
  update: (patch: Partial<UserPreferences>) => Promise<void>;
  /** Null until the session's token is ready. */
  editorLayouts: UserEditorLayoutsApi | null;
};

const SAVE_PREFERENCES_MUTATION_KEY = ["save-user-preferences"] as const;

const UserPreferencesContext = createContext<UserPreferencesContextValue | null>(null);

export function useOptionalUserPreferences() {
  return useContext(UserPreferencesContext);
}

export function useUserPreferences() {
  const value = useContext(UserPreferencesContext);
  if (!value) {
    throw new Error("useUserPreferences must be used within UserPreferencesProvider.");
  }
  return value;
}

export type EditorRowPreferences = Pick<
  UserPreferences,
  "editorDensity" | "editorOneLine" | "editorTextSize"
>;

/**
 * The account's editor row and text size settings, or null until they load (and outside the
 * provider), so the editor keeps its own value instead of flashing a default.
 */
export function useEditorRowPreferences(): EditorRowPreferences | null {
  const value = useContext(UserPreferencesContext);
  return useMemo(() => {
    if (!value || value.isLoading || value.isError) {
      return null;
    }
    const { editorDensity, editorOneLine, editorTextSize } = value.preferences;
    return { editorDensity, editorOneLine, editorTextSize };
  }, [value]);
}

function withPatches(
  account: SessionAccount,
  patches: readonly Partial<UserPreferences>[],
  locale: Parameters<typeof buildDefaultUserPreferences>[0],
): SessionAccount {
  if (patches.length === 0) {
    return account;
  }
  const saved = parseUserPreferences(account.preferences) ?? buildDefaultUserPreferences(locale);
  return { ...account, preferences: Object.assign({}, saved, ...patches) };
}

export function UserPreferencesProvider({ children }: { children: ReactNode }) {
  const intl = useIntl();
  const locale = useAppLocale();
  const { setTheme } = useTheme();
  const { client, loading: clientLoading } = useGoSvcClient();
  const queryClient = useQueryClient();
  const persistedDefaults = useRef(false);
  const redirectedLocale = useRef(false);

  const query = useQuery({
    queryKey: USER_PREFERENCES_QUERY_KEY,
    enabled: !clientLoading,
    queryFn: () => client.account.get(),
  });
  const { refetch } = query;

  // A save sends every preference, so two at once would undo each other's change. They run one at
  // a time (`scope`). The query cache holds only what the server confirmed, so each save sends its
  // own change without those still waiting, and a failed one leaves nothing to roll back.
  const saveMutation = useMutation({
    mutationKey: SAVE_PREFERENCES_MUTATION_KEY,
    scope: { id: "user-preferences" },
    // Losing one with the tab costs no work, so it is not counted as an unsaved edit.
    meta: { isPersonsWork: false },
    mutationFn: async (patch: Partial<UserPreferences>) => {
      // Loads the account when that failed before: defaults sent in its place would replace every
      // other preference the person has.
      const confirmed = await queryClient.fetchQuery({
        queryKey: USER_PREFERENCES_QUERY_KEY,
        queryFn: () => client.account.get(),
        staleTime: "static",
      });
      const latest =
        parseUserPreferences(confirmed.preferences) ?? buildDefaultUserPreferences(locale);
      return client.account.updatePreferences({
        ...latest,
        ...patch,
        // The server keeps what isn't sent. This browser may have older ones than another.
        tableRowSize: patch.tableRowSize,
        tableLayouts: patch.tableLayouts,
      });
    },
    onSuccess: async (account) => {
      // A load that started before this save could otherwise put the old preferences back.
      await queryClient.cancelQueries({ queryKey: USER_PREFERENCES_QUERY_KEY });
      queryClient.setQueryData<SessionAccount>(USER_PREFERENCES_QUERY_KEY, account);
    },
    onError: () => {
      toast.error(intl.formatMessage(messages.saveError));
    },
  });

  /** Changes not saved yet, oldest first. Shown on top of the confirmed account. */
  const pendingPatches = useMutationState({
    filters: { mutationKey: SAVE_PREFERENCES_MUTATION_KEY, status: "pending" },
    select: (mutation) => mutation.state.variables as Partial<UserPreferences>,
  });
  const account = useMemo(
    () => (query.data ? withPatches(query.data, pendingPatches, locale) : undefined),
    [locale, pendingPatches, query.data],
  );

  const savedPreferences = parseUserPreferences(account?.preferences);
  const preferences = savedPreferences ?? buildDefaultUserPreferences(locale);

  useEffect(() => {
    if (!account) {
      return;
    }
    if (account.preferences == null) {
      if (persistedDefaults.current) {
        return;
      }
      persistedDefaults.current = true;
      saveMutation.mutate(buildDefaultUserPreferences(locale));
      return;
    }
    const saved = parseUserPreferences(account.preferences);
    if (!saved) {
      return;
    }
    setTheme(saved.theme);
    if (!redirectedLocale.current && saved.locale !== locale) {
      redirectedLocale.current = true;
      navigateToAppLocale(saved.locale);
    }
    // Persist-once and locale redirect are keyed off the account, not mutation identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale, account, setTheme]);

  const { mutateAsync: savePatch } = saveMutation;
  const update = useCallback(
    async (patch: Partial<UserPreferences>) => {
      if (patch.theme) {
        setTheme(patch.theme);
      }
      await savePatch(patch);
      if (patch.locale && patch.locale !== locale) {
        navigateToAppLocale(patch.locale);
      }
    },
    [locale, savePatch, setTheme],
  );

  const editorLayouts = useMemo(
    (): UserEditorLayoutsApi | null =>
      clientLoading
        ? null
        : {
            load: (family) => client.account.getEditorLayout(family),
            save: (family, body) => client.account.saveEditorLayout(family, body),
          },
    [client, clientLoading],
  );

  const createdAt = query.data?.createdAt;
  const value = useMemo(
    (): UserPreferencesContextValue => ({
      isLoading: query.isLoading || clientLoading,
      isError: query.isLoadingError,
      isRetrying: query.isFetching,
      retry: () => void refetch(),
      isSaving: saveMutation.isPending,
      preferences,
      joinedAt: createdAt ? new Date(createdAt) : null,
      update,
      editorLayouts,
    }),
    [
      clientLoading,
      createdAt,
      editorLayouts,
      preferences,
      query.isFetching,
      query.isLoading,
      query.isLoadingError,
      refetch,
      saveMutation.isPending,
      update,
    ],
  );

  // Same locale as the parent I18nProvider (a locale change navigates), so reuse its catalog.
  const messagesCatalog = intl.messages;
  const formattingLocale = formattingLocaleForPreferences(locale, preferences);

  return (
    <UserPreferencesContext.Provider value={value}>
      <IntlProvider
        locale={formattingLocale}
        defaultLocale={DEFAULT_APP_LOCALE}
        messages={messagesCatalog}
        timeZone={preferences.timezone}
      >
        {children}
      </IntlProvider>
    </UserPreferencesContext.Provider>
  );
}
