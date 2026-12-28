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
import { defineRule } from "@oxlint/plugins";

const APP_ICONS = "@/components/ui/app-icons";

/** Icons that look almost the same as one we already use, and the one to use. */
const NEAR_TWINS: Record<string, string> = {
  ArrowUpRightIcon: "ArrowSquareOutIcon for a link that leaves the app, or ArrowRightIcon",
  BookmarkSimpleIcon: "BookmarkIcon",
  BookOpenIcon: "ArticleIcon for documentation, or GlossariesIcon from " + APP_ICONS,
  BooksIcon: "GlossariesIcon from " + APP_ICONS,
  CalendarIcon: "CalendarBlankIcon",
  CodeSimpleIcon: "CodeIcon",
  CopySimpleIcon: "CopyIcon",
  FunnelIcon: "FunnelSimpleIcon",
  GearSixIcon: "GearIcon",
  GlobeHemisphereWestIcon: "GlobeIcon",
  GlobeSimpleIcon: "GlobeIcon",
  ImageSquareIcon: "ImageIcon",
  LinkSimpleIcon: "LinkIcon",
  LockIcon: "PadlockIcon from " + APP_ICONS,
  LockOpenIcon: "OpenPadlockIcon from " + APP_ICONS,
  LockSimpleIcon: "PadlockIcon from " + APP_ICONS,
  LockSimpleOpenIcon: "OpenPadlockIcon from " + APP_ICONS,
  MegaphoneSimpleIcon: "MegaphoneIcon",
  PaperPlaneTiltIcon: "PaperPlaneRightIcon",
  PencilSimpleLineIcon: "PencilSimpleIcon",
  PlugsConnectedIcon: "PlugIcon",
  PlugsIcon: "PlugIcon",
  RocketIcon: "ReleasesIcon from " + APP_ICONS,
  SidebarIcon: "SidebarSimpleIcon",
  StopIcon: "StopCircleIcon",
  TrayIcon: "InboxIcon from " + APP_ICONS,
};

/** Icons that stand for one feature or status, and its name in the shared list. */
const SHARED_LIST: Record<string, string> = {
  AirplaneTiltIcon: "AwayIcon",
  AlarmIcon: "OverdueIcon",
  BookBookmarkIcon: "DictionariesIcon",
  BookOpenTextIcon: "GlossariesIcon",
  CalendarCheckIcon: "HasTimeIcon",
  CircleHalfIcon: "InProgressIcon",
  ExamIcon: "QaIcon",
  LightningIcon: "AutomationsIcon",
  LockKeyIcon: "PadlockIcon",
  LockKeyOpenIcon: "OpenPadlockIcon",
  RocketLaunchIcon: "ReleasesIcon",
  ScrollIcon: "GuidelineIcon",
  TicketIcon: "QueriesIcon",
};

/** Arrows and carets that keep pointing one way, and the ones that turn in right-to-left languages. */
const DIRECTIONS: Record<string, string> = {
  ArrowLeftIcon: "BackIcon",
  ArrowRightIcon: "ForwardIcon",
  CaretLeftIcon: "PreviousIcon",
  CaretRightIcon: "NextIcon, or DisclosureIcon for a section that opens,",
};

function messageFor(name: string): string | null {
  if (Object.hasOwn(NEAR_TWINS, name)) {
    return `${name} looks almost the same as an icon we already use. Use ${NEAR_TWINS[name]}.`;
  }
  if (Object.hasOwn(SHARED_LIST, name)) {
    return `${name} stands for one feature or status. Use ${SHARED_LIST[name]} from ${APP_ICONS}, or another icon if you mean something else.`;
  }
  if (Object.hasOwn(DIRECTIONS, name)) {
    return `${name} points the wrong way in right-to-left languages. Use ${DIRECTIONS[name]} from ${APP_ICONS}.`;
  }
  return null;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "One icon per meaning: no near twins, and feature icons from the shared list.",
    },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        const source = node.source.value;
        if (source !== "@phosphor-icons/react" && !source.startsWith("@phosphor-icons/react/")) {
          return;
        }
        for (const specifier of node.specifiers) {
          if (specifier.type !== "ImportSpecifier") continue;
          const imported =
            specifier.imported.type === "Identifier"
              ? specifier.imported.name
              : specifier.imported.value;
          const message = messageFor(imported);
          if (message) context.report({ node: specifier, message });
        }
      },
    };
  },
});
