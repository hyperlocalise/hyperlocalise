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
import { useMemo, useState } from "react";
import { BracketsCurlyIcon, FloppyDiskIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { Spinner } from "@/components/ui/spinner";
import { useAction } from "@/hooks/use-action";
import { MAX_PLACEHOLDER_PATTERNS } from "@/lib/i18n/placeholder-patterns";
import {
  PlaceholderPatternsField,
  readPlaceholderPatternsText,
} from "@/packages/files/changing-files/placeholder-patterns-field";
import { ProjectSettingsSectionHeading } from "@/packages/projects/editing-project-settings/project-settings-section-heading";

import { projectPlaceholderPatternsSettingsMessages as messages } from "./placeholder-patterns-settings.messages";

/**
 * The project's default custom placeholder patterns. Files without their own patterns use them,
 * so a change applies to those files right away.
 */
export function PlaceholderPatternsSettings({
  patterns: saved,
  loadError,
  canManage,
  onRetry,
  onSave,
}: {
  /** Undefined until loaded. */
  patterns: readonly string[] | undefined;
  loadError: string | null;
  canManage: boolean;
  onRetry: () => void;
  onSave: (patterns: string[]) => Promise<unknown>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [draft, setDraft] = useState<string | null>(null);

  const savedText = saved?.join("\n") ?? "";
  const text = draft ?? savedText;
  const patterns = useMemo(() => readPlaceholderPatternsText(text), [text]);
  const dirty = draft !== null && patterns.patterns.join("\n") !== savedText;

  const save = useAction({
    onStart: failure.clear,
    run: onSave,
    onDone: () => {
      setDraft(null);
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onFail: (_patterns, error) => failure.show(intl.formatMessage(messages.saveFailed), error),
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
      {loadError ? (
        <LoadError size="compact" title={loadError} onRetry={onRetry} />
      ) : saved === undefined ? (
        <Spinner />
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (canManage && dirty && !patterns.invalid) {
              save.start(patterns.patterns);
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
