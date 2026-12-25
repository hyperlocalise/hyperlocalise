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
import { createContext, use, useCallback, useMemo, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { createDictionaryClient } from "@/lib/spellcheck-dictionary/client";

import { spellcheckDictionaryContextMessages } from "./spellcheck-dictionary-context.messages";

export type AttachedSpellcheckDictionary = {
  id: string;
  name: string;
  status: string;
  priority: number;
};

export type AddSpellcheckWordOptions = {
  /** Defaults to the project's first active dictionary. */
  dictionaryId?: string;
  /** Also add the word to every other locale the dictionary has words in. */
  allLocales?: boolean;
};

export type SpellcheckDictionaryContextValue = {
  acceptedWords: string[];
  /** The entries of `acceptedWords` accepted only as written. */
  caseSensitiveWords: string[];
  /** The project's active dictionaries, in priority order. */
  dictionaries: AttachedSpellcheckDictionary[];
  defaultDictionaryId: string | null;
  /** The locale words are added to. */
  locale: string;
  canAddWords: boolean;
  addWord: (word: string, options?: AddSpellcheckWordOptions) => Promise<void>;
  isAdding: boolean;
};

function isWordExistsError(error: unknown) {
  return error instanceof GoSvcClientError && error.code === "dictionary_word_exists";
}

const SpellcheckDictionaryContext = createContext<SpellcheckDictionaryContextValue>({
  acceptedWords: [],
  caseSensitiveWords: [],
  dictionaries: [],
  defaultDictionaryId: null,
  locale: "",
  canAddWords: false,
  addWord: async () => undefined,
  isAdding: false,
});

export function useSpellcheckDictionaryContext() {
  return use(SpellcheckDictionaryContext);
}

export function useProjectSpellcheckDictionary(input: {
  organizationSlug: string;
  projectId: string;
  locale: string;
  canWriteDictionaries?: boolean;
  /** False where the project's dictionaries are closed to the person; nothing is asked for. */
  enabled?: boolean;
  /** The words from live sync. REST is asked only without them. */
  synced?: { acceptedWords: string[]; caseSensitiveWords: string[] } | null;
}): SpellcheckDictionaryContextValue {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const dictionaryClient = useMemo(() => createDictionaryClient(goSvcClient), [goSvcClient]);
  const trimmedLocale = input.locale.trim();

  const { synced } = input;
  const resolvedQuery = useQuery({
    queryKey: ["project-spellcheck-words", input.organizationSlug, input.projectId, trimmedLocale],
    enabled:
      input.enabled !== false &&
      !synced &&
      Boolean(input.organizationSlug && input.projectId && trimmedLocale),
    queryFn: async () => {
      try {
        return await dictionaryClient.resolvedWords({
          param: { organizationSlug: input.organizationSlug, projectId: input.projectId },
          query: { locale: trimmedLocale },
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(spellcheckDictionaryContextMessages.loadFailed),
          ),
          { cause: error },
        );
      }
    },
  });

  const attachmentsQuery = useQuery({
    queryKey: ["project-spellcheck-dictionaries", input.organizationSlug, input.projectId],
    enabled: input.enabled !== false && Boolean(input.organizationSlug && input.projectId),
    queryFn: async () => {
      try {
        const response = await dictionaryClient.projectDictionaries({
          param: { organizationSlug: input.organizationSlug, projectId: input.projectId },
        });
        return (response.dictionaries ?? []) as AttachedSpellcheckDictionary[];
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(spellcheckDictionaryContextMessages.loadFailed),
          ),
          { cause: error },
        );
      }
    },
  });

  const activeDictionaries = useMemo(
    () =>
      (attachmentsQuery.data ?? [])
        .filter((dictionary) => dictionary.status === "active")
        .toSorted((a, b) => a.priority - b.priority),
    [attachmentsQuery.data],
  );
  const defaultDictionary = activeDictionaries[0] ?? null;

  const addMutation = useMutation({
    mutationFn: async ({ word, options }: { word: string; options: AddSpellcheckWordOptions }) => {
      const target =
        activeDictionaries.find((dictionary) => dictionary.id === options.dictionaryId) ??
        defaultDictionary;
      if (!target) {
        throw new Error(intl.formatMessage(spellcheckDictionaryContextMessages.noDictionary));
      }
      const param = { organizationSlug: input.organizationSlug, dictionaryId: target.id };

      try {
        try {
          await dictionaryClient.addWord({ param, json: { locale: trimmedLocale, word } });
        } catch (error) {
          // Someone else added it since the editor loaded. The other locales may still need it.
          if (!options.allLocales || !isWordExistsError(error)) throw error;
        }
        if (options.allLocales) {
          const { dictionary } = await dictionaryClient.get({ param });
          const others = (dictionary.localeCounts ?? [])
            .map((entry) => entry.locale)
            .filter((locale) => locale !== trimmedLocale);
          for (const locale of others) {
            await dictionaryClient.importWords({
              param,
              json: { locale, content: word, origin: "paste" },
            });
          }
        }
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(spellcheckDictionaryContextMessages.addFailed),
          ),
          { cause: error },
        );
      }
      return { word, dictionaryName: target.name };
    },
    onSuccess: (result) => {
      toast.success(
        intl.formatMessage(spellcheckDictionaryContextMessages.addSuccess, {
          word: result.word,
          dictionary: result.dictionaryName,
        }),
      );
    },
    // Also after a refusal: a word that someone else added must stop being flagged here.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ["project-spellcheck-words", input.organizationSlug, input.projectId],
      }),
  });

  const addWord = useCallback(
    async (word: string, options: AddSpellcheckWordOptions = {}) => {
      await addMutation.mutateAsync({ word, options });
    },
    [addMutation],
  );

  return useMemo(
    () => ({
      acceptedWords: synced?.acceptedWords ?? resolvedQuery.data?.words ?? [],
      caseSensitiveWords:
        synced?.caseSensitiveWords ?? resolvedQuery.data?.caseSensitiveWords ?? [],
      dictionaries: activeDictionaries,
      defaultDictionaryId: defaultDictionary?.id ?? null,
      locale: trimmedLocale,
      canAddWords: Boolean(input.canWriteDictionaries && defaultDictionary),
      addWord,
      isAdding: addMutation.isPending,
    }),
    [
      activeDictionaries,
      addMutation.isPending,
      addWord,
      defaultDictionary,
      input.canWriteDictionaries,
      resolvedQuery.data?.caseSensitiveWords,
      resolvedQuery.data?.words,
      synced,
      trimmedLocale,
    ],
  );
}

export function SpellcheckDictionaryProvider({
  value,
  children,
}: {
  value: SpellcheckDictionaryContextValue;
  children: ReactNode;
}) {
  return (
    <SpellcheckDictionaryContext.Provider value={value}>
      {children}
    </SpellcheckDictionaryContext.Provider>
  );
}
