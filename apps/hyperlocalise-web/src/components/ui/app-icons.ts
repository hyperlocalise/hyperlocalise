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

/*
 * One icon for each feature and status, named after what it stands for. Use these instead of the
 * Phosphor name, so that a feature looks the same in the menu, lists, the editor and the Inbox.
 * Work done by an agent has `UnicornIcon`. DESIGN.md > Icons has the rules.
 *
 * They come from the `/ssr` entry, which works in server and client components.
 */

/** Features, as the left menu shows them. */
export {
  ArrowsClockwiseIcon as SyncIcon,
  BellIcon as InboxIcon,
  BookBookmarkIcon as DictionariesIcon,
  BookOpenTextIcon as GlossariesIcon,
  BrowsersIcon as UxAuditIcon,
  ChartBarIcon as ReportsIcon,
  DatabaseIcon as TranslationMemoriesIcon,
  ExamIcon as QaIcon,
  FileTextIcon as ProjectFilesIcon,
  FolderSimpleIcon as ProjectsIcon,
  GearIcon as SettingsIcon,
  GitBranchIcon as BranchesIcon,
  ImagesIcon as ScreenshotsIcon,
  LightningIcon as AutomationsIcon,
  ListChecksIcon as JobsIcon,
  NotePencilIcon as ContentEditorIcon,
  RocketLaunchIcon as ReleasesIcon,
  ScrollIcon as GuidelineIcon,
  SquaresFourIcon as OverviewIcon,
  TicketIcon as QueriesIcon,
} from "@phosphor-icons/react/ssr";

/** Where a number comes from. `Estimate` and `NumberSource` show them. */
export {
  ApproximateEqualsIcon as EstimatedIcon,
  RulerIcon as MeasuredIcon,
} from "@phosphor-icons/react/ssr";

/** Features and things without a place in the left menu. */
export {
  AirplaneTiltIcon as AwayIcon,
  BuildingOfficeIcon as WorkspaceIcon,
  CalendarCheckIcon as HasTimeIcon,
  ChatCircleIcon as ChatIcon,
  ChatTextIcon as CommentIcon,
  ClockCounterClockwiseIcon as ActivityIcon,
  PlugIcon as IntegrationsIcon,
  UploadSimpleIcon as ImportIcon,
  UserIcon as PersonIcon,
  UsersIcon as MembersIcon,
  UsersThreeIcon as TeamsIcon,
} from "@phosphor-icons/react/ssr";

/** Statuses. `StatusBadge` and `StatusMark` show them in the right color. */
export {
  CancelledIcon,
  DoneIcon,
  FailedIcon,
  InProgressIcon,
  NeedsReviewIcon,
  ProblemIcon,
  QueuedIcon,
} from "./status-icons";
export {
  AlarmIcon as OverdueIcon,
  FireIcon as UrgentIcon,
  LockKeyIcon as PadlockIcon,
  LockKeyOpenIcon as OpenPadlockIcon,
} from "@phosphor-icons/react/ssr";

/** Back, forward and open. They turn around in right-to-left languages. */
export { BackIcon, DisclosureIcon, ForwardIcon, NextIcon, PreviousIcon } from "./direction-icons";
