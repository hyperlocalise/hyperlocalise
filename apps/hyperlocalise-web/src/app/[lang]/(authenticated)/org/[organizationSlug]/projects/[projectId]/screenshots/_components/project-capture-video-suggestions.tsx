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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { MessageText } from "@/components/content-editor/message-format/message-text";
import { Button } from "@/components/ui/button";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { OperationProgress } from "@/components/ui/operation-progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import type {
  ProjectCaptureAcceptedSuggestion,
  ProjectCaptureSuggestedString,
  ProjectCaptureVideoSuggestion,
  ProjectCaptureVideoSuggestionsResponse,
} from "@/lib/visual-context/project-captures.types";
import { formatVideoTime } from "@/lib/visual-context/video-captions";
import type { VideoScanProgress } from "@/lib/visual-context/video-scan-frames";

import { ProjectCaptureStringSearch } from "./project-capture-bindings-dialog";
import { projectCaptureVideoDialogMessages } from "./project-capture-video-dialog.messages";
import { SectionHeading } from "./project-capture-video-section-heading";
import { projectCaptureVideoSuggestionsMessages as messages } from "./project-capture-video-suggestions.messages";
import { parseVideoTimeRange, VideoTimeRangeFields } from "./project-capture-video-time-range";
import type { ProjectScreenshotKeyOption } from "./project-screenshots-match-dialog";

/** From here a single match differs from the string by a misread letter at most. */
const CLEAR_MATCH_CONFIDENCE = 0.9;

export type ProjectCaptureVideoSuggestionsProps = {
  search: ProjectCaptureVideoSuggestionsResponse;
  /** This window reads or uploads the recording's pictures; null when it doesn't. */
  progress: VideoScanProgress | null;
  onSearch: () => void;
  /** Stops reading the recording. */
  onStop: () => void;
  onAccept: (suggestions: ProjectCaptureAcceptedSuggestion[]) => void;
  onDismiss: (suggestionId: string) => void;
  durationMs: number;
  /** A change is being saved. Changes are saved one at a time. */
  isSaving: boolean;
  onSeek: (ms: number) => void;
  /** The player's time, as the time fields show it. */
  currentTime: () => string;
  onSearchKeys: (search: string, signal: AbortSignal) => Promise<ProjectScreenshotKeyOption[]>;
};

export function isVideoScanRunning(search: ProjectCaptureVideoSuggestionsResponse | undefined) {
  return search?.scan?.status === "queued" || search?.scan?.status === "in_progress";
}

/** One string fits, and the text on screen reads the same. */
function isClearMatch({ candidates }: ProjectCaptureVideoSuggestion) {
  return candidates.length === 1 && candidates[0]!.confidence >= CLEAR_MATCH_CONFIDENCE;
}

const asSuggested = ({
  id,
  startMs,
  endMs,
  candidates,
}: ProjectCaptureVideoSuggestion): ProjectCaptureAcceptedSuggestion => ({
  id,
  startMs,
  endMs,
  translationKeyId: candidates[0]!.translationKeyId,
});

const FAILED_REASONS: Record<string, MessageDescriptor> = {
  too_many_strings: messages.failedTooManyStrings,
  ai_disabled: messages.failedAiDisabled,
};

/** Strings found in a recording's pictures, for a person to accept, correct or dismiss. */
export function ProjectCaptureVideoSuggestions(props: ProjectCaptureVideoSuggestionsProps) {
  const { search, progress, isSaving, onAccept } = props;
  const intl = useIntl();
  const { scan, suggestions, available } = search;
  const searching = isVideoScanRunning(search);
  if (!available && !searching && suggestions.length === 0) return null;
  const clear = suggestions.filter(isClearMatch);

  return (
    <Rows tagName="section" spacing="1u">
      <Row spacing="1.5u" alignX="spaceBetween" alignY="start">
        <SectionHeading title={messages.title} help={messages.help} />
        {available && !progress && !searching ? (
          <Button size="sm" variant="outline" onClick={props.onSearch}>
            <FormattedMessage
              {...(scan?.status === "completed" ? messages.searchAgain : messages.search)}
            />
          </Button>
        ) : null}
      </Row>
      {progress?.phase === "reading" ? (
        <OperationProgress
          key="reading"
          label={<FormattedMessage {...messages.reading} />}
          completed={progress.completed}
          total={progress.total}
          slowHint={<FormattedMessage {...messages.readingSlow} />}
          onStop={props.onStop}
        />
      ) : progress ? (
        <OperationProgress key="uploading" label={<FormattedMessage {...messages.uploading} />} />
      ) : searching ? (
        <OperationProgress
          key="searching"
          label={<FormattedMessage {...messages.searching} />}
          slowHint={<FormattedMessage {...messages.searchingSlow} />}
        />
      ) : scan?.status === "failed" ? (
        <FailureNotice
          title={intl.formatMessage(messages.failed)}
          reason={intl.formatMessage(FAILED_REASONS[scan.error ?? ""] ?? messages.failedReason)}
        />
      ) : null}
      {suggestions.length > 0 ? (
        <>
          <Row spacing="1u" alignX="spaceBetween" alignY="center">
            <Text size="small" tone="subtle" role="status">
              <FormattedMessage {...messages.countToCheck} values={{ count: suggestions.length }} />
            </Text>
            {clear.length > 1 ? (
              <Button
                size="sm"
                variant="outline"
                disabled={isSaving}
                onClick={() => onAccept(clear.map(asSuggested))}
              >
                <FormattedMessage {...messages.acceptClear} values={{ count: clear.length }} />
              </Button>
            ) : null}
          </Row>
          <List variant="divided" density="compact" frame="outline">
            {suggestions.map((suggestion) => (
              <SuggestionRow key={suggestion.id} {...props} suggestion={suggestion} />
            ))}
          </List>
        </>
      ) : scan?.status === "completed" && !progress ? (
        <Text size="small" tone="subtle" role="status">
          <FormattedMessage {...messages.nothingLeft} />
        </Text>
      ) : null}
    </Rows>
  );
}

