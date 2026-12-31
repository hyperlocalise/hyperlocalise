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
import { definePlugin } from "@oxlint/plugins";

import dialogShape from "./rules/dialog-shape.ts";
import ownPagesSameTab from "./rules/own-pages-same-tab.ts";
import personAvatar from "./rules/person-avatar.ts";
import viewOnlyFields from "./rules/view-only-fields.ts";
import startEndClasses from "./rules/start-end-classes.ts";
import oneName from "./rules/one-name.ts";
import failureMessageOpening from "./rules/failure-message-opening.ts";
import fileKindIcon from "./rules/file-kind-icon.ts";
import groupSpacing from "./rules/group-spacing.ts";
import motionTokens from "./rules/motion-tokens.ts";
import noBreakAll from "./rules/no-break-all.ts";
import noFadedContent from "./rules/no-faded-content.ts";
import semanticColors from "./rules/semantic-colors.ts";
import smallText from "./rules/small-text.ts";
import noHandMadeHistory from "./rules/no-hand-made-history.ts";
import noHandMadeListTable from "./rules/no-hand-made-list-table.ts";
import noLoadingWords from "./rules/no-loading-words.ts";
import noHandMadeReorder from "./rules/no-hand-made-reorder.ts";
import noHandMadeScrollList from "./rules/no-hand-made-scroll-list.ts";
import noHandMadeSelectionBar from "./rules/no-hand-made-selection-bar.ts";
import noHardCodedText from "./rules/no-hard-coded-text.ts";
import noHandMadeSidePanel from "./rules/no-hand-made-side-panel.ts";
import noHoverOnly from "./rules/no-hover-only.ts";
import noEmDashCopy from "./rules/no-em-dash-copy.ts";
import aiButtonCost from "./rules/ai-button-cost.ts";
import oneChartLook from "./rules/one-chart-look.ts";
import noHandTypedDash from "./rules/no-hand-typed-dash.ts";
import noNameWithoutRole from "./rules/no-name-without-role.ts";
import noNativeTitleTooltip from "./rules/no-native-title-tooltip.ts";
import noPageImports from "./rules/no-page-imports.ts";
import noNestedCards from "./rules/no-nested-cards.ts";
import noOutsetStateIndicators from "./rules/no-outset-state-indicators.ts";
import noRawHtml from "./rules/no-raw-html.ts";
import noSparklesIcon from "./rules/no-sparkles-icon.ts";
import noSuccessToast from "./rules/no-success-toast.ts";
import noWideFixedWidth from "./rules/no-wide-fixed-width.ts";
import oneChangedText from "./rules/one-changed-text.ts";
import oneChoiceControl from "./rules/one-choice-control.ts";
import oneDateLook from "./rules/one-date-look.ts";
import oneNothingFound from "./rules/one-nothing-found.ts";
import oneOptionalMark from "./rules/one-optional-mark.ts";
import oneSearchMark from "./rules/one-search-mark.ts";
import iconSize from "./rules/icon-size.ts";
import oneIconPerMeaning from "./rules/one-icon-per-meaning.ts";
import oneUnicorn from "./rules/one-unicorn.ts";
import packageBoundaries from "./rules/package-boundaries.ts";
import requireCenteredScrollGutter from "./rules/require-centered-scroll-gutter.ts";
import requireFieldName from "./rules/require-field-name.ts";
import requireFormatLocale from "./rules/require-format-locale.ts";
import requireIconButtonName from "./rules/require-icon-button-name.ts";
import messageTextChips from "./rules/message-text-chips.ts";
import requireLanguageCue from "./rules/require-language-cue.ts";
import requirePlural from "./rules/require-plural.ts";
import requireTextLanguage from "./rules/require-text-language.ts";
import requireTitleRole from "./rules/require-title-role.ts";
import saveStatesItsBase from "./rules/save-states-its-base.ts";
import spacingSteps from "./rules/spacing-steps.ts";
import tablePhoneLayout from "./rules/table-phone-layout.ts";
import statusBadge from "./rules/status-badge.ts";
import titlePairs from "./rules/title-pairs.ts";
import translationFieldPresence from "./rules/translation-field-presence.ts";

// Our own UI rules, shared in spirit with Iris's tools/oxlint-plugin-iris.
export default definePlugin({
  meta: { name: "hyperlocalise" },
  rules: {
    "view-only-fields": viewOnlyFields,
    "own-pages-same-tab": ownPagesSameTab,
    "person-avatar": personAvatar,
    "dialog-shape": dialogShape,
    "failure-message-opening": failureMessageOpening,
    "one-name": oneName,
    "file-kind-icon": fileKindIcon,
    "group-spacing": groupSpacing,
    "no-hand-made-history": noHandMadeHistory,
    "no-hand-made-list-table": noHandMadeListTable,
    "no-loading-words": noLoadingWords,
    "no-hand-made-reorder": noHandMadeReorder,
    "no-hand-made-scroll-list": noHandMadeScrollList,
    "no-hand-made-selection-bar": noHandMadeSelectionBar,
    "ai-button-cost": aiButtonCost,
    "one-chart-look": oneChartLook,
    "no-hand-typed-dash": noHandTypedDash,
    "no-hard-coded-text": noHardCodedText,
    "no-hand-made-side-panel": noHandMadeSidePanel,
    "no-hover-only": noHoverOnly,
    "no-em-dash-copy": noEmDashCopy,
    "no-name-without-role": noNameWithoutRole,
    "no-native-title-tooltip": noNativeTitleTooltip,
    "no-nested-cards": noNestedCards,
    "no-page-imports": noPageImports,
    "no-outset-state-indicators": noOutsetStateIndicators,
    "no-raw-html": noRawHtml,
    "no-sparkles-icon": noSparklesIcon,
    "no-success-toast": noSuccessToast,
    "no-wide-fixed-width": noWideFixedWidth,
    "start-end-classes": startEndClasses,
    "one-changed-text": oneChangedText,
    "one-choice-control": oneChoiceControl,
    "one-date-look": oneDateLook,
    "one-nothing-found": oneNothingFound,
    "one-optional-mark": oneOptionalMark,
    "one-search-mark": oneSearchMark,
    "icon-size": iconSize,
    "one-icon-per-meaning": oneIconPerMeaning,
    "one-unicorn": oneUnicorn,
    "package-boundaries": packageBoundaries,
    "require-centered-scroll-gutter": requireCenteredScrollGutter,
    "require-field-name": requireFieldName,
    "require-format-locale": requireFormatLocale,
    "require-icon-button-name": requireIconButtonName,
    "message-text-chips": messageTextChips,
    "require-language-cue": requireLanguageCue,
    "require-plural": requirePlural,
    "require-text-language": requireTextLanguage,
    "require-title-role": requireTitleRole,
    "save-states-its-base": saveStatesItsBase,
    "spacing-steps": spacingSteps,
    "table-phone-layout": tablePhoneLayout,
    "status-badge": statusBadge,
    "motion-tokens": motionTokens,
    "no-break-all": noBreakAll,
    "no-faded-content": noFadedContent,
    "semantic-colors": semanticColors,
    "small-text": smallText,
    "title-pairs": titlePairs,
    "translation-field-presence": translationFieldPresence,
  },
});
