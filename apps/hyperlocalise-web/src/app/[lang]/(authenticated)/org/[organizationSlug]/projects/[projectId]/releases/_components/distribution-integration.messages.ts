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

export const distributionIntegrationMessages = defineMessages({
  tab: {
    defaultMessage: "Integration",
    id: "otxmjBpacg",
    description: "Tab on a distribution page with setup steps for apps",
  },
  title: {
    defaultMessage: "Connect your app",
    id: "4UwZAU53Do",
    description: "Heading of the integration tab",
  },
  documentation: {
    defaultMessage: "SDK documentation",
    id: "OCktuUta4F",
    description: "Link to the documentation of the JavaScript SDK",
  },
  cdnDocumentation: {
    defaultMessage: "CDN documentation",
    id: "IlZ5En8pew",
    description: "Link to the documentation of CDN distributions",
  },
  publicManifest: {
    defaultMessage: "Public manifest",
    id: "OsKefh6NHR",
    description: "Label of the manifest URL",
  },
  openManifest: {
    defaultMessage: "Open manifest",
    id: "wfrm3NyRUb",
    description: "Opens the public manifest in a new tab",
  },
  hash: {
    defaultMessage: "Distribution hash",
    id: "RZnUJxQeSM",
    description: "Label of the public hash",
  },
  baseUrl: {
    defaultMessage: "Base URL",
    id: "yn1ZoSYnSh",
    description:
      "Label of the public URL in front of the hash, for a distribution on the workspace's own storage",
  },
  panelsLabel: {
    defaultMessage: "Setup options",
    id: "CbKuAaFcKR",
    description: "Accessible label of the tabs for the ways to connect an app",
  },
  panelJavaScript: {
    defaultMessage: "JavaScript SDK",
    id: "AsB/hnW8ty",
    description: "Setup tab for JavaScript apps",
  },
  panelIos: {
    defaultMessage: "iOS SDK",
    id: "K6eT/sP7Ww",
    description: "Setup tab for iOS apps",
  },
  panelHttp: {
    defaultMessage: "HTTP",
    id: "V+F3jaGExO",
    description: "Setup tab for apps that read the files themselves",
  },
  panelHyperlab: {
    defaultMessage: "Hyperlab",
    id: "ZoLN3lr7+v",
    description: "Setup tab for apps in an experiment",
  },
  install: {
    defaultMessage: "Install the SDK",
    id: "tGFRj4vuhb",
    description: "Heading above the install command",
  },
  copy: {
    defaultMessage: "Copy",
    id: "1Hs5JOahqr",
    description: "Copies the code beside the button",
  },
  copyLabel: {
    defaultMessage: "Copy {name}",
    id: "vk0VNluffj",
    description: "Accessible name of the button that copies a code example",
  },
  sdkUnpublishedTitle: {
    defaultMessage: "The SDK package is not available yet",
    id: "pkOLO8k81w",
    description: "Title of the note while the npm package is unpublished",
  },
  sdkUnpublishedBody: {
    defaultMessage: "Use this code until then. It needs no package and reads the same files.",
    id: "KM0WSHTB/I",
    description: "Text of the note while the npm package is unpublished",
  },
  sdkUnpublishedNative: {
    defaultMessage: "Use the HTTP example for this format until then.",
    id: "EY/JRK6ADx",
    description: "Text of the note while the npm package is unpublished, for Android and iOS files",
  },
  sdkRaw: {
    defaultMessage: "This format has no message objects, so the SDK returns the text of each file.",
    id: "m1Dd1u+5Dw",
    description: "Note in the JavaScript setup for Android and iOS files",
  },
  sdkFallback: {
    defaultMessage:
      "The example falls back to the strings in ./locales. Change the path to where your app keeps them.",
    id: "eU+Ecw4EJ+",
    description: "Note below the JavaScript SDK example",
  },
  iosInstall: {
    defaultMessage: "Add the package in Xcode",
    id: "tC0K2pWntd",
    description: "Heading above the address of the Swift package",
  },
  panelAndroid: {
    defaultMessage: "Android SDK",
    id: "T8R6oORbv/",
    description: "Setup tab for Android apps",
  },
  androidInstall: {
    defaultMessage: "Add the library to your app's build.gradle.kts",
    id: "Bhhi9LLmrT",
    description: "Heading above the Gradle dependency of the Android SDK",
  },
  androidNote: {
    defaultMessage:
      "Strings that are missing from a release show the app's own text. A new release shows on screens opened after it is downloaded.",
    id: "6Gfhgx30xM",
    description: "Note below the Android SDK example",
  },
  iosNote: {
    defaultMessage: "Keys that are missing from a release show the app's own strings.",
    id: "EbWcnc7fx2",
    description: "Note below the iOS SDK example",
  },
  customBase: {
    defaultMessage:
      "This distribution is on your own storage, so apps need its base URL as well as the hash.",
    id: "pMs9Ph1aaq",
    description: "Note for a distribution on the workspace's own storage",
  },
  httpRead: {
    defaultMessage: "Read the live files",
    id: "lY+aA3QPCV",
    description: "Heading above the curl commands",
  },
  httpReadHint: {
    defaultMessage:
      "Read the manifest first. When its timestamp changes, load the files it lists again.",
    id: "12rpzis7mr",
    description: "Explanation above the curl commands",
  },
  httpJson: {
    defaultMessage: "Load the messages in your app",
    id: "KfOgUUtUXy",
    description: "Heading above the example for JSON files",
  },
  httpAndroid: {
    defaultMessage: "Read strings on Android",
    id: "FTIeGaY/xH",
    description: "Heading above the example for Android XML files",
  },
  httpIos: {
    defaultMessage: "Read strings on iOS",
    id: "PvX+8GFKQN",
    description: "Heading above the example for iOS strings files",
  },
  httpNative: {
    defaultMessage: "Show the bundled string when a key is missing.",
    id: "moumOm/NZ+",
    description: "Note below the Android and iOS examples",
  },
  hyperlabSdk: {
    defaultMessage: "Let the SDK ask Hyperlab",
    id: "q5ahz/UOB+",
    description: "Heading above the SDK code for an app in an experiment",
  },
  hyperlabSdkHint: {
    defaultMessage:
      "The SDK loads the distribution of the visitor's version, and this one for everyone else. The steps below do the same without an SDK.",
    id: "FV13fnu1Kv",
    description: "Explanation above the SDK code for an app in an experiment",
  },
  hyperlabAsk: {
    defaultMessage: "Ask Hyperlab which files to load",
    id: "kFB7xo/pUE",
    description: "Heading above the Hyperlab request",
  },
  hyperlabAskHint: {
    defaultMessage:
      "Replace your-flag-key with a flag of the experiment, and use a Hyperlab API key.",
    id: "+fYFt2W75S",
    description: "Explanation above the Hyperlab request",
  },
  hyperlabAnswer: {
    defaultMessage: "Read the answer",
    id: "/T8RRoJUdr",
    description: "Heading above the Hyperlab response",
  },
  hyperlabAnswerHint: {
    defaultMessage:
      "A visitor in a variant that serves this distribution gets its hash in metadata.ota. Read the manifest at the base URL, a slash and that hash.",
    id: "hTYxUbHn0r",
    description: "Explanation above the Hyperlab response",
  },
  hyperlabHosted: {
    defaultMessage: "Without baseUrl in the answer, use {url}.",
    id: "+mFWcGG3+R",
    description: "The base URL when the Hyperlab response has none",
  },
  manageKeys: {
    defaultMessage: "Manage Hyperlab API keys",
    id: "PLqTSpeqEn",
    description: "Link to the Hyperlab API keys",
  },
  openFlags: {
    defaultMessage: "Open flags",
    id: "d/0a2EZQWt",
    description: "Link to the flag library",
  },
  release: {
    defaultMessage: "Release {sequence}",
    id: "g/JCz0EpBi",
    description: "Heading with the number of the live release",
  },
  live: {
    defaultMessage: "Live",
    id: "F/rKoO1SP/",
    description: "Badge of the release apps get now",
  },
  previewLocale: {
    defaultMessage: "Preview locale",
    id: "z1m0Wf0M1m",
    description: "Label of the locale choice for the example files",
  },
  files: {
    defaultMessage: "Files",
    id: "XuPQwAEVGh",
    description: "Accessible label of the list with the files of one locale",
  },
  openFile: {
    defaultMessage: "Open",
    id: "W+mEY6uQQb",
    description: "Opens a published file in a new tab",
  },
  openFileLabel: {
    defaultMessage: "Open {name}",
    id: "/ctosYMH9r",
    description: "Accessible name of the link that opens a published file",
  },
  noFiles: {
    defaultMessage: "This locale has no files in the live release.",
    id: "LriI4vhSiP",
    description: "Shown when a locale has no files",
  },
  behaviour: {
    defaultMessage: "Delivery behaviour",
    id: "eKQpJR6FLH",
    description: "Heading above how caching and fallbacks work",
  },
  behaviourSdk: {
    defaultMessage: "The SDK checks for updates every 15 minutes.",
    id: "+sRpGEHvWo",
    description: "How often the JavaScript SDK looks for a release",
  },
  behaviourHttp: {
    defaultMessage: "Check the manifest every 15 minutes at most.",
    id: "RC9eYVJuR2",
    description: "How often an app should read the manifest",
  },
  behaviourCache: {
    defaultMessage: "Cached responses can take up to an hour to refresh.",
    id: "JbEp/xi+aQ",
    description: "How long an old response can be cached",
  },
  behaviourCustomCache: {
    defaultMessage: "Your own CDN's cache settings can make this longer.",
    id: "kDHrv7zX5c",
    description: "Added for a distribution on the workspace's own storage",
  },
  behaviourFallback: {
    defaultMessage: "Bundle fallback messages for missing keys and offline use.",
    id: "39VI7XRCNg",
    description: "Advice on bundled strings",
  },
  testAccess: {
    defaultMessage: "Test access",
    id: "cBmyG7yvnc",
    description: "Checks that apps can read the published files",
  },
  testing: {
    defaultMessage: "Testing…",
    id: "Ftp0K7kHTB",
    description: "Shown while the published files are being checked",
  },
  offline: {
    defaultMessage: "Offline setup",
    id: "qYWB/RmxxD",
    description: "Link to the documentation about offline use",
  },
  libraries: {
    defaultMessage: "Library examples",
    id: "rJ9z10vT+e",
    description: "Link to the documentation with an example for each library",
  },
  accessOk: {
    defaultMessage: "Apps can read this release",
    id: "Ksq6sCT1c/",
    description: "Result of the access test",
  },
  accessOkBody: {
    defaultMessage: "The manifest and the files of {locale} answer.",
    id: "rlVAVckGEj",
    description: "Result of the access test",
  },
  accessBad: {
    defaultMessage: "Apps cannot read every file",
    id: "qsXS2jVoZb",
    description: "Result of the access test",
  },
  accessCors: {
    defaultMessage:
      "Web apps on another domain cannot read these files. Allow cross-origin requests on your CDN.",
    id: "dzWucwm19F",
    description: "Result of the access test when a browser may not read the files",
  },
  accessFailed: {
    defaultMessage: "The test could not run. Try again.",
    id: "W/0esQbXrv",
    description: "Error when the access test failed",
  },
  statusDenied: {
    defaultMessage: "Access denied",
    id: "jAd2PEXYob",
    description: "A published file answered 401 or 403",
  },
  statusNotFound: {
    defaultMessage: "Not found",
    id: "iU8FqsChHo",
    description: "A published file answered 404",
  },
  statusHttpError: {
    defaultMessage: "Server error",
    id: "GZUAR29txQ",
    description: "A published file answered with another error",
  },
  statusUnreachable: {
    defaultMessage: "No answer",
    id: "xMlmv0Iuz2",
    description: "A published file could not be reached",
  },
  statusOutdated: {
    defaultMessage: "Older release",
    id: "bgatkTvAX7",
    description: "The public manifest is not the one of the live release",
  },
  recoverHosted: {
    defaultMessage: "Test again in a minute. If it still fails, contact support.",
    id: "5GhjElRYSk",
    description: "How to fix unreadable files on the Hyperlocalise CDN",
  },
  recoverCustom: {
    defaultMessage:
      "Check that your storage allows public reads, and that the public base URL points at this bucket. Then test again.",
    id: "I+8zmp92UQ",
    description: "How to fix unreadable files on the workspace's own storage",
  },
  recoverOutdated: {
    defaultMessage:
      "Your CDN still has an older manifest. Clear its cache, or wait for it to expire.",
    id: "iVDKjKn6cJ",
    description: "How to fix an outdated manifest",
  },
  openStorage: {
    defaultMessage: "Open storage settings",
    id: "5Yq1Pqdb61",
    description: "Link to the workspace's storage settings",
  },
  loadFailed: {
    defaultMessage: "The setup details could not be loaded.",
    id: "t58UbtQNin",
    description: "Error when the integration tab failed to load",
  },
  unreleasedTitle: {
    defaultMessage: "Publish a release first",
    id: "ty6nRpNQAb",
    description: "Title of the integration tab before the first release",
  },
  unreleasedBody: {
    defaultMessage:
      "There is nothing for apps to read yet. The manifest URL and the code examples appear here after the first release.",
    id: "ssXzG/Nyb9",
    description: "Text of the integration tab before the first release",
  },
  reviewFirst: {
    defaultMessage: "Review first release",
    id: "Eatf+ZGy/T",
    description: "Opens the review of the first release",
  },
  revokedTitle: {
    defaultMessage: "This distribution is revoked",
    id: "lZDN8j8zuW",
    description: "Title of the integration tab after a revoke",
  },
  revokedBody: {
    defaultMessage: "Its URLs answer 404. Connect your app to another distribution.",
    id: "vcuZPLRFTT",
    description: "Text of the integration tab after a revoke",
  },
});
