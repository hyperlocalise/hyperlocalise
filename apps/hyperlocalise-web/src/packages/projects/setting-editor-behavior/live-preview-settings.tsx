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
import { useAction } from "@/hooks/use-action";
import { ProjectSettingsSectionHeading } from "@/packages/projects/editing-project-settings/project-settings-section-heading";

import { projectLivePreviewSettingsMessages as messages } from "./live-preview-settings.messages";
import { MAX_LIVE_PREVIEW_SITES, readLivePreviewSites } from "./live-preview-sites";

const GUIDE_URL = "https://hyperlocalise.dev/platform/developers/live-preview-sdk";

/**
 * The staging websites that may show the project's drafts. The list is the project's consent: no
 * session is signed for a website that is not on it.
 */
export function LivePreviewSettings({
  sites: saved,
  loadFailed,
  canManage,
  onRetry,
  onSave,
}: {
  /** Undefined until loaded. */
  sites: readonly string[] | undefined;
  loadFailed: boolean;
  canManage: boolean;
  onRetry: () => void;
  onSave: (sites: string[]) => Promise<unknown>;
}) {
  const intl = useIntl();
  const fieldId = useId();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [draft, setDraft] = useState<string | null>(null);

  const savedText = saved?.join("\n") ?? "";
  const text = draft ?? savedText;
  const { sites, invalidLines, tooMany } = useMemo(() => readLivePreviewSites(text), [text]);
  const invalid = invalidLines.length > 0 || tooMany;
  const dirty = sites.join("\n") !== savedText;

  const save = useAction({
    onStart: failure.clear,
    run: onSave,
    onDone: () => {
      setDraft(null);
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onFail: (_sites, error) => failure.show(intl.formatMessage(messages.saveFailed), error),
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
      {loadFailed ? (
        <LoadError
          size="compact"
          title={intl.formatMessage(messages.loadFailed)}
          onRetry={onRetry}
        />
      ) : saved === undefined ? (
        <Spinner />
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (canManage && dirty && !invalid) save.start(sites);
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
