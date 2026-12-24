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
import { defineMessages } from "react-intl";

export const distributionDeliveryMessages = defineMessages({
  tab: {
    defaultMessage: "Delivery",
    id: "Ht2yZnn6Jg",
    description: "Tab with the languages apps may load and how app locales map to them",
  },
  availabilityTitle: {
    defaultMessage: "Language availability",
    id: "wJOsS7lfFR",
    description: "Heading of the list of languages apps may load",
  },
  enabledCount: {
    defaultMessage: "{enabled, number} of {total, number} on",
    id: "7pchuVVEQU",
    description: "Badge with how many languages are turned on",
  },
  openMapping: {
    defaultMessage: "Language mapping",
    id: "vbcat2OPP+",
    description: "Button and heading for the rules that map app locales to languages",
  },
  availabilityHelp: {
    defaultMessage:
      "Apps pick up a change when they next refresh the manifest. Cached copies can last up to an hour, and an app keeps the strings it has already loaded. Turning a language off keeps its files public.",
    id: "qKCxMR3+uv",
    description: "When a change to language availability reaches apps",
  },
  unreleasedHelp: {
    defaultMessage: "Nothing is live yet. These settings apply from the first release.",
    id: "tk/ksJH2y0",
    description: "Shown above the languages before the first release",
  },
  columnLanguage: {
    defaultMessage: "Language",
    id: "h2j+5HV4P4",
    description: "Table column",
  },
  columnDisplayName: {
    defaultMessage: "Display name",
    id: "X/nxocM5q2",
    description: "Table column with the name set for a language",
  },
  columnStrings: {
    defaultMessage: "Live strings",
    id: "DtbJcXLhNm",
    description: "Table column with the number of strings in the live release",
  },
  columnAvailability: {
    defaultMessage: "Availability",
    id: "p/WK7VIWpj",
    description: "Table column",
  },
  displayNameHelp: {
    defaultMessage: "Display names are saved here for your team. Apps do not receive them yet.",
    id: "DHb0SCfYSx",
    description: "Explains that display names are not in the manifest",
  },
  noDisplayName: {
    defaultMessage: "Not set",
    id: "brmFC3tbZB",
    description: "No display name was set for a language",
  },
  editDisplayName: {
    defaultMessage: "Edit display name for {language}",
    id: "9npTJ3afYV",
    description: "Accessible name of the edit button of a display name",
  },
  on: {
    defaultMessage: "On",
    id: "4U635OqhcX",
    description: "A language apps may load",
  },
  off: {
    defaultMessage: "Off",
    id: "k5EaEioWff",
    description: "A language apps may not load",
  },
  updating: {
    defaultMessage: "Updating…",
    id: "s3g6UrPDzv",
    description: "Shown next to a switch while its change is saved",
  },
  required: {
    defaultMessage: "Required",
    id: "NwevhzjkNS",
    description: "Badge on the last language that is turned on",
  },
  switchLabel: {
    defaultMessage: "Apps can load {language}",
    id: "/1e7GJvXjq",
    description: "Accessible name of the availability switch",
  },
  nextRelease: {
    defaultMessage: "Next release",
    id: "9Z6/tbrmX9",
    description: "Badge on something apps get only after the next release",
  },
  dropped: {
    defaultMessage: "Removed in next release",
    id: "dcodXuDpNo",
    description: "Badge on a live language that the saved settings no longer have",
  },
  lastTitle: {
    defaultMessage: "{language} is the last language that is on",
    id: "sVHFOTep0w",
    description: "Title of the notice about the only language turned on",
  },
  lastDescription: {
    defaultMessage: "Turn on another language before you turn off {language}.",
    id: "ia4Yh54VWh",
    description: "Text of the notice about the only language turned on",
  },
  lastLiveDescription: {
    defaultMessage:
      "Apps have no other language yet. Release another language before you turn off {language}.",
    id: "DlHvwBH/gs",
    description: "Text of the notice when no other language is in the live release",
  },
  failedOnTitle: {
    defaultMessage: "{language} is still on",
    id: "irCadbb0Z/",
    description: "Title after turning a language off failed",
  },
  failedOffTitle: {
    defaultMessage: "{language} is still off",
    id: "BKB9RG6vW+",
    description: "Title after turning a language on failed",
  },
  unconfirmedTitle: {
    defaultMessage: "Couldn't confirm the change to {language}",
    id: "d1x8UfqLHf",
    description: "Title when no answer came back for an availability change",
  },
  unconfirmedDescription: {
    defaultMessage:
      "The connection was lost. The switch shows the last known setting. Try again to be sure.",
    id: "VEUzp9I/5K",
    description: "Text when no answer came back for an availability change",
  },
  retry: {
    defaultMessage: "Try again",
    id: "VpQc7bi2BF",
    description: "Button that repeats a failed action",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the delivery settings.",
    id: "hZ982XP7u7",
    description: "Error on the Delivery tab",
  },
  turnedOff: {
    defaultMessage: "{language} is off. Apps stop loading it after their next manifest refresh.",
    id: "PSjm3dUMS3",
    description: "Toast after turning a language off",
  },
  turnedOn: {
    defaultMessage: "{language} is on. Apps can load it after their next manifest refresh.",
    id: "WZbXx8yy6X",
    description: "Toast after turning a language on",
  },
  savedForNextRelease: {
    defaultMessage: "Saved. {language} follows this setting from the next release.",
    id: "p2c/gBiq3e",
    description: "Toast after changing a language that is not live",
  },
  purgeFailed: {
    defaultMessage: "Couldn't clear the CDN cache",
    id: "BFKp4GjY3S",
    description:
      "Title of the message above the languages when the cache was not cleared after an availability change",
  },
  purgeFailedReason: {
    defaultMessage:
      "Your change is saved, but apps may get the previous languages for up to an hour.",
    id: "mg62WKvGcr",
    description: "What it means that the CDN cache was not cleared after an availability change",
  },
  undo: {
    defaultMessage: "Undo",
    id: "eNdutEQq2e",
    description: "Button in a toast that turns a language back on",
  },
  disableTitle: {
    defaultMessage: "Turn off {language}?",
    id: "slISW15/co",
    description: "Title of the dialog that turns a language off",
  },
  disableLive: {
    defaultMessage:
      "Apps using {distribution} stop loading {language} after their next manifest refresh. {count, plural, one {Its # string stays} other {All # strings stay}} in release {release, number}.",
    id: "LHVy4SMjPN",
    description: "Effect of turning a live language off",
  },
  disableNotLive: {
    defaultMessage: "{language} is not live yet. It stays off when the next release publishes it.",
    id: "KlVag8q/Dh",
    description: "Effect of turning off a language that is not in the live release",
  },
  affectedRequests: {
    defaultMessage: "Affected app requests",
    id: "E7x8iokMsm",
    description: "Heading of the list of app locales that change",
  },
  requestFallsBackTo: {
    defaultMessage: "{requested} will get {locale}",
    id: "6eppWlQFH5",
    description: "What an app locale gets after a language is turned off",
  },
  requestBundled: {
    defaultMessage: "{requested} will get the strings bundled in the app, if it has them",
    id: "RGyA91imMR",
    description: "What an app locale gets after a language is turned off and nothing else matches",
  },
  disableConfirm: {
    defaultMessage: "Turn off {language}",
    id: "5XMdptwnzN",
    description: "Button that turns a language off",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "HwWFGIzuMD",
    description: "Button that closes a dialog",
  },
  nameTitle: {
    defaultMessage: "Edit display name",
    id: "P72KXq0h8V",
    description: "Title of the dialog that edits a display name",
  },
  nameDescription: {
    defaultMessage: "The name of {locale} in {distribution}. Release content stays the same.",
    id: "suqg0pGAKh",
    description: "Text of the dialog that edits a display name",
  },
  nameLabel: {
    defaultMessage: "Display name",
    id: "lFeLZFZQnD",
    description: "Label of the display name field",
  },
  nameHint: {
    defaultMessage: "Leave empty to clear it. Apps do not receive display names yet.",
    id: "a0IKTx4BmT",
    description: "Help text of the display name field",
  },
  save: {
    defaultMessage: "Save",
    id: "8GNLOQY/hY",
    description: "Button that saves a dialog",
  },
  saving: {
    defaultMessage: "Saving…",
    id: "4RTR1mgHzA",
    description: "Button label while saving",
  },
  saveFailed: {
    defaultMessage: "Couldn't save. Nothing was changed.",
    id: "64cOAYLKnJ",
    description: "Error when saving delivery settings fails",
  },
  nameSaved: {
    defaultMessage: "Display name saved.",
    id: "2edmAx99um",
    description: "Toast after saving a display name",
  },
  back: {
    defaultMessage: "Language availability",
    id: "KtJ4hlg5Ql",
    description: "Accessible name of the button that goes back to the languages",
  },
  mappingHelp: {
    defaultMessage:
      "Choose which language an app gets when it asks for a locale you do not publish. Changes apply on the next release. These rules win over project export codes, and both win over automatic matching.",
    id: "3DQCR4y+1J",
    description: "Explains language mapping and its order of precedence",
  },
  addMapping: {
    defaultMessage: "Add mapping",
    id: "WjKtxV4MRf",
    description: "Button that adds a mapping rule",
  },
  columnRequests: {
    defaultMessage: "App requests",
    id: "fXkfZg30fQ",
    description: "Table column with the locale an app asks for",
  },
  columnTarget: {
    defaultMessage: "Use translations from",
    id: "8oF/VLahaY",
    description: "Table column with the language an app gets",
  },
  columnActions: {
    defaultMessage: "Actions",
    id: "iIJbhFMMcl",
    description:
      "Screen reader name of the language mapping table column that holds each row's buttons",
  },
  columnStatus: {
    defaultMessage: "Status",
    id: "WDdaX84yqv",
    description: "Table column",
  },
  statusLive: {
    defaultMessage: "Live",
    id: "LH81jdUABz",
    description: "Badge on a mapping rule apps follow now",
  },
  statusUnmatched: {
    defaultMessage: "Target missing",
    id: "Gsvq0QRGMR",
    description: "Badge on a mapping rule whose language was removed",
  },
  statusProject: {
    defaultMessage: "Project export code",
    id: "aVmvj2wEqu",
    description: "Badge on a mapping that comes from the project settings",
  },
  statusRemoved: {
    defaultMessage: "Live until next release",
    id: "ZZlHfD5ubV",
    description: "Badge on a deleted mapping rule that apps still follow",
  },
  targetOff: {
    defaultMessage: "Off",
    id: "V0/FPNNoSw",
    description: "Badge on a mapping target that is turned off",
  },
  targetOffHelp: {
    defaultMessage: "{language} is off, so apps skip this rule and use the next match.",
    id: "T1/ZyKL2fM",
    description: "Explains a mapping rule whose target is off",
  },
  overrides: {
    defaultMessage: "Replaces project export code {code} → {locale}",
    id: "qalYXJ6TmI",
    description: "Shown under a rule that overrides a project export code",
  },
  edit: {
    defaultMessage: "Edit",
    id: "fmeAebOdGW",
    description: "Button that edits a mapping rule",
  },
  editLabel: {
    defaultMessage: "Edit mapping for {alias}",
    id: "zb2UbhyOod",
    description: "Accessible name of the button that edits a mapping rule",
  },
  override: {
    defaultMessage: "Override",
    id: "CjaCtXTIts",
    description: "Button that adds a rule over a project export code",
  },
  overrideLabel: {
    defaultMessage: "Override mapping for {alias}",
    id: "lTmoVvYCBr",
    description: "Accessible name of the button that overrides a project export code",
  },
  remove: {
    defaultMessage: "Remove",
    id: "rr3hYJdUN1",
    description: "Button that deletes a mapping rule",
  },
  removeLabel: {
    defaultMessage: "Remove mapping for {alias}",
    id: "AaG3zcldWR",
    description: "Accessible name of the button that deletes a mapping rule",
  },
  noMappings: {
    defaultMessage: "No mappings",
    id: "5zchtvY3k5",
    description: "Empty state title of the mapping list",
  },
  noMappingsHelp: {
    defaultMessage:
      "Apps get the language that matches the locale they ask for, or one with the same base language.",
    id: "uz4fze4SuH",
    description: "Empty state text of the mapping list",
  },
  pendingTitle: {
    defaultMessage:
      "{count, plural, one {# mapping change is waiting for a release} other {# mapping changes are waiting for a release}}",
    id: "jBtPWlMrZF",
    description: "Title of the notice about unreleased mapping changes",
  },
  pendingDescription: {
    defaultMessage: "Apps follow the live rules until you publish.",
    id: "fd7pHDCBM5",
    description: "Text of the notice about unreleased mapping changes",
  },
  review: {
    defaultMessage: "Review release",
    id: "2mdXa9LcYC",
    description: "Button that opens the release review",
  },
  addTitle: {
    defaultMessage: "Add language mapping",
    id: "rv4tlZzaWw",
    description: "Title of the dialog that adds a mapping rule",
  },
  editTitle: {
    defaultMessage: "Edit language mapping",
    id: "Db/ZKVeQMb",
    description: "Title of the dialog that edits a mapping rule",
  },
  editorDescription: {
    defaultMessage: "Each app locale can have one rule. It takes effect on the next release.",
    id: "RoeXsPOj+G",
    description: "Text of the mapping rule dialog",
  },
  aliasLabel: {
    defaultMessage: "App requests",
    id: "4PZPjtONlG",
    description: "Label of the field for the locale an app asks for",
  },
  aliasHint: {
    defaultMessage: "For example pt-AO.",
    id: "RIZ8mKINHT",
    description: "Help text of the app locale field",
  },
  targetLabel: {
    defaultMessage: "Use translations from",
    id: "g9SYxCf0AA",
    description: "Label of the field for the language an app gets",
  },
  targetPlaceholder: {
    defaultMessage: "Choose a language",
    id: "5W8THeZBJZ",
    description: "Placeholder of the target language field",
  },
  aliasInvalid: {
    defaultMessage: "Enter a locale code, such as pt-AO.",
    id: "CdTYuPmiXu",
    description: "Error on the app locale field",
  },
  targetInvalid: {
    defaultMessage:
      "Choose a language that is in this distribution, or add {locale} back in Settings.",
    id: "vXWTDQKN44",
    description: "Error when the target language was removed from the distribution",
  },
  targetRequired: {
    defaultMessage: "Choose a language.",
    id: "UJlxuuS+no",
    description: "Error on the target language field",
  },
  aliasSame: {
    defaultMessage: "Apps already match {alias} to {target}. You do not need a mapping.",
    id: "4Xj1BOwXpT",
    description: "Error when the app locale equals the target",
  },
  aliasDuplicate: {
    defaultMessage:
      "{alias} matches the existing rule for {existing}. Capitals and underscores do not make a different locale.",
    id: "GdCnyykAwE",
    description: "Error when a rule for this app locale exists",
  },
  tooMany: {
    defaultMessage: "This distribution has the most mappings allowed.",
    id: "nP13W6w4+5",
    description: "Error when no more mapping rules can be added",
  },
  editExisting: {
    defaultMessage: "Edit existing",
    id: "86NVWCD8V0",
    description: "Button that opens the rule a duplicate matches",
  },
  openSettings: {
    defaultMessage: "Open Settings",
    id: "UehP0RJ8+L",
    description: "Button that opens the distribution settings",
  },
  overrideNote: {
    defaultMessage:
      "The project exports {locale} as {code}. This rule replaces that for this distribution only.",
    id: "GiZH49EdBL",
    description: "Shown when a rule names a project export code",
  },
  targetOffNote: {
    defaultMessage: "{language} is off. Until you turn it on, apps skip this rule.",
    id: "hXrwtWblFk",
    description: "Shown when the chosen target is turned off",
  },
  mappingSaved: {
    defaultMessage: "Mapping saved. Apps follow it after the next release.",
    id: "/hTz8L8rC2",
    description: "Toast after saving a mapping rule",
  },
  mappingRemoved: {
    defaultMessage: "Mapping removed. Apps follow the live rule until the next release.",
    id: "YYMMfgH/Xl",
    description: "Toast after deleting a mapping rule",
  },
  removeTitle: {
    defaultMessage: "Remove the mapping for {alias}?",
    id: "Aw3vbuFDw9",
    description: "Title of the dialog that deletes a mapping rule",
  },
  removeDescription: {
    defaultMessage: "The live rule stays until you publish. After that, apps use the next match.",
    id: "WODM9achDM",
    description: "Text of the dialog that deletes a mapping rule",
  },
  liveNow: {
    defaultMessage: "Live",
    id: "YrcgC+vx8M",
    description: "Label of what apps get now",
  },
  afterRelease: {
    defaultMessage: "After next release",
    id: "Cm+fS9JKcX",
    description: "Label of what apps get after the next release",
  },
  removeConfirm: {
    defaultMessage: "Remove mapping",
    id: "LKidz7ozDz",
    description: "Button that deletes a mapping rule",
  },
  removing: {
    defaultMessage: "Removing…",
    id: "apGvBad9de",
    description: "Button label while deleting",
  },
  testTitle: {
    defaultMessage: "Test a locale",
    id: "byOWdG+xvF",
    description: "Heading of the tool that shows which language an app gets",
  },
  testHelp: {
    defaultMessage: "See which language an app gets for a locale. Codes are read as typed.",
    id: "TBfnhREFJx",
    description: "Text of the tool that shows which language an app gets",
  },
  testLabel: {
    defaultMessage: "Requested locale",
    id: "jJ9TXmgDsa",
    description: "Label of the field to test",
  },
  testButton: {
    defaultMessage: "Test locale",
    id: "WXOYQ0BtGM",
    description: "Button that runs the test",
  },
  testEmpty: {
    defaultMessage: "Enter a locale code first.",
    id: "Vm3ycui28B",
    description: "Error when no locale was entered to test",
  },
  resultRequested: {
    defaultMessage: "Requested",
    id: "yiALbrvfyP",
    description: "Label of the tested locale",
  },
  resultLive: {
    defaultMessage: "Live · release {release, number}",
    id: "59GmySV/ox",
    description: "Label of the result apps get now",
  },
  resultNotLive: {
    defaultMessage: "Nothing is live yet.",
    id: "9H+d2HhWRk",
    description: "Shown instead of a live result before the first release",
  },
  resultBundled: {
    defaultMessage: "Bundled strings, if the app has them",
    id: "YCvo9rG5dl",
    description: "Test result when no language matches",
  },
  stepMapping: {
    defaultMessage: "Matched by a mapping rule",
    id: "H1aO/l/u2a",
    description: "Why a language was chosen",
  },
  stepProject: {
    defaultMessage: "Matched by a project export code",
    id: "03PdfbN/gf",
    description: "Why a language was chosen",
  },
  stepExact: {
    defaultMessage: "Same locale",
    id: "8fCG3FN6DE",
    description: "Why a language was chosen",
  },
  stepLanguage: {
    defaultMessage: "Same base language",
    id: "ZuHN7oe1kr",
    description: "Why a language was chosen",
  },
  stepBundled: {
    defaultMessage: "No language matches",
    id: "AapPMPypcY",
    description: "Why no language was chosen",
  },
  stepMappingOff: {
    defaultMessage: "The rule points to {target}, which is off.",
    id: "NaxpY898Og",
    description: "Why a mapping rule was skipped",
  },
});
