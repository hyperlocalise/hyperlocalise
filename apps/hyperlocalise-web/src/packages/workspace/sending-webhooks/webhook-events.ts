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
import {
  ArrowsLeftRightIcon,
  CalendarBlankIcon,
  CheckIcon,
  PencilSimpleIcon,
  PlusIcon,
  TranslateIcon,
  TrashIcon,
  type Icon,
} from "@phosphor-icons/react";
import type { MessageDescriptor } from "react-intl";

import {
  CommentIcon,
  ImportIcon,
  PersonIcon,
  ProjectFilesIcon,
  ProjectsIcon,
  QueriesIcon,
  UrgentIcon,
} from "@/components/ui/app-icons";
import type { WebhookEventType } from "@/lib/outbound-webhooks/webhook-event-types";

import { webhooksPageContentMessages as messages } from "./webhooks.messages";

/** The name and icon of each event that a webhook endpoint can get. */
export const WEBHOOK_EVENTS: Record<WebhookEventType, { label: MessageDescriptor; icon: Icon }> = {
  "job.created": { label: messages.eventCreated, icon: PlusIcon },
  "job.status_changed": { label: messages.eventStatusChanged, icon: ArrowsLeftRightIcon },
  "job.assignee_changed": { label: messages.eventAssigneeChanged, icon: PersonIcon },
  "job.due_date_changed": { label: messages.eventDueDateChanged, icon: CalendarBlankIcon },
  "job.urgency_changed": { label: messages.eventUrgencyChanged, icon: UrgentIcon },
  "job.details_changed": { label: messages.eventDetailsChanged, icon: PencilSimpleIcon },
  "source_file.uploaded": { label: messages.eventSourceFileUploaded, icon: ImportIcon },
  "string.added": { label: messages.eventStringAdded, icon: PlusIcon },
  "string.updated": { label: messages.eventStringUpdated, icon: PencilSimpleIcon },
  "string.deleted": { label: messages.eventStringDeleted, icon: TrashIcon },
  "translation.updated": { label: messages.eventTranslationUpdated, icon: TranslateIcon },
  "translation.approved": { label: messages.eventTranslationApproved, icon: CheckIcon },
  "translation.deleted": { label: messages.eventTranslationDeleted, icon: TrashIcon },
  "comment.added": { label: messages.eventCommentAdded, icon: CommentIcon },
  "query.added": { label: messages.eventQueryAdded, icon: QueriesIcon },
  "file.translated": { label: messages.eventFileTranslated, icon: ProjectFilesIcon },
  "file.approved": { label: messages.eventFileApproved, icon: ProjectFilesIcon },
  "project.translated": { label: messages.eventProjectTranslated, icon: ProjectsIcon },
  "project.approved": { label: messages.eventProjectApproved, icon: ProjectsIcon },
};