function stringPath({ sourcePath, key }: ProjectCaptureSuggestedString) {
  return sourcePath ? `${sourcePath} · ${key}` : key;
}

function SuggestionRow({
  suggestion,
  durationMs,
  isSaving,
  onAccept,
  onDismiss,
  onSeek,
  currentTime,
  onSearchKeys,
}: ProjectCaptureVideoSuggestionsProps & { suggestion: ProjectCaptureVideoSuggestion }) {
  const intl = useIntl();
  const { candidates } = suggestion;
  const [chosenId, setChosenId] = useState(candidates[0]!.translationKeyId);
  const [editing, setEditing] = useState(false);
  const times = {
    start: formatVideoTime(suggestion.startMs),
    end: formatVideoTime(suggestion.endMs),
  };
  const [typed, setTyped] = useState(times);

  const chosen =
    candidates.find(({ translationKeyId }) => translationKeyId === chosenId) ?? candidates[0]!;
  const about = { text: chosen.sourceText, start: times.start };
  // Times nobody changed are kept exactly: the fields show tenths.
  const isTimeChanged = editing && (typed.start !== times.start || typed.end !== times.end);
  const range = isTimeChanged
    ? parseVideoTimeRange(typed, durationMs)
    : { startMs: suggestion.startMs, endMs: suggestion.endMs };
  const accept = (translationKeyId: string) => {
    if (range) onAccept([{ id: suggestion.id, translationKeyId, ...range }]);
  };

  return (
    <ListItem>
      <Rows spacing="1u">
        <Row spacing="1u" alignY="center">
          <Button
            size="compact"
            variant="outline"
            font="mono"
            aria-label={intl.formatMessage(projectCaptureVideoDialogMessages.seekTo, times)}
            onClick={() => onSeek(suggestion.startMs)}
          >
            <FormattedMessage {...projectCaptureVideoDialogMessages.timeRange} values={times} />
          </Button>
          <Column alignY="center">
            {candidates.length > 1 ? (
              <Select
                value={chosen.translationKeyId}
                disabled={isSaving}
                onValueChange={(value) => {
                  if (typeof value === "string") setChosenId(value);
                }}
              >
                <SelectTrigger
                  aria-label={intl.formatMessage(messages.stringChoice, { start: times.start })}
                  width="full"
                >
                  <SelectValue>
                    <MessageText text={chosen.sourceText} />
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {candidates.map((candidate) => (
                    <SelectItem key={candidate.translationKeyId} value={candidate.translationKeyId}>
                      <Rows spacing="0">
                        <Text tagName="span" lineClamp={1} size="small">
                          <MessageText text={candidate.sourceText} />
                        </Text>
                        <Text tagName="span" lineClamp={1} font="mono" size="xsmall" tone="subtle">
                          {stringPath(candidate)}
                        </Text>
                      </Rows>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Tooltip whenTruncated>
                <TooltipTrigger render={<Text lineClamp={1} size="small" />}>
                  <MessageText text={chosen.sourceText} />
                </TooltipTrigger>
                <TooltipContent>{chosen.sourceText}</TooltipContent>
              </Tooltip>
            )}
            <Text lineClamp={1} font="mono" size="xsmall" tone="subtle">
              {stringPath(chosen)}
            </Text>
          </Column>
          <Badge intent={isClearMatch(suggestion) ? "success" : "warning"} appearance="outline">
            <FormattedMessage
              {...(isClearMatch(suggestion) ? messages.clearMatch : messages.needsCheck)}
            />
          </Badge>
        </Row>
        <Row spacing="1u" alignX="end">
          <Button
            size="sm"
            variant="ghost"
            disabled={isSaving}
            aria-label={intl.formatMessage(messages.dismissLabel, about)}
            onClick={() => onDismiss(suggestion.id)}
          >
            <FormattedMessage {...messages.dismiss} />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={editing}
            aria-label={intl.formatMessage(messages.editLabel, about)}
            onClick={() => setEditing((current) => !current)}
          >
            <FormattedMessage {...messages.edit} />
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={isSaving || range === null}
            aria-label={intl.formatMessage(messages.acceptLabel, about)}
            onClick={() => accept(chosen.translationKeyId)}
          >
            <FormattedMessage {...messages.accept} />
          </Button>
        </Row>
        {editing ? (
          <Box display="flex" flexDirection="column" spacing="1u">
            <Text size="xsmall" tone="subtle">
              <FormattedMessage {...messages.editHelp} />
            </Text>
            <VideoTimeRangeFields
              value={typed}
              onChange={setTyped}
              durationMs={durationMs}
              currentTime={currentTime}
            />
            <ProjectCaptureStringSearch
              initial=""
              disabled={isSaving || range === null}
              onSearchKeys={onSearchKeys}
              onPick={accept}
            />
          </Box>
        ) : null}
      </Rows>
    </ListItem>
  );
}
