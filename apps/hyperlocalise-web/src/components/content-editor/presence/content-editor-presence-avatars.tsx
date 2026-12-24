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
import { List } from "@/components/ui/list";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import { AvatarGroup, AvatarGroupCount } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { ContentEditorCommentAvatar } from "../editor/content-editor-comment-avatar";
import { useContentEditorLiveSync } from "../project-file/live-sync/content-editor-live-sync-context";
import { useContentEditorWorkspace } from "../workspace/content-editor-workspace-context";
import type { ContentEditorPresencePerson } from "./content-editor-presence-store";
import { contentEditorPresenceMessages as messages } from "./content-editor-presence.messages";
import { usePresenceNames } from "./use-presence-names";

const HEADER_AVATARS = 3;
const ROW_AVATARS = 2;

function PresenceAvatarGroup({
  people,
  limit,
}: {
  people: readonly ContentEditorPresencePerson[];
  limit: number;
}) {
  const intl = useIntl();
  return (
    <AvatarGroup aria-hidden>
      {people.slice(0, limit).map((person) => (
        <ContentEditorCommentAvatar
          key={person.userId}
          author={person.name}
          authorUserId={person.userId}
        />
      ))}
      {people.length > limit ? (
        <AvatarGroupCount>
          {intl.formatMessage(messages.more, { count: people.length - limit })}
        </AvatarGroupCount>
      ) : null}
    </AvatarGroup>
  );
}

function LabelledAvatars({
  people,
  limit,
  label,
}: {
  people: readonly ContentEditorPresencePerson[];
  limit: number;
  label: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Text tagName="span" size="inherit" />}>
        <PresenceAvatarGroup people={people} limit={limit} />
        <VisuallyHidden>{label}</VisuallyHidden>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Everyone else in the open file and language, in the editor's header. */
export const ContentEditorPresenceHeaderAvatars = observer(
  function ContentEditorPresenceHeaderAvatars() {
    // Reads the store through a method: the React Compiler would cache its answer.
    "use no memo";
    const intl = useIntl();
    const { nameOf, namesOf } = usePresenceNames();
    const { page, presence } = useContentEditorWorkspace();
    const people = presence?.peopleIn(page.targetLocale) ?? [];
    if (people.length === 0) return null;
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 shrink-0 px-1"
              aria-label={intl.formatMessage(messages.inFile, { names: namesOf(people) })}
            />
          }
        >
          <PresenceAvatarGroup people={people} limit={HEADER_AVATARS} />
        </TooltipTrigger>
        <TooltipContent side="bottom">
          <List spacing="0">
            {people.map((person) => (
              <Box tagName="li" key={person.userId} dir="auto">
                {nameOf(person)}
              </Box>
            ))}
          </List>
        </TooltipContent>
      </Tooltip>
    );
  },
);

/** Who is on a string, for the narrow queue, whose rows have no translation to put a border on. */
export const ContentEditorPresenceRowAvatars = observer(function ContentEditorPresenceRowAvatars({
  segmentId,
  targetLocale,
}: {
  segmentId: string;
  targetLocale: string;
}) {
  // Reads the store through a method: the React Compiler would cache its answer.
  "use no memo";
  const intl = useIntl();
  const { namesOf } = usePresenceNames();
  const people = useContentEditorLiveSync()?.presence.peopleOn([segmentId], targetLocale) ?? [];
  if (people.length === 0) return null;
  const label = intl.formatMessage(messages.onString, {
    names: namesOf(people),
    count: people.length,
  });
  return <LabelledAvatars people={people} limit={ROW_AVATARS} label={label} />;
});

/** Everyone else in a document that is edited as a whole, wherever in it they are. */
export const ContentEditorPresenceDocumentAvatars = observer(
  function ContentEditorPresenceDocumentAvatars({
    fileId,
    targetLocale,
  }: {
    fileId: string;
    targetLocale: string;
  }) {
    // Reads the store through a method: the React Compiler would cache its answer.
    "use no memo";
    const intl = useIntl();
    const { namesOf } = usePresenceNames();
    const people = useContentEditorLiveSync()?.presence.peopleInFile(fileId, targetLocale) ?? [];
    if (people.length === 0) return null;
    const label = intl.formatMessage(messages.onDocument, {
      names: namesOf(people),
      count: people.length,
    });
    return <LabelledAvatars people={people} limit={HEADER_AVATARS} label={label} />;
  },
);
