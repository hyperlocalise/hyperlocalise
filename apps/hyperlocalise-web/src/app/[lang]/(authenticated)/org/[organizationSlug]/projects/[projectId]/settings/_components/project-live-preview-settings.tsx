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

import { AppWindowIcon, FloppyDiskIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/typography";
import { projectContentEditorBehaviorQueryKey } from "@/lib/ai/use-project-ai-disabled-by";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  MAX_LIVE_PREVIEW_SITES,
  readLivePreviewSites,
} from "@/lib/visual-context/live-preview-sites";

import { projectLivePreviewSettingsMessages as messages } from "./project-live-preview-settings.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

const GUIDE_URL = "https://hyperlocalise.dev/platform/developers/live-preview-sdk";

/**
 * The staging websites that may show the project's drafts. The list is the project's consent: no
 * session is signed for a website that is not on it.
 */
export function ProjectLivePreviewSettings({
  organizationSlug,
  projectId,
  canManage,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const fieldId = useId();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const queryKey = projectContentEditorBehaviorQueryKey(organizationSlug, projectId);
  const [draft, setDraft] = useState<string | null>(null);

  const behaviorQuery = useQuery({
    queryKey,
    queryFn: async () =>
      (await client.project.contentEditorBehavior(organizationSlug, projectId))
        .contentEditorBehavior,
  });
  const savedText = behaviorQuery.data?.livePreviewUrls?.join("\n") ?? "";
  const text = draft ?? savedText;
  const { sites, invalidLines, tooMany } = useMemo(() => readLivePreviewSites(text), [text]);
  const invalid = invalidLines.length > 0 || tooMany;
  const dirty = sites.join("\n") !== savedText;

  const save = useMutation({
    onMutate: failure.clear,
    mutationFn: async (livePreviewUrls: string[]) =>
      (
        await client.project.updateContentEditorBehavior(organizationSlug, projectId, {
          livePreviewUrls,
        })
      ).contentEditorBehavior,
    onSuccess: (behavior) => {
      queryClient.setQueryData(queryKey, behavior);
      setDraft(null);
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error) => {
      const title = intl.formatMessage(messages.saveFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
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
        icon={AppWindowIcon}
        tone="dew"
        title={<FormattedMessage {...messages.title} />}
        description={
          <>
            <FormattedMessage {...messages.description} />{" "}
            <a
              href={GUIDE_URL}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-3 hover:text-foreground"
            >
              <FormattedMessage {...messages.guide} />
            </a>
          </>
        }
      />
      {behaviorQuery.isError ? (
        <LoadError
          size="compact"
          title={intl.formatMessage(messages.loadFailed)}
          onRetry={() => void behaviorQuery.refetch()}
        />
      ) : behaviorQuery.isPending ? (
        <Spinner />
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (canManage && dirty && !invalid) save.mutate(sites);
          }}
        >
          <Rows spacing="1u">
            <Label htmlFor={fieldId}>
              <FormattedMessage {...messages.label} />
            </Label>
            <Textarea
              id={fieldId}
              value={text}
              onChange={(event) => setDraft(event.target.value)}
              readOnly={!canManage}
              disabled={save.isPending}
              aria-invalid={invalid || undefined}
              aria-describedby={`${fieldId}-hint`}
              font="mono"
              maxHeight="medium"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              rows={3}
            />
            <Text id={`${fieldId}-hint`} size="small" tone="subtle">
              <FormattedMessage {...messages.hint} values={{ max: MAX_LIVE_PREVIEW_SITES }} />
            </Text>
            {invalid && canManage ? (
              <Box role="alert">
                {invalidLines.map((line) => (
                  <Text key={line} size="small" tone="critical">
                    <FormattedMessage {...messages.invalidLine} values={{ line }} />
                  </Text>
                ))}
                {tooMany ? (
                  <Text size="small" tone="critical">
                    <FormattedMessage
                      {...messages.tooMany}
                      values={{ max: MAX_LIVE_PREVIEW_SITES }}
                    />
                  </Text>
                ) : null}
              </Box>
            ) : null}
          </Rows>
          {canManage ? (
            <Box display="flex" alignX="end" border="top" paddingTop="2u">
              <Button
                type="submit"
                size="sm"
                pending={save.isPending}
                done={done.labelAt()}
                disabled={!dirty || invalid}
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
