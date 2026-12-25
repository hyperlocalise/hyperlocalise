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

/** The What line of work steps: its sentence, choices and count, and how Assign task divides work. */
export const workScopeMessages = defineMessages({
  whatLabel: {
    defaultMessage: "What",
    id: "lyTyjNW7rc",
    description:
      "Heading of the part of a workflow step's settings that says which files, languages and strings it works on",
  },
  sentenceInto: {
    defaultMessage: "{verb} {files} into {languages}, {strings}",
    id: "Qjj8SSSguz",
    description:
      "Sentence saying what a translating workflow step works on; verb is Translate, the other parts are buttons such as 'the files that started this run', 'all project languages', 'all strings'",
  },
  sentenceIn: {
    defaultMessage: "{verb} {files} in {languages}, {strings}",
    id: "LH5msJ4Q/t",
    description:
      "Sentence saying what a workflow step works on; verb is Post-edit, Proofread or Count, the other parts are buttons such as 'the files that started this run', 'all project languages', 'all strings'",
  },
  sentenceWholeFiles: {
    defaultMessage: "{verb} {files} in {languages}",
    id: "aFYeq5G2on",
    description:
      "Sentence saying what a QA workflow step checks; verb is Check, the other parts are buttons such as 'the files that started this run' and 'all project languages'",
  },
  verbTranslate: {
    defaultMessage: "Translate",
    id: "umALjVRpvj",
    description: "First word of the sentence saying what a translation step works on",
  },
  verbPostEdit: {
    defaultMessage: "Post-edit",
    id: "Mn5FxhdXFD",
    description: "First word of the sentence saying what a post-editing task step works on",
  },
  verbProofread: {
    defaultMessage: "Proofread",
    id: "5sOj7ewPzh",
    description: "First word of the sentence saying what a proofreading task step works on",
  },
  verbCount: {
    defaultMessage: "Count",
    id: "AKhKSgCizl",
    description: "First word of the sentence saying what a progress-counting step works on",
  },
  verbCheck: {
    defaultMessage: "Check",
    id: "y64N9sxYZ8",
    description: "First word of the sentence saying what a QA step works on",
  },
  verbApplyTemplate: {
    defaultMessage: "Make the template's tasks for",
    id: "GMIfBmIlbV",
    description:
      "First words of the sentence saying what an Apply job template step works on, followed by the files and languages",
  },
  filesTitle: {
    defaultMessage: "Files",
    id: "BrJgtngocL",
    description:
      "Title of the list of choices for which files a workflow step works on, and label of that part on the step's card",
  },
  languagesTitle: {
    defaultMessage: "Languages",
    id: "TMzdaQRgDC",
    description:
      "Title of the list of choices for which languages a workflow step works on, and label of that part on the step's card",
  },
  stringsTitle: {
    defaultMessage: "Strings",
    id: "i8iBWo4HUa",
    description:
      "Title of the choices for which strings a workflow step works on, and label of that part on the step's card",
  },
  changeFiles: {
    defaultMessage: "Files: {value}",
    id: "NPhtlCA+dz",
    description:
      "Accessible name of the button in the What sentence that opens the files choices; value is the current choice",
  },
  changeLanguages: {
    defaultMessage: "Languages: {value}",
    id: "HyuLtWWO89",
    description:
      "Accessible name of the button in the What sentence that opens the languages choices; value is the current choice",
  },
  changeStrings: {
    defaultMessage: "Strings: {value}",
    id: "9HgH2eyOWT",
    description:
      "Accessible name of the button in the What sentence that opens the strings choices; value is the current choice",
  },
  listAndMore: {
    defaultMessage: "{list} and {count, plural, one {# more} other {# more}}",
    id: "Vw7LfFWmh7",
    description:
      "A list of language names cut short; list is the names shown, count how many are left out",
  },
  filesTriggerPhrase: {
    defaultMessage: "the files that started this run",
    id: "xlIeJs7HsM",
    description:
      "Files part of the What sentence: the files of the sync or upload that started the workflow run",
  },
  filesStepPhrase: {
    defaultMessage: "the same files as {step}",
    id: "KJXCeiUIPk",
    description:
      "Files part of the What sentence: the files an earlier step worked on; step is that step's name",
  },
  filesStepMissingPhrase: {
    defaultMessage: "the same files as an earlier step",
    id: "RVLCkvOnxf",
    description:
      "Files part of the What sentence when the earlier step is not chosen or was removed",
  },
  filesPatternsPhrase: {
    defaultMessage:
      "{more, plural, =0 {files matching {pattern}} one {files matching {pattern} and # more pattern} other {files matching {pattern} and # more patterns}}",
    id: "R9qe4zRbSn",
    description:
      "Files part of the What sentence: files whose path matches a pattern; more counts the other patterns",
  },
  filesPatternsEmptyPhrase: {
    defaultMessage: "files matching patterns",
    id: "rAYrvSPEHR",
    description: "Files part of the What sentence when no pattern is written yet",
  },
  filesPickedPhrase: {
    defaultMessage: "{count, plural, one {# file I picked} other {# files I picked}}",
    id: "OlHs67Z3xr",
    description: "Files part of the What sentence: files picked by hand",
  },
  filesPickedEmptyPhrase: {
    defaultMessage: "files I pick",
    id: "J9ZEndoCqq",
    description: "Files part of the What sentence when no file is picked yet",
  },
  filesProjectPhrase: {
    defaultMessage: "every file in the project",
    id: "t7YjVFIZf5",
    description: "Files part of the What sentence: all files of the project",
  },
  filesValuePhrase: {
    defaultMessage: "files from an earlier step's value",
    id: "iQb0JyWkzQ",
    description: "Files part of the What sentence: files named by a value another step gives",
  },
  filesTriggerShort: {
    defaultMessage: "from this run",
    id: "tcdT0dWEoZ",
    description: "Files row on a workflow step's card: the files that started the run",
  },
  filesProjectShort: {
    defaultMessage: "every file in the project",
    id: "h9nmLMzyAr",
    description: "Files row on a workflow step's card: all files of the project",
  },
  fromEarlierValueShort: {
    defaultMessage: "from an earlier step",
    id: "xheADVr5a7",
    description:
      "Files or Languages row on a workflow step's card when a value from an earlier step names them",
  },
  languagesProjectPhrase: {
    defaultMessage: "all project languages",
    id: "eV19UWSNwx",
    description: "Languages part of the What sentence: every target language of the project",
  },
  languagesProjectShort: {
    defaultMessage: "all languages",
    id: "9QCTpuVC0H",
    description: "Languages row on a workflow step's card: every target language of the project",
  },
  languagesOnlyEmptyPhrase: {
    defaultMessage: "only the languages I choose",
    id: "mgYr499Tet",
    description: "Languages part of the What sentence when no language is chosen yet",
  },
  languagesExceptPhrase: {
    defaultMessage: "all languages except {languages}",
    id: "gXixPnHO7q",
    description: "Languages part of the What sentence: every project language but the listed ones",
  },
  languagesGroupPhrase: {
    defaultMessage: "the {group} languages",
    id: "jBrM8whSHL",
    description:
      "Languages part of the What sentence: the languages of a named language group such as Tier 1",
  },
  languagesExceptGroupPhrase: {
    defaultMessage: "all languages except {group}",
    id: "kxZnUCIWVg",
    description:
      "Languages part of the What sentence: every project language outside a named language group",
  },
  languagesGroupUnnamedPhrase: {
    defaultMessage: "a language group",
    id: "hHmrEaRqlQ",
    description:
      "Languages part of the What sentence when the group is not chosen yet or was deleted",
  },
  languagesExceptGroupUnnamedPhrase: {
    defaultMessage: "all languages except a group",
    id: "G0MT32zaC8",
    description:
      "Languages part of the What sentence when the left-out group is not chosen yet or was deleted",
  },
  languagesValuePhrase: {
    defaultMessage: "languages from an earlier step's value",
    id: "UbMyvMnaK8",
    description:
      "Languages part of the What sentence: languages named by a value another step gives",
  },
  stringsAllPhrase: {
    defaultMessage: "all strings",
    id: "KvlKO8Lr8f",
    description: "Strings part of the What sentence: every string of the files",
  },
  stringsUntranslatedPhrase: {
    defaultMessage: "strings not translated yet",
    id: "LqGWx+Lma4",
    description:
      "Strings part of the What sentence: strings with no translation in a chosen language",
  },
  stringsUnapprovedPhrase: {
    defaultMessage: "strings not approved yet",
    id: "JvdNRo2uB6",
    description:
      "Strings part of the What sentence: strings whose translation is not approved in a chosen language",
  },
  stringsChangedPhrase: {
    defaultMessage: "added or changed in this sync",
    id: "jcNj4fqzf9",
    description:
      "Addition to the strings part of the What sentence: only strings the sync or upload added or changed",
  },
  stringsTaggedPhrase: {
    defaultMessage: "tagged {tags}",
    id: "otG0gEd/4J",
    description:
      "Addition to the strings part of the What sentence: only strings carrying these tags",
  },
  stringsKeysPhrase: {
    defaultMessage: "{count, plural, one {# key name} other {# key names}}",
    id: "jup3CLRrI1",
    description:
      "Addition to the strings part of the What sentence: only strings with one of the listed key names",
  },
  filesTriggerOption: {
    defaultMessage: "The files that started this run",
    id: "wuRdBJPibo",
    description: "Choice of files for a workflow step",
  },
  filesTriggerHint: {
    defaultMessage: "What the sync or upload brought in.",
    id: "M4DDEywS2J",
    description: "Hint under the choice of the files that started the run",
  },
  filesStepOption: {
    defaultMessage: "The same files as an earlier step",
    id: "CgCOHiCpC1",
    description: "Choice of files for a workflow step",
  },
  filesStepHint: {
    defaultMessage: "Exactly the files that step worked on.",
    id: "l7N1YR40jq",
    description: "Hint under the choice of the same files as an earlier step",
  },
  filesStepNone: {
    defaultMessage: "No earlier step has a What line yet.",
    id: "OfK6rLST33",
    description: "Shown when no earlier step can be picked for the same files as an earlier step",
  },
  filesStepSelect: {
    defaultMessage: "Earlier step",
    id: "e2ys+r5sgh",
    description: "Label of the picker of the earlier step whose files this step uses",
  },
  filesPatternsOption: {
    defaultMessage: "Files matching patterns",
    id: "bMexSb7j+V",
    description: "Choice of files for a workflow step",
  },
  filesPatternsHint: {
    defaultMessage:
      "Any file of the project whose path matches. One star matches within a folder, two stars across folders.",
    id: "qDBKgWdvge",
    description: "Hint under the choice of files matching path patterns",
  },
  patternLabel: {
    defaultMessage: "Pattern {number}",
    id: "9RqdLor+Em",
    description: "Accessible label of one path pattern input",
  },
  removePattern: {
    defaultMessage: "Remove pattern {number}",
    id: "WOn/SXADbP",
    description: "Accessible label of the button that removes a path pattern",
  },
  addPattern: {
    defaultMessage: "Add pattern",
    id: "CfRIFCC8tw",
    description: "Button that adds a path pattern",
  },
  patternInvalid: {
    defaultMessage: "This pattern cannot be used.",
    id: "MoSUCDzFp1",
    description: "Error under a path pattern that is too long or malformed",
  },
  filesPickedOption: {
    defaultMessage: "Files I pick",
    id: "5JwruBQJwX",
    description: "Choice of files for a workflow step",
  },
  filesPickedHint: {
    defaultMessage: "Only these files, whatever started the run.",
    id: "eKyyNCvt1B",
    description: "Hint under the choice of hand-picked files",
  },
  filesPickedSearch: {
    defaultMessage: "Search files",
    id: "PVe3OACSn5",
    description: "Placeholder and label of the search box over the project's files",
  },
  filesPickedLoading: {
    defaultMessage: "Loading files",
    id: "Ul2cq33KdL",
    description: "Shown while the project's files load",
  },
  filesPickedNone: {
    defaultMessage: "No files found.",
    id: "b1N4ocsyMK",
    description: "Shown when the project has no file, or none matches the search",
  },
  filesPickedNeedsProject: {
    defaultMessage: "Choose a project first to pick its files.",
    id: "vj6V+rls95",
    description: "Shown in place of the file list when the step has no project",
  },
  filesPickedCount: {
    defaultMessage:
      "{count, plural, =0 {No files picked} one {# file picked} other {# files picked}}",
    id: "DNYFp3QkTY",
    description: "Count of hand-picked files under the list",
  },
  filesPickedUnknown: {
    defaultMessage:
      "{count, plural, one {# picked file is no longer in the project.} other {# picked files are no longer in the project.}}",
    id: "EvmkKUBQ9x",
    description: "Note that some picked files no longer exist",
  },
  filesPickedUnknownRemove: {
    defaultMessage: "Remove",
    id: "eLpEgQ30rA",
    description: "Button that drops picked files that no longer exist",
  },
  filesPickedUnlisted: {
    defaultMessage:
      "{count, plural, one {# picked file is not in the files listed here. It stays picked.} other {# picked files are not in the files listed here. They stay picked.}}",
    id: "oez3iejOSi",
    description:
      "Note under the file list when picked files are outside the part of a large project the list loaded",
  },
  filesPickedTruncated: {
    defaultMessage:
      "Only the first {limit, number} of this project's files are listed and searched.",
    id: "imoQcHSTJn",
    description: "Note over the file list when the project has more files than the list loads",
  },
  filesProjectOption: {
    defaultMessage: "Every file in the project",
    id: "EuBEfajh9X",
    description: "Choice of files for a workflow step",
  },
  filesProjectHint: {
    defaultMessage: "All of them, each time the step runs.",
    id: "8azGD+iXFH",
    description: "Hint under the choice of every file in the project",
  },
  valueOption: {
    defaultMessage: "A value from an earlier step",
    id: "KkXzaHBvFD",
    description:
      "Choice of files or languages for a workflow step: read them from a value another step gives",
  },
  filesValueHint: {
    defaultMessage: "A file or a list of files that an earlier step gives.",
    id: "7PjRc5d2yo",
    description: "Hint under the choice to read the files from a value",
  },
  languagesValueHint: {
    defaultMessage: "A language or a list of languages that an earlier step gives.",
    id: "sXdl+EjdGn",
    description: "Hint under the choice to read the languages from a value",
  },
  valueLabel: {
    defaultMessage: "Value",
    id: "0eTuz29a0T",
    description: "Label of the box holding the value files or languages are read from",
  },
  languagesProjectOption: {
    defaultMessage: "All project languages",
    id: "tavUVeotvU",
    description: "Choice of languages for a workflow step",
  },
  languagesOnlyOption: {
    defaultMessage: "Only these",
    id: "1qIDkDqupF",
    description: "Choice of languages for a workflow step: only the languages picked below",
  },
  languagesExceptOption: {
    defaultMessage: "All except these",
    id: "viFDl8oTz/",
    description:
      "Choice of languages for a workflow step: every project language but the ones picked below",
  },
  languagesGroupOption: {
    defaultMessage: "A language group",
    id: "/oHhuhl9y+",
    description:
      "Choice of languages for a workflow step: a named set of languages kept for the workspace",
  },
  languagesExceptGroupOption: {
    defaultMessage: "All except a group",
    id: "QT8jJfgOh2",
    description:
      "Choice of languages for a workflow step: every project language outside a named set",
  },
  languagesPick: {
    defaultMessage: "Project languages",
    id: "0lTub2lnOZ",
    description: "Label of the list of the project's languages to tick",
  },
  languagesLoading: {
    defaultMessage: "Loading languages",
    id: "QWsn4bF0Vc",
    description: "Shown while the project's languages load",
  },
  languagesNeedsProject: {
    defaultMessage: "Choose a project to tick its languages, or type language codes.",
    id: "iKifqDxRup",
    description: "Shown when the project's languages are not known",
  },
  languagesAddCode: {
    defaultMessage: "Add a language code",
    id: "BqIFnLBGoF",
    description: "Label of the box where a language code is typed",
  },
  languagesAddCodeHint: {
    defaultMessage: "A language alone, such as fr, also covers its regions.",
    id: "t8GcWVA/kY",
    description: "Hint under the box where a language code is typed",
  },
  languagesAdd: {
    defaultMessage: "Add",
    id: "2Ysv3BpiX8",
    description: "Button that adds the typed language code",
  },
  languagesCodeInvalid: {
    defaultMessage: "{value} is not a language code.",
    id: "yj45iB+pXu",
    description: "Error when the typed text is not a language code",
  },
  languagesRemove: {
    defaultMessage: "Remove {language}",
    id: "alftq7ly1E",
    description: "Accessible label of the button that removes a chosen language",
  },
  groupSelect: {
    defaultMessage: "Group",
    id: "AJu6NyO9XP",
    description: "Label of the language group picker",
  },
  groupSelectPlaceholder: {
    defaultMessage: "Choose a group",
    id: "VcwDJYdCKI",
    description: "Placeholder of the language group picker",
  },
  groupNone: {
    defaultMessage: "No language groups yet.",
    id: "IwPiFLkyJ3",
    description: "Shown when the workspace has no language group",
  },
  groupMissing: {
    defaultMessage: "This group no longer exists. Choose another.",
    id: "AfECUvEm1S",
    description: "Shown when the step's language group was deleted",
  },
  manageGroups: {
    defaultMessage: "Manage groups",
    id: "6XnKlFy5vL",
    description:
      "Button that opens the dialog to create, rename, change and delete language groups",
  },
  groupsDialogTitle: {
    defaultMessage: "Language groups",
    id: "4XI3OOjA/o",
    description: "Title of the dialog that manages language groups",
  },
  groupsDialogDescription: {
    defaultMessage: "Named sets of languages, such as Tier 1, shared by everyone in the workspace.",
    id: "5WdwBCrlW+",
    description: "Description of the dialog that manages language groups",
  },
  groupsLoadFailed: {
    defaultMessage: "Couldn't load language groups.",
    id: "ddpNGiO4qR",
    description: "Error when language groups fail to load",
  },
  groupName: {
    defaultMessage: "Group name",
    id: "8FTjmvTiu5",
    description: "Label of a language group's name box",
  },
  groupNewTitle: {
    defaultMessage: "New group",
    id: "6vmup/6hVw",
    description: "Heading of the form that creates a language group",
  },
  groupNamePlaceholder: {
    defaultMessage: "Tier 1",
    id: "9wJy7Vqub6",
    description: "Example name in the new language group box",
  },
  groupAddLanguages: {
    defaultMessage: "Add languages",
    id: "6OSxEHdaWC",
    description: "Shown while a language group has no languages, on the button that opens the list",
  },
  groupLanguages: {
    defaultMessage: "Languages",
    id: "5PIcVSXzdZ",
    description: "Label of the languages in a language group",
  },
  groupCreate: {
    defaultMessage: "Create group",
    id: "w5rnNQhZrO",
    description: "Button that creates a language group",
  },
  groupSave: {
    defaultMessage: "Save",
    id: "Pfyh/SkNqD",
    description: "Button that saves a language group's name and languages",
  },
  groupEdit: {
    defaultMessage: "Edit {name}",
    id: "44PL+BFLfQ",
    description: "Accessible label of the button that opens a language group for editing",
  },
  groupDelete: {
    defaultMessage: "Delete {name}",
    id: "8vnLlQQAZp",
    description: "Accessible label of the button that deletes a language group",
  },
  groupDeleteConfirm: {
    defaultMessage: "Delete group",
    id: "BGHVRHDf59",
    description: "Button that confirms deleting a language group",
  },
  groupDeleteWarning: {
    defaultMessage: "Steps that use {name} will stop until they are given other languages.",
    id: "nCkM871/IW",
    description: "Warning before a language group is deleted",
  },
  groupCancel: {
    defaultMessage: "Cancel",
    id: "H0nnE1kfer",
    description: "Button that leaves a language group unchanged",
  },
  groupDone: {
    defaultMessage: "Done",
    id: "iw8svuCtRQ",
    description: "Button that closes the language groups dialog",
  },
  groupNameTaken: {
    defaultMessage: "A group with this name already exists.",
    id: "ufk7PoWXAY",
    description: "Error when a language group's name is already used",
  },
  groupSaveFailed: {
    defaultMessage: "Couldn't save the group. Try again.",
    id: "58elY0LVyh",
    description: "Error when a language group cannot be saved or deleted",
  },
  groupNeedsName: {
    defaultMessage: "Name the group.",
    id: "jZGq4h5yw8",
    description: "Error when a language group has no name",
  },
  groupNeedsLanguages: {
    defaultMessage: "Add at least one language.",
    id: "GF5cuYZrLT",
    description: "Error when a language group has no language",
  },
  groupNotAllowed: {
    defaultMessage: "Only workspace admins can change language groups.",
    id: "ZAs8g5UH3m",
    description: "Error when the person may not change language groups",
  },
  groupLanguageCount: {
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    id: "S3ka2oEDk6",
    description: "How many languages a language group holds",
  },
  stringsState: {
    defaultMessage: "Which strings",
    id: "fFeYWZZy9U",
    description: "Label of the choice between all, untranslated and unapproved strings",
  },
  stringsAllOption: {
    defaultMessage: "All strings",
    id: "RHTe2kP0Cp",
    description: "Choice of strings for a workflow step",
  },
  stringsUntranslatedOption: {
    defaultMessage: "Not translated yet",
    id: "SP042kbUfa",
    description:
      "Choice of strings for a workflow step: without a translation in a chosen language",
  },
  stringsUnapprovedOption: {
    defaultMessage: "Not approved yet",
    id: "nyvZeX643R",
    description: "Choice of strings for a workflow step: not approved in a chosen language",
  },
  stringsChangedOption: {
    defaultMessage: "Only strings added or changed in this sync",
    id: "h83wNStixe",
    description:
      "Checkbox narrowing a workflow step to strings its sync or upload added or changed",
  },
  stringsTags: {
    defaultMessage: "With all of these tags",
    id: "GOvzS5+7fZ",
    description: "Label of the box of tags a string must carry",
  },
  stringsTagsPlaceholder: {
    defaultMessage: "legal, checkout",
    id: "Q7u6bWbA/S",
    description: "Example tags",
  },
  stringsKeys: {
    defaultMessage: "With one of these key names",
    id: "PsfGd5WEp+",
    description: "Label of the box of exact key names of strings",
  },
  stringsKeysHint: {
    defaultMessage: "One per line, written exactly as in the file.",
    id: "Rhs+s5x0WV",
    description: "Hint under the box of key names",
  },
  stringsNarrowHint: {
    defaultMessage: "A string must pass every choice made here.",
    id: "qKTdLQWKIG",
    description: "Hint in the strings choices saying the choices combine",
  },
  qaWholeFilesNote: {
    defaultMessage:
      "QA checks whole files, so there is no choice of strings here. With several files, it checks the whole project in these languages.",
    id: "XFKODtsXlT",
    description: "Note under the What sentence of a QA step",
  },
  countFiles: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "WTPy3nBjlT",
    description: "How many files a step's What covers in the project right now",
  },
  countLanguages: {
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    id: "TQojiQzvAn",
    description: "How many languages a step's What covers in the project right now",
  },
  countStrings: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "X7LAdeEowL",
    description: "How many strings a step's What covers in the project right now",
  },
  countWords: {
    defaultMessage: "{count, plural, one {# word} other {# words}}",
    id: "A1NGqX49Pe",
    description: "How many source words a step's What covers in the project right now",
  },
  countLoading: {
    defaultMessage: "Counting",
    id: "uKDMPcz4xY",
    description: "Shown while what a step covers is being counted",
  },
  countFailed: {
    defaultMessage: "Couldn't count this.",
    id: "Xh8BfypElD",
    description: "Shown when what a step covers could not be counted",
  },
  countTriggerNote: {
    defaultMessage: "Counted on the project's latest sync or upload.",
    id: "76qiqXLBf6",
    description: "Note under the count when the step works on the files that started the run",
  },
  countNeedsProject: {
    defaultMessage: "Choose a project to see how much this covers.",
    id: "ifh21UE8JT",
    description: "Shown in place of the count when the step has no project chosen",
  },
  countAtRun: {
    defaultMessage:
      "Counted when the workflow runs, because part of this comes from an earlier step's value.",
    id: "682nZzZ5lJ",
    description: "Shown in place of the count when it cannot be known before a run",
  },
  countUnfinished: {
    defaultMessage: "Finish choosing to see how much this covers.",
    id: "OPieuYmBdZ",
    description: "Shown in place of the count while a part has nothing chosen",
  },
  countStepMissing: {
    defaultMessage: "Choose the earlier step to see how much this covers.",
    id: "Dj/uCwk9R4",
    description:
      "Shown in place of the count when the earlier step whose files are used is missing",
  },
  whatInvalid: {
    defaultMessage:
      "Something in this line cannot be used. Check the earlier step and the patterns.",
    id: "EI3TRsGSGW",
    description: "Error under the What sentence when the workflow check rejects it",
  },
  convertButton: {
    defaultMessage: "Work on several files or languages",
    id: "KqN6JNicdp",
    description: "Button that replaces a step's single file and language boxes with the What line",
  },
  convertHint: {
    defaultMessage:
      "Replaces the file and language boxes with one line that can cover many files, languages and chosen strings. It starts out meaning the same as now.",
    id: "e2n3a5ZHVx",
    description: "Hint beside the button that turns on the What line",
  },
  splitLabel: {
    defaultMessage: "One task for",
    id: "8rp9jhOphi",
    description:
      "Label of the choice of how an Assign task step divides its work into tasks, and of that row on the step's card",
  },
  splitLanguage: {
    defaultMessage: "Each language",
    id: "pIQQajJI4J",
    description: "How work is divided into tasks: one per language",
  },
  splitFile: {
    defaultMessage: "Each file",
    id: "pxtCiByluY",
    description: "How work is divided into tasks: one per file",
  },
  splitFileAndLanguage: {
    defaultMessage: "Each file and language",
    id: "T7W/kLyECv",
    description: "How work is divided into tasks: one per file in each language",
  },
  splitAll: {
    defaultMessage: "Everything together",
    id: "np79uQ9FPd",
    description: "How work is divided into tasks: a single task",
  },
  splitLanguageHint: {
    defaultMessage: "One task per language holds all the files.",
    id: "uxwrdXkar4",
    description: "Explains one task per language",
  },
  splitFileHint: {
    defaultMessage: "One task per file covers every chosen language.",
    id: "NhI46ZfDT+",
    description: "Explains one task per file",
  },
  splitFileAndLanguageHint: {
    defaultMessage: "One task for every file in every language.",
    id: "DklD5SW2SF",
    description: "Explains one task per file and language",
  },
  splitAllHint: {
    defaultMessage: "A single task for all of it.",
    id: "7YAxyNolfZ",
    description: "Explains one task for everything",
  },
  makesTasks: {
    defaultMessage:
      "{count, plural, =0 {Makes no tasks right now} one {Makes # task} other {Makes # tasks}}",
    id: "5IZxInMMzn",
    description: "How many tasks the step would make of what it covers now",
  },
  makesTasksAtMost: {
    defaultMessage:
      "{count, plural, =0 {Makes no tasks right now} one {Makes up to # task} other {Makes up to # tasks}}",
    id: "7SGV5ecsMm",
    description:
      "How many tasks the step would make at most, when a file without chosen strings gets no task",
  },
  perFileVendor: {
    defaultMessage: "Vendors get one task for each file.",
    id: "7rC21JTCsD",
    description:
      "Note under how an Assign task step divides work: a task for a vendor team or person is opened once per file",
  },
  claimAccessNote: {
    defaultMessage:
      "A task that covers several files can only be claimed by people who can work in the project.",
    id: "PbURm+SrgT",
    description:
      "Note under who an Assign task step's tasks are for, when people claim them or one is picked",
  },
  modeRules: {
    defaultMessage: "Choose by rules",
    id: "ZCWyHAwtR1",
    description:
      "Choice of who gets an Assign task step's tasks: a rule table picks a person per task",
  },
  rulesLabel: {
    defaultMessage: "Who gets which tasks",
    id: "3j5ZAo53+F",
    description: "Label of the rule table of an Assign task step",
  },
  rulesHint: {
    defaultMessage:
      "For each task, the first rule that covers its languages gives it to one of its people.",
    id: "GfTgHXIayD",
    description: "Hint above the rule table of an Assign task step",
  },
  rulesFallback: {
    defaultMessage: "Everyone else",
    id: "QQVqcP+zex",
    description: "Label of the people who get tasks no rule covers",
  },
  rulesFallbackHint: {
    defaultMessage:
      "Who gets a task that no rule covers. With nobody here, such a task stops the run.",
    id: "4aFf6tJRr4",
    description: "Hint for the people who get tasks no rule covers",
  },
  rulesStrategy: {
    defaultMessage: "When a rule has several people",
    id: "PpN2LiSilc",
    description: "Label of how one of a rule's people is picked",
  },
  rulesNobody: {
    defaultMessage: "Add a rule with people, or add people under Everyone else.",
    id: "wvPLbr1SMW",
    description: "Error when choose by rules names nobody",
  },
  afterLabel: {
    defaultMessage: "Opens after",
    id: "uWPYG/w1aC",
    description: "Label of the choice of what an Assign task step's tasks wait for",
  },
  afterNone: {
    defaultMessage: "Straight away",
    id: "VedB3EzeDo",
    description: "Choice: the tasks open as soon as they are made",
  },
  afterStep: {
    defaultMessage: "After {step} is done",
    id: "+qjb75f4Q4",
    description: "Choice: the tasks open when an earlier step's work is done; step is its name",
  },
  afterStepHint: {
    defaultMessage: "After {step} is done, for the same file and language.",
    id: "RBNPgWcOXf",
    description: "Explains waiting for an earlier step",
  },
  afterCustom: {
    defaultMessage: "Something else",
    id: "5KEi/sAQt0",
    description: "Choice: the tasks wait for a job named by a typed value",
  },
  afterNoneHint: {
    defaultMessage: "Tasks open as soon as this step makes them.",
    id: "0LpwRJra2i",
    description: "Explains tasks opening straight away",
  },
  afterStepNamed: {
    defaultMessage: "{title} ({detail})",
    id: "DC4C5UQhuw",
    description:
      "An earlier step named with a detail that tells it apart, such as Assign task (Post-edit)",
  },
  cardWhoRules: {
    defaultMessage: "By rules",
    id: "N7TZf54mfg",
    description: "Assignee row on an Assign task card when rules choose who",
  },
  cardWhoClaim: {
    defaultMessage: "Whoever claims it",
    id: "ZMr3TKu5D9",
    description: "Assignee row on an Assign task card when people claim the tasks",
  },
  cardWhoAuto: {
    defaultMessage: "Picked automatically",
    id: "IZp2vXWu6P",
    description: "Assignee row on an Assign task card when a person is picked from a group",
  },
});
