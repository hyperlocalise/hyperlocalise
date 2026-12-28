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

export const fileHistoryMessages = defineMessages({
  uploaded: {
    defaultMessage: "{name} uploaded the file",
    id: "CilM1+76lh",
    description:
      "Row in the history of a file. {name} is a person, an API key, the agent or a service such as GitHub",
  },
  synced: {
    defaultMessage: "{name} synced the file",
    id: "8PoTdTeE24",
    description: "Row in the history of a file. {name} is a service such as GitHub",
  },
  translationsImported: {
    defaultMessage: "{name} imported translations",
    id: "/EveO3OeN5",
    description:
      "Row in the history of a file. {name} is a person, an API key, the agent or a service such as GitHub. The language stands below it",
  },
  translatedStrings: {
    defaultMessage: "{name} translated {count, plural, one {# string} other {# strings}}",
    id: "e55vERarxT",
    description:
      "Row in the history of a file. {name} is a person, an API key, the agent or a service such as GitHub",
  },
  translatedStringsInJob: {
    defaultMessage: "{name} translated {count, plural, one {# string} other {# strings}} in a job",
    id: "kVT4iWM1VX",
    description:
      "Row in the history of a file. {name} is a person, an API key, the agent or a service such as GitHub. The job is linked below",
  },
  editedStrings: {
    defaultMessage: "{name} edited {count, plural, one {# string} other {# strings}}",
    id: "NF+Gz3OINA",
    description:
      "Row in the history of a file. {name} is a person, an API key, the agent or a service such as GitHub",
  },
  approvedStrings: {
    defaultMessage: "{name} approved {count, plural, one {# string} other {# strings}}",
    id: "qG3htJgiZI",
    description:
      "Row in the history of a file. {name} is a person, an API key, the agent or a service such as GitHub",
  },
  sentBackStrings: {
    defaultMessage: "{name} sent back {count, plural, one {# string} other {# strings}}",
    id: "efvzTZJMN+",
    description:
      "Row in the history of a file. {name} is a person, an API key, the agent or a service such as GitHub. The strings need a review again",
  },
  commentsDeletedOnStrings: {
    defaultMessage: "{name} deleted comments on {count, plural, one {# string} other {# strings}}",
    id: "EMwAT7obnq",
    description:
      "Row in the history of a file. {name} is a person, an API key, the agent or a service such as GitHub",
  },
  lockedStrings: {
    defaultMessage: "{name} locked {count, plural, one {# string} other {# strings}}",
    id: "5iaH1iCZF6",
    description:
      "Row in the history of a file. {name} is a person, an API key, the agent or a service such as GitHub",
  },
  unlockedStrings: {
    defaultMessage: "{name} unlocked {count, plural, one {# string} other {# strings}}",
    id: "XdvNGZGLc3",
    description:
      "Row in the history of a file. {name} is a person, an API key, the agent or a service such as GitHub",
  },
  hiddenStrings: {
    defaultMessage: "{name} hid {count, plural, one {# string} other {# strings}}",
    id: "l/KPQxYhIm",
    description:
      "Row in the history of a file. {name} is a person, an API key, the agent or a service such as GitHub",
  },
  shownStrings: {
    defaultMessage: "{name} showed {count, plural, one {# string} other {# strings}} again",
    id: "iZkiZdcZRe",
    description:
      "Row in the history of a file. {name} is a person, an API key, the agent or a service such as GitHub. The strings were hidden before",
  },
  changedStrings: {
    defaultMessage: "{name} changed {count, plural, one {# string} other {# strings}}",
    id: "lCRtb/cROx",
    description:
      "Row in the history of a file. {name} is a person, an API key, the agent or a service such as GitHub. For any other kind of change",
  },
  moreNotLoaded: {
    defaultMessage: "Older ones are not loaded yet",
    id: "NLrlXtJkEi",
    description: "Beside the number of strings that a job translated, when there may be more",
  },
  moreStrings: {
    defaultMessage: "{count, plural, one {# more string} other {# more strings}}",
    id: "ondP6T/aup",
    description: "Opens the other strings of a row in the history of a file, below the first ones",
  },
  stringsAdded: {
    defaultMessage: "{count, number} added",
    id: "fpH4W9COqY",
    description:
      "Strings that a new version of a file added. Beside how many it changed and removed",
  },
  stringsChanged: {
    defaultMessage: "{count, number} changed",
    id: "RjnTBTKZsu",
    description:
      "Strings whose source text a new version of a file changed. Beside how many it added and removed",
  },
  stringsRemoved: {
    defaultMessage: "{count, number} removed",
    id: "CVkdKBUm1w",
    description:
      "Strings that a new version of a file no longer has. Beside how many it added and changed",
  },
  noStringsChanged: {
    defaultMessage: "No strings changed",
    id: "cd/WMgs55L",
    description: "A new version of a file has the same strings as the one before",
  },
  reading: {
    defaultMessage: "Reading the strings…",
    id: "S5DF/PC3Rf",
    description: "A file was just uploaded and its strings are not in the project yet",
  },
  readFailed: {
    defaultMessage: "Couldn't read the strings of this version",
    id: "Eyx8Pz/lqM",
    description: "A file was uploaded, but its strings could not be brought in",
  },
  replaced: {
    defaultMessage: "Replaced before its strings were read",
    id: "PNk+Zl6USn",
    description: "A newer version of the file came right after this one, so this one was not used",
  },
  current: {
    defaultMessage: "Current",
    id: "xdY+2syytA",
    description: "Badge on the version of a file that is in use now",
  },
  commit: {
    defaultMessage: "Commit {sha}",
    id: "nCrUupVaIY",
    description:
      "The Git commit that a version of a file came from. {sha} is short, such as a8b582c",
  },
  download: {
    defaultMessage: "Download this version",
    id: "0QA+/Z7m9k",
    description: "Button that downloads the source file as it was then",
  },
  downloading: {
    defaultMessage: "Downloading…",
    id: "8GdqMkX0po",
    description: "The button that downloads an old version of a file, while it works",
  },
  viewJob: {
    defaultMessage: "View job",
    id: "l1GP5ZsA5l",
    description: "Link from a row in the history of a file to the job that did it",
  },
});
