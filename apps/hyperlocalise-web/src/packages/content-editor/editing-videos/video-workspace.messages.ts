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

export const videoWorkspaceMessages = defineMessages({
  unavailable: {
    id: "yfGa8F3kFv",
    defaultMessage: "AI refinement is unavailable for this workspace.",
    description: "Video refinement requires an available generation action",
  },
  listenOriginal: {
    id: "8j01gG1+e9",
    defaultMessage: "Listen to original",
    description: "Select original video audio for comparison",
  },
  listenTranslation: {
    id: "NU1Fdr2HZC",
    defaultMessage: "Listen to translation",
    description: "Select translated video audio for comparison",
  },
  original: {
    id: "tLAjYLsjYV",
    defaultMessage: "Original",
    description: "Video refinement workspace: original",
  },
  translated: {
    id: "eN54xrY8Cm",
    defaultMessage: "Translated",
    description: "Video refinement workspace: translated",
  },
  sound: {
    id: "PfAPab95R8",
    defaultMessage: "Sound",
    description: "Video refinement workspace: sound",
  },
  text: {
    id: "qAcgmfwKDM",
    defaultMessage: "On-screen text",
    description: "Video refinement workspace: text",
  },
  viewTabs: {
    id: "qvglD+hm1d",
    defaultMessage: "Video view",
    description: "Video refinement workspace: source and translated tabs",
  },
  soundHint: {
    id: "Im/lBlp8FY",
    defaultMessage: "Sound direction is applied when you generate a new version.",
    description: "Video refinement workspace: soundHint",
  },
  preserveSpeech: {
    id: "1ExZP1KV4o",
    defaultMessage: "Keep original speech",
    description: "Video refinement workspace: preserveSpeech",
  },
  preserveHint: {
    id: "mueYt91aj/",
    defaultMessage: "Leave spoken audio in its original language.",
    description: "Video refinement workspace: preserveHint",
  },
  voice: {
    id: "l3r214k18t",
    defaultMessage: "Voice & pacing",
    description: "Video refinement workspace: voice",
  },
  voicePlaceholder: {
    id: "yATVGZQ+d9",
    defaultMessage: "A warm, conversational voice. Leave a short pause after the opening line.",
    description: "Video refinement workspace: voicePlaceholder",
  },
  background: {
    id: "eB4ZuVoH50",
    defaultMessage: "Music & background",
    description: "Video refinement workspace: background",
  },
  backgroundPlaceholder: {
    id: "jADseoHprQ",
    defaultMessage: "Keep the music and ambience. Lower the music under speech.",
    description: "Video refinement workspace: backgroundPlaceholder",
  },
  extract: {
    id: "/Y9GJUEqGi",
    defaultMessage: "Extract text at playhead",
    description: "Video refinement workspace: extract",
  },
  extracting: {
    id: "uyOcKxzNqN",
    defaultMessage: "Extracting frame\u2026",
    description: "Video refinement workspace: extracting",
  },
  textHint: {
    defaultMessage:
      "Pause on a frame with text, then extract it. Every text gets a row here, with room for your translation.",
    id: "FjPIyPk30N",
    description: "Video refinement workspace: textHint",
  },
  add: {
    id: "VDvLBw/7C6",
    defaultMessage: "Add text manually",
    description: "Video refinement workspace: add",
  },
  replacementHint: {
    id: "nGhHgq3gXR",
    defaultMessage: "Leave blank to translate automatically.",
    description: "Video refinement workspace: replacementHint",
  },
  keep: {
    id: "bs3S9PKHtj",
    defaultMessage: "Keep this text unchanged",
    description: "Video refinement workspace: keep",
  },
  emptyText: {
    id: "J4A3eYJ5tj",
    defaultMessage: "No text elements yet",
    description: "Video refinement workspace: emptyText",
  },
  noText: {
    id: "G8i44iyOrO",
    defaultMessage: "No visible text found in this frame. Try another moment or add text manually.",
    description: "Video refinement workspace: noText",
  },
  noNewText: {
    defaultMessage: "All the text of this frame is in the list already. Try another moment.",
    id: "8aB9xJeqNN",
    description: "Video refinement workspace: the frame has text, but nothing new",
  },
  panel: {
    defaultMessage: "Text and sound",
    id: "GKvQGKsAvx",
    description: "Accessible name of the panel beside a video, with its texts and its sound",
  },
  save: {
    defaultMessage: "Save",
    id: "QQU08GdMG1",
    description: "Saves the texts and the sound directions of a video for one language",
  },
  saving: {
    defaultMessage: "Saving…",
    id: "ckHikwHq1Y",
    description: "The Save button of a video while it saves",
  },
  saveError: {
    defaultMessage: "Couldn't save your changes. They are still here.",
    id: "6px74Ae4Gi",
    description: "Below the texts of a video, after saving went wrong",
  },
  loadError: {
    defaultMessage: "Couldn't load the texts of this video.",
    id: "Dmv1vWgj/r",
    description: "In place of the texts of a video, after loading went wrong",
  },
  conflict: {
    defaultMessage:
      "Couldn't save: someone else changed this video. Load their version to continue. Your unsaved changes will be lost.",
    id: "IeQpMRjBOH",
    description: "Below the texts of a video, when another person saved first",
  },
  reload: {
    defaultMessage: "Load their version",
    id: "fazhfpKqap",
    description: "Replaces the changes to a video here with those another person saved",
  },
  unsavedHint: {
    defaultMessage: "Unsaved changes. Generating a new version saves them too.",
    id: "0x4muutPDi",
    description: "Below the generate button of a video, when some changes are not saved",
  },
  savedHint: {
    defaultMessage: "Saved, but not in the video yet. Generate a new version to apply them.",
    id: "FZyj0C39ZJ",
    description: "Below the generate button of a video, when changes are saved but not applied",
  },
  extractError: {
    id: "+xob1mw1Mo",
    defaultMessage:
      "Couldn't extract this frame. Pause the original video and try again, or add text manually.",
    description: "Video refinement workspace: extractError",
  },
  external: {
    id: "gtAnYKuU/R",
    defaultMessage:
      "Frame extraction is available for videos uploaded to this project. You can add text manually.",
    description: "Video refinement workspace: external",
  },
  generate: {
    id: "faIyp6TTsx",
    defaultMessage: "Generate translation",
    description: "Video refinement workspace: generate",
  },
  regenerate: {
    id: "P2TLmiPIxh",
    defaultMessage: "Generate new version",
    description: "Video refinement workspace: regenerate",
  },
  generating: {
    id: "ANXF+GhYTY",
    defaultMessage: "Generating video\u2026",
    description: "Video refinement workspace: generating",
  },
  generateHint: {
    id: "1z2NqS5zgl",
    defaultMessage: "Your refinements apply to a new video. Generation may take a few minutes.",
    description: "Video refinement workspace: generateHint",
  },
  generateError: {
    id: "Dp3sckcp/H",
    defaultMessage: "Generation failed. Your refinements are still here; try again.",
    description: "Video refinement workspace: generateError",
  },
  dirty: {
    id: "ilLIBKFjbk",
    defaultMessage: "Unapplied refinements",
    description: "Video refinement workspace: dirty",
  },
  clean: {
    id: "OCCQeJoWSL",
    defaultMessage: "Ready to review",
    description: "Video refinement workspace: clean",
  },
  draftHint: {
    id: "RAjERxjtJr",
    defaultMessage:
      "Refinements stay in this workspace until you generate. Generate before leaving to apply them.",
    description: "Video refinement workspace: draftHint",
  },
  emptyTarget: {
    id: "c6vkk09AlE",
    defaultMessage: "No translated file yet",
    description: "Video refinement workspace: emptyTarget",
  },
  emptyTargetHint: {
    id: "Zz4T4qAUT4",
    defaultMessage:
      "Review the original, adjust sound or text, then generate your first translation.",
    description: "Video refinement workspace: emptyTargetHint",
  },
  loading: {
    id: "GpAqGi0E/I",
    defaultMessage: "Loading video\u2026",
    description: "Video refinement workspace: loading",
  },
  mediaError: {
    id: "+gM+PMIbe9",
    defaultMessage: "Couldn't play this video. Try reloading the preview.",
    description: "Video refinement workspace: mediaError",
  },
  retry: {
    id: "jnFdq7up9c",
    defaultMessage: "Reload preview",
    description: "Video refinement workspace: retry",
  },
  seek: {
    id: "9yCRHq3iKR",
    defaultMessage: "Video playhead",
    description: "Video refinement workspace: seek",
  },
  timeline: {
    id: "TwbSmJXrM3",
    defaultMessage: "Review timeline",
    description: "Video refinement workspace: timeline",
  },
  download: {
    id: "DoGk1GPTBy",
    defaultMessage: "Download video",
    description: "Video refinement workspace: download",
  },
  limit: {
    id: "elK9MI+USi",
    defaultMessage:
      "This workspace supports up to {count, plural, one {# text element} other {# text elements}}. Remove an element before adding more.",
    description: "Video refinement workspace: limit",
  },
  length: {
    id: "LOtScd/gFK",
    defaultMessage:
      "These refinements are too long. Shorten the text or directions before generating.",
    description: "Video refinement workspace: length",
  },
  pending: {
    id: "naIxnIgyHB",
    defaultMessage: "Review after generation",
    description: "Video refinement workspace: pending",
  },
  askToChange: {
    id: "/aoWj+Q2R3",
    defaultMessage: "Ask an admin or localization manager for access to change this video.",
    description:
      "Follows 'View only.' below the video's directions, for people who can't change them",
  },
});
