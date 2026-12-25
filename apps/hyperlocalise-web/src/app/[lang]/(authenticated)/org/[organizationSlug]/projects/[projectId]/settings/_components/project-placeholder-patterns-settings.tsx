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

import { BracketsCurlyIcon, FloppyDiskIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import {
  PlaceholderPatternsField,
  readPlaceholderPatternsText,
} from "@/components/placeholder-patterns/placeholder-patterns-field";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Spinner } from "@/components/ui/spinner";
import { ApiResponseError, readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import {
  MAX_PLACEHOLDER_PATTERNS,
  normalizePlaceholderPatterns,
} from "@/lib/i18n/placeholder-patterns";

import { projectPlaceholderPatternsSettingsMessages as messages } from "./project-placeholder-patterns-settings.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

function placeholderPatternsApi() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"]["placeholder-patterns"];
}

export function projectPlaceholderPatternsQueryKey(organizationSlug: string, projectId: string) {
  return ["project-placeholder-patterns", organizationSlug, projectId] as const;
}

/**
 * The project's default custom placeholder patterns. Files without their own patterns use them,
 * so a change applies to those files right away.
 */
export function ProjectPlaceholderPatternsSettings({
  organizationSlug,
  projectId,
  canManage,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const queryKey = projectPlaceholderPatternsQueryKey(organizationSlug, projectId);
  const [draft, setDraft] = useState<string | null>(null);

  const patternsQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const fallback = intl.formatMessage(messages.loadFailed);
      try {
        const response = await placeholderPatternsApi().$get({
          param: { organizationSlug, projectId },
        });
        if (response.status !== 200) {
          throw await readApiResponseError(response, fallback);
        }
        const body = await response.json();
        return normalizePlaceholderPatterns(body.placeholderPatterns);
      } catch (error) {
        if (error instanceof ApiResponseError) {
          throw error;
        }
        throw new Error(fallback, { cause: error instanceof Error ? error : undefined });
      }
    },
  });

  const savedText = patternsQuery.data?.join("\n") ?? "";
  const text = draft ?? savedText;
  const patterns = useMemo(() => readPlaceholderPatternsText(text), [text]);
  const dirty = draft !== null && patterns.patterns.join("\n") !== savedText;

  const save = useMutation({
    onMutate: failure.clear,
    mutationFn: async (placeholderPatterns: string[]) => {
      const response = await placeholderPatternsApi().$put({
        param: { organizationSlug, projectId },
        json: { placeholderPatterns },
      });
      if (response.status !== 200) {
        throw await readApiResponseError(response, intl.formatMessage(messages.saveFailed));
      }
      const body = await response.json();
      return normalizePlaceholderPatterns(body.placeholderPatterns);
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKey, saved);
      setDraft(null);
      // Files that use the project's patterns change with them.
      void queryClient.invalidateQueries({ queryKey: ["project-file-message-format"] });
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  return (
    <Box
      tagName="section"
      display="grid"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      background="muted"
      padding="2u"
    >
      <ProjectSettingsSectionHeading
        icon={BracketsCurlyIcon}
        tone="dew"
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
      />
      {patternsQuery.isError ? (
        <LoadError
          size="compact"
          title={patternsQuery.error.message}
          onRetry={() => void patternsQuery.refetch()}
        />
      ) : patternsQuery.isPending ? (
        <Spinner />
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (canManage && dirty && !patterns.invalid) {
              save.mutate(patterns.patterns);
            }
          }}
        >
          <PlaceholderPatternsField
            label={<FormattedMessage {...messages.label} />}
            hint={
              <FormattedMessage {...messages.hint} values={{ max: MAX_PLACEHOLDER_PATTERNS }} />
            }
            text={text}
            onTextChange={setDraft}
            readOnly={!canManage}
            disabled={save.isPending}
          />
          {canManage ? (
            <Box display="flex" alignX="end" border="top" paddingTop="2u">
              <Button
                type="submit"
                size="sm"
                pending={save.isPending}
                done={done.labelAt()}
                disabled={!dirty || patterns.invalid}
              >
                <FloppyDiskIcon className="size-4" data-icon="inline-start" />
                <FormattedMessage {...messages.save} />
              </Button>
            </Box>
          ) : null}
          {failure.notice}
        </form>
      )}
    </Box>
  );
}
