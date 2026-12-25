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
import { useId } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/typography";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldDescription,
  FieldContent,
} from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Language } from "@/components/ui/language";
import { contentLang } from "@/lib/i18n/content-language";
import { EditOnly, ViewOnlyFields } from "@/components/ui/view-only-fields";
import {
  MAX_VIDEO_TEXT_ELEMENTS,
  videoTimecode,
  type VideoRefinements,
  type VideoTextElement,
} from "@/lib/projects/files/video-refinements";
import { videoWorkspaceMessages as messages } from "./video-workspace.messages";

export function ContentEditorVideoInspector({
  draft,
  onChange,
  selectedId,
  onSelect,
  onExtract,
  canExtract,
  frameReady,
  extracting,
  canEdit,
  isBusy,
  targetLocale,
  timestamp,
  tab,
  onTabChange,
}: {
  draft: VideoRefinements;
  onChange: (draft: VideoRefinements) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onExtract: () => void;
  canExtract: boolean;
  frameReady: boolean;
  extracting: boolean;
  /** Whether this person may change the directions at all. */
  canEdit: boolean;
  /** A new version is on its way, so the fields wait. */
  isBusy: boolean;
  targetLocale: string;
  timestamp: number;
  tab: string;
  onTabChange: (tab: string) => void;
}) {
  const intl = useIntl();
  const id = useId();
  const selected = draft.elements.find((element) => element.id === selectedId);
  const full = draft.elements.length >= MAX_VIDEO_TEXT_ELEMENTS;
  function editElement(update: Partial<VideoTextElement>) {
    if (!selected) return;
    onChange({
      ...draft,
      elements: draft.elements.map((element) =>
        element.id === selected.id ? { ...element, ...update } : element,
      ),
    });
  }
  return (
    <ViewOnlyFields when={!canEdit}>
      <Tabs
        value={tab}
        onValueChange={(value) => onTabChange(String(value))}
        spacing="0"
        height="fill"
      >
        <Box paddingX="2u" paddingY="1.5u">
          <TabsList variant="line">
            <TabsTrigger value="sound">{intl.formatMessage(messages.sound)}</TabsTrigger>
            <TabsTrigger value="text">
              {intl.formatMessage(messages.text)}
              {draft.elements.length ? ` · ${draft.elements.length}` : ""}
            </TabsTrigger>
          </TabsList>
        </Box>
        <Separator />
        <TabsContent value="sound" padding="2u" overflow="auto">
          <FieldGroup>
            <Text wrapStyle="pretty" size="small" lineHeight="relaxed" tone="subtle">
              {intl.formatMessage(messages.soundHint)}
            </Text>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor={`${id}-speech`}>
                  {intl.formatMessage(messages.preserveSpeech)}
                </FieldLabel>
                <FieldDescription>{intl.formatMessage(messages.preserveHint)}</FieldDescription>
              </FieldContent>
              <Switch
                id={`${id}-speech`}
                checked={draft.preserveSpeech}
                disabled={isBusy}
                onCheckedChange={(preserveSpeech) => onChange({ ...draft, preserveSpeech })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-voice`}>{intl.formatMessage(messages.voice)}</FieldLabel>
              <Textarea
                id={`${id}-voice`}
                rows={4}
                maxLength={2000}
                disabled={isBusy || draft.preserveSpeech}
                value={draft.voice}
                placeholder={intl.formatMessage(messages.voicePlaceholder)}
                onChange={(event) => onChange({ ...draft, voice: event.target.value })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-background`}>
                {intl.formatMessage(messages.background)}
              </FieldLabel>
              <Textarea
                id={`${id}-background`}
                rows={4}
                maxLength={2000}
                value={draft.background}
                disabled={isBusy}
                placeholder={intl.formatMessage(messages.backgroundPlaceholder)}
                onChange={(event) => onChange({ ...draft, background: event.target.value })}
              />
            </Field>
          </FieldGroup>
        </TabsContent>
        <TabsContent value="text" spacing="2u" padding="2u" overflow="auto">
          <Text wrapStyle="pretty" size="small" lineHeight="relaxed" tone="subtle">
            {intl.formatMessage(messages.textHint)}
          </Text>
          <EditOnly>
            <Button
              variant="outline"
              pending={extracting}
              pendingLabel={intl.formatMessage(messages.extracting)}
              disabled={isBusy || !canExtract || !frameReady || full}
              onClick={onExtract}
            >
              {intl.formatMessage(messages.extract)}
            </Button>
            <Text wrapStyle="pretty" size="small" lineHeight="relaxed" tone="subtle">
              {intl.formatMessage(canExtract ? messages.frameHint : messages.external)}
            </Text>
          </EditOnly>
          {draft.elements.length ? (
            <Box flexSize="fixed">
              <ScrollArea maxHeight="small">
                <Rows spacing="0.5u" role="group" aria-label={intl.formatMessage(messages.text)}>
                  {draft.elements.map((element, index) => (
                    <Button
                      key={element.id}
                      variant={element.id === selectedId ? "secondary" : "ghost"}
                      align="start"
                      onClick={() => onSelect(element.id)}
                      aria-pressed={element.id === selectedId}
                    >
                      <Text tagName="span" flexSize="fixed" numeric="tabular" size="inherit">
                        {videoTimecode(element.timestamp)}
                      </Text>
                      <Text tagName="span" lineClamp={1} size="inherit">
                        {element.text || intl.formatMessage(messages.element, { index: index + 1 })}
                      </Text>
                    </Button>
                  ))}
                </Rows>
              </ScrollArea>
            </Box>
          ) : (
            <Empty size="compact">
              <EmptyHeader>
                <EmptyTitle>{intl.formatMessage(messages.emptyText)}</EmptyTitle>
              </EmptyHeader>
            </Empty>
          )}
          <EditOnly>
            <Button
              variant="ghost"
              size="sm"
              disabled={isBusy || full}
              onClick={() => {
                const element: VideoTextElement = {
                  id: crypto.randomUUID(),
                  timestamp,
                  text: "",
                  replacement: "",
                  keepOriginal: false,
                };
                onChange({ ...draft, elements: [...draft.elements, element] });
                onSelect(element.id);
              }}
            >
              {intl.formatMessage(messages.add)}
            </Button>
          </EditOnly>
          {full ? (
            <Text role="status" size="xsmall" tone="subtle">
              {intl.formatMessage(messages.limit, { count: MAX_VIDEO_TEXT_ELEMENTS })}
            </Text>
          ) : null}
          {selected ? (
            <>
              <Separator />
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor={`${id}-source`}>
                    {intl.formatMessage(messages.sourceText)}
                  </FieldLabel>
                  <Textarea
                    id={`${id}-source`}
                    dir="auto"
                    lang=""
                    maxLength={4000}
                    rows={2}
                    value={selected.text}
                    disabled={isBusy}
                    onChange={(event) => editElement({ text: event.target.value })}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-replacement`}>
                    <FormattedMessage
                      {...messages.replacement}
                      values={{ locale: <Language locale={targetLocale} show="code" /> }}
                    />
                  </FieldLabel>
                  <Textarea
                    id={`${id}-replacement`}
                    dir="auto"
                    lang={contentLang(targetLocale)}
                    maxLength={4000}
                    rows={2}
                    value={selected.replacement}
                    disabled={isBusy || selected.keepOriginal}
                    onChange={(event) => editElement({ replacement: event.target.value })}
                  />
                  <FieldDescription>
                    {intl.formatMessage(messages.replacementHint)}
                  </FieldDescription>
                </Field>
                <Field orientation="horizontal">
                  <FieldLabel htmlFor={`${id}-keep`}>
                    {intl.formatMessage(messages.keep)}
                  </FieldLabel>
                  <Switch
                    id={`${id}-keep`}
                    checked={selected.keepOriginal}
                    disabled={isBusy}
                    onCheckedChange={(keepOriginal) => editElement({ keepOriginal })}
                  />
                </Field>
              </FieldGroup>
              <EditOnly>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isBusy}
                  onClick={() =>
                    onChange({
                      ...draft,
                      elements: draft.elements.filter((element) => element.id !== selected.id),
                    })
                  }
                >
                  {intl.formatMessage(messages.remove)}
                </Button>
              </EditOnly>
            </>
          ) : null}
        </TabsContent>
      </Tabs>
    </ViewOnlyFields>
  );
}
