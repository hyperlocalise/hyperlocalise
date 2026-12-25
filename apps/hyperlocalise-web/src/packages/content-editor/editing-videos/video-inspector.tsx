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
import { useId, type ReactNode } from "react";
import { useIntl } from "react-intl";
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
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { EditOnly, ViewOnlyFields } from "@/components/ui/view-only-fields";
import {
  MAX_VIDEO_TEXT_ELEMENTS,
  type VideoRefinements,
} from "@/lib/projects/files/video-refinements";
import { ImageTextSummary } from "@/packages/content-editor/editing-images/image-text-list";
import { VideoTextKeys, VideoTextList, type VideoTextListProps } from "./video-text-list";
import { videoWorkspaceMessages as messages } from "./video-workspace.messages";

/** The wishes for the text on screen, with every text open, and those for the sound. */
export function ContentEditorVideoInspector({
  draft,
  onChange,
  texts,
  onExtract,
  onAdd,
  canExtract,
  frameReady,
  extracting,
  canEdit,
  isBusy,
  tab,
  onTabChange,
  action,
}: {
  draft: VideoRefinements;
  onChange: (draft: VideoRefinements) => void;
  /** What the list of texts needs beside the texts themselves. */
  texts: Omit<VideoTextListProps, "elements" | "disabled">;
  onExtract: () => void;
  onAdd: () => void;
  canExtract: boolean;
  frameReady: boolean;
  extracting: boolean;
  /** Whether this person may change the directions at all. */
  canEdit: boolean;
  /** A new version is on its way, so the fields wait. */
  isBusy: boolean;
  tab: string;
  onTabChange: (tab: string) => void;
  /** Beside the tabs, such as the Save button. */
  action?: ReactNode;
}) {
  const intl = useIntl();
  const id = useId();
  const full = draft.elements.length >= MAX_VIDEO_TEXT_ELEMENTS;
  return (
    <ViewOnlyFields when={!canEdit}>
      <Tabs
        value={tab}
        onValueChange={(value) => onTabChange(String(value))}
        spacing="0"
        height="fill"
      >
        <Box paddingX="2u" paddingY="1.5u">
          <Row
            spacing="1u"
            alignX="spaceBetween"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
          >
            <TabsList variant="line">
              <TabsTrigger value="text">
                {intl.formatMessage(messages.text)}
                {draft.elements.length ? ` · ${intl.formatNumber(draft.elements.length)}` : ""}
              </TabsTrigger>
              <TabsTrigger value="sound">{intl.formatMessage(messages.sound)}</TabsTrigger>
            </TabsList>
            {action}
          </Row>
        </Box>
        <Separator />
        <TabsContent value="text" overflow="auto">
          {canEdit || !draft.elements.length ? (
            <Box padding="2u" border="bottom" borderTone="faint">
              <Rows spacing="1u">
                {draft.elements.length ? null : (
                  <Text wrapStyle="pretty" size="small">
                    {intl.formatMessage(
                      !canEdit
                        ? messages.emptyText
                        : canExtract
                          ? messages.textHint
                          : messages.external,
                    )}
                  </Text>
                )}
                <EditOnly>
                  <Row spacing="1u" wrap="wrap" constrainChildren={false}>
                    <Button
                      variant="outline"
                      size="sm"
                      pending={extracting}
                      pendingLabel={intl.formatMessage(messages.extracting)}
                      disabled={isBusy || !canExtract || !frameReady || full}
                      onClick={onExtract}
                    >
                      {intl.formatMessage(messages.extract)}
                    </Button>
                    <Button variant="outline" size="sm" disabled={isBusy || full} onClick={onAdd}>
                      {intl.formatMessage(messages.add)}
                    </Button>
                  </Row>
                </EditOnly>
                {full ? (
                  <Text role="status" size="small">
                    {intl.formatMessage(messages.limit, { count: MAX_VIDEO_TEXT_ELEMENTS })}
                  </Text>
                ) : null}
                <Row spacing="1.5u" wrap="wrap" constrainChildren={false}>
                  <ImageTextSummary states={draft.elements.map(texts.stateOf)} />
                </Row>
              </Rows>
            </Box>
          ) : null}
          <VideoTextList {...texts} elements={draft.elements} disabled={isBusy} />
          {canEdit && draft.elements.length ? (
            <Box paddingX="2u" paddingY="1.5u">
              <VideoTextKeys />
            </Box>
          ) : null}
        </TabsContent>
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
      </Tabs>
    </ViewOnlyFields>
  );
}
