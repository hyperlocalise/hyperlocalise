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
import { useState } from "react";
import { DatabaseIcon, FileTextIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Text } from "@/components/ui/typography";
import { useNotionPages } from "@/hooks/use-notion-pages";
import { NOTION_MAX_SOURCES, type NotionSource } from "@/lib/agents/workspace-automation-types";
import type {
  WorkspaceAutomationFieldErrors,
  WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import { OptionCheckbox, OptionRow, OptionSection } from "@/components/ui/option-row";
import {
  NotionPagePicker,
  UntitledNotionPage,
} from "@/packages/notion/choosing-pages/notion-page-picker";
import { notionPagePickerMessages } from "@/packages/notion/choosing-pages/notion-page-picker.messages";
import { choosingContentMessages } from "@/packages/automations/choosing-content/choosing-content.messages";

import { notionSettingsMessages as messages } from "./workspace-automation-notion-settings.messages";

export function WorkspaceAutomationNotionSettings({
  organizationSlug,
  form,
  errors,
  notionConnected,
  disabled = false,
  onChange,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  errors: WorkspaceAutomationFieldErrors;
  notionConnected: boolean;
  disabled?: boolean;
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const intl = useIntl();
  const [choosing, setChoosing] = useState(false);
  const sources = form.notionSources;

  return (
    <Rows spacing="2u">
      <OptionSection title={<FormattedMessage {...choosingContentMessages.whatComesIn} />}>
        <OptionRow label={<FormattedMessage {...messages.sources} />} error={errors.notionSources}>
          <Box width="full" paddingX="1u" paddingY="0.5u">
            <Rows spacing="1u">
              {sources.length > 0 ? (
                <List variant="rows" aria-label={intl.formatMessage(messages.sources)}>
                  {sources.map((source) => (
                    <ListItem key={source.id}>
                      <Row spacing="1u" alignY="center">
                        {source.kind === "database" ? (
                          <DatabaseIcon className="size-4 shrink-0" aria-hidden="true" />
                        ) : (
                          <FileTextIcon className="size-4 shrink-0" aria-hidden="true" />
                        )}
                        <Box minWidth="0" flexSize="grow">
                          <Text size="small" breakBehavior="anywhere">
                            {source.title || <UntitledNotionPage />}
                          </Text>
                          {source.kind === "database" ? (
                            <Text size="xsmall" tone="subtle">
                              <FormattedMessage {...messages.database} />
                            </Text>
                          ) : null}
                        </Box>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={disabled}
                          aria-label={intl.formatMessage(messages.remove, {
                            title:
                              source.title || intl.formatMessage(notionPagePickerMessages.untitled),
                          })}
                          onClick={() =>
                            onChange({
                              ...form,
                              notionSources: sources.filter(({ id }) => id !== source.id),
                            })
                          }
                        >
                          <XIcon />
                        </Button>
                      </Row>
                    </ListItem>
                  ))}
                </List>
              ) : (
                <Text size="small" tone="subtle">
                  <FormattedMessage {...messages.none} />
                </Text>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                width="content"
                disabled={disabled || !notionConnected}
                onClick={() => setChoosing(true)}
              >
                <FormattedMessage {...messages.choose} />
              </Button>
            </Rows>
          </Box>
        </OptionRow>
        <OptionRow
          label={<FormattedMessage {...messages.subpages} />}
          help={<FormattedMessage {...messages.includeSubpagesHint} />}
        >
          <OptionCheckbox
            checked={form.notionIncludeSubpages}
            disabled={disabled}
            onCheckedChange={(notionIncludeSubpages) =>
              onChange({ ...form, notionIncludeSubpages })
            }
          >
            <FormattedMessage {...messages.includeSubpages} />
          </OptionCheckbox>
        </OptionRow>
      </OptionSection>
      <OptionSection
        title={<FormattedMessage {...choosingContentMessages.whenTranslationExists} />}
      >
        <OptionRow
          label={<FormattedMessage {...choosingContentMessages.sendingBack} />}
          help={<FormattedMessage {...messages.overwriteHint} />}
        >
          <OptionCheckbox
            checked={form.notionOverwriteRemoteChanges}
            disabled={disabled}
            onCheckedChange={(notionOverwriteRemoteChanges) =>
              onChange({ ...form, notionOverwriteRemoteChanges })
            }
          >
            <FormattedMessage {...messages.overwrite} />
          </OptionCheckbox>
        </OptionRow>
      </OptionSection>

      <Text size="small" tone="subtle" wrapStyle="pretty">
        <FormattedMessage {...messages.result} /> <FormattedMessage {...messages.account} />
      </Text>

      {choosing ? (
        <NotionSourcesDialog
          organizationSlug={organizationSlug}
          sources={sources}
          onClose={() => setChoosing(false)}
          onSave={(next) => {
            onChange({ ...form, notionSources: next });
            setChoosing(false);
          }}
        />
      ) : null}
    </Rows>
  );
}

function NotionSourcesDialog({
  organizationSlug,
  sources,
  onClose,
  onSave,
}: {
  organizationSlug: string;
  sources: NotionSource[];
  onClose: () => void;
  onSave: (sources: NotionSource[]) => void;
}) {
  const intl = useIntl();
  const [kind, setKind] = useState<NotionSource["kind"]>("page");
  const [chosen, setChosen] = useState(sources);
  const notionPages = useNotionPages({ organizationSlug, kind });
  const tooMany = chosen.length > NOTION_MAX_SOURCES;

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={<FormattedMessage {...messages.dialogTitle} />}
      description={<FormattedMessage {...messages.dialogDescription} />}
      note={<FormattedMessage {...messages.chosen} values={{ count: chosen.length }} />}
      warning={
        tooMany ? (
          <FormattedMessage {...messages.tooMany} values={{ max: NOTION_MAX_SOURCES }} />
        ) : undefined
      }
      submitLabel={<FormattedMessage {...messages.submit} />}
      submitDisabled={tooMany}
      onSubmit={() => onSave(chosen)}
    >
      <SegmentedControl
        size="compact"
        value={kind}
        onValueChange={setKind}
        aria-label={intl.formatMessage(messages.kind)}
      >
        <SegmentedControlItem value="page">
          <FormattedMessage {...messages.pages} />
        </SegmentedControlItem>
        <SegmentedControlItem value="database">
          <FormattedMessage {...messages.databases} />
        </SegmentedControlItem>
      </SegmentedControl>
      <NotionPagePicker
        {...notionPages}
        kind={kind}
        label={intl.formatMessage(kind === "page" ? messages.pages : messages.databases)}
        chosen={chosen}
        onToggle={({ id, title }, checked) =>
          setChosen((current) => {
            const others = current.filter((source) => source.id !== id);
            return checked ? [...others, { kind, id, title }] : others;
          })
        }
      />
    </FormDialog>
  );
}
