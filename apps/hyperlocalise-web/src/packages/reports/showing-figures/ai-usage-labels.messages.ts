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

export const aiUsageLabelsMessages = defineMessages({
  origin_translation: {
    id: "+LTWFvOwuo",
    defaultMessage: "Translation",
    description: "AI origin: translating content",
  },
  origin_review_and_qa: {
    id: "jfxaOQ3kwn",
    defaultMessage: "Review and QA",
    description: "AI origin: reviewing and checking translations",
  },
  origin_images_and_video: {
    id: "zGaGxn7T4v",
    defaultMessage: "Images and video",
    description: "AI origin: localising images and videos",
  },
  origin_assistants_and_chat: {
    id: "cY7ieh5gRY",
    defaultMessage: "Assistants and chat",
    description: "AI origin: chat and assistants",
  },
  origin_building_automations: {
    id: "4vVKnDID+V",
    defaultMessage: "Building automations",
    description: "AI origin: the assistant that builds automations",
  },
  origin_running_automations: {
    id: "2zoLhgI6WQ",
    defaultMessage: "Running automations",
    description: "AI origin: automations as they run",
  },
  origin_other: {
    id: "lYGZ/1ylRT",
    defaultMessage: "Other",
    description: "AI origin: anything else",
  },
  channel_app: {
    id: "IR5pE8HjYQ",
    defaultMessage: "App",
    description: "AI channel: the Hyperlocalise app",
  },
  channel_api: {
    id: "NUblgEq2S7",
    defaultMessage: "API",
    description: "AI channel: the public API",
  },
  channel_iris: {
    id: "xdSt6zKt1h",
    defaultMessage: "Hyperlocalise for Mac",
    description: "AI channel: Iris, the Hyperlocalise desktop app for creatives",
  },
  channel_slack: {
    id: "UiXOndyUc4",
    defaultMessage: "Slack",
    description: "AI channel: Slack",
  },
  channel_email: {
    id: "smwYSK2Q3d",
    defaultMessage: "Email",
    description: "AI channel: email",
  },
  channel_web_chat: {
    id: "HhB3zV2KR/",
    defaultMessage: "Web chat",
    description: "AI channel: the public web chat",
  },
  channel_github: {
    id: "mX5rAoAEt+",
    defaultMessage: "GitHub",
    description: "AI channel: GitHub",
  },
  channel_gitlab: {
    id: "GgeiMXRkUs",
    defaultMessage: "GitLab",
    description: "AI channel: GitLab",
  },
  channel_contentful: {
    id: "Yvpi2I1ADA",
    defaultMessage: "Contentful",
    description: "AI channel: Contentful",
  },
  channel_connected_tms: {
    id: "SX3nxPtYJ2",
    defaultMessage: "Connected TMS",
    description: "AI channel: a connected translation management system",
  },
  channel_automation: {
    id: "CSGDCZep86",
    defaultMessage: "Automations",
    description: "AI channel: automations",
  },
  ai_dimension_area: {
    id: "9fW61ulwei",
    defaultMessage: "Area",
    description: "AI usage detail: where the AI was called, such as translation or chat",
  },
  ai_dimension_feature: {
    id: "34kYQgT6Zf",
    defaultMessage: "Feature",
    description: "AI usage detail: the part of the app that called the AI, finer than the area",
  },
  ai_dimension_model: {
    id: "KjDlDH4h/B",
    defaultMessage: "Model",
    description: "AI usage detail: the AI model",
  },
  ai_dimension_provider: {
    id: "P6qWY8Gy6F",
    defaultMessage: "Provider",
    description: "AI usage detail: the company behind the AI model",
  },
  ai_dimension_channel: {
    id: "xU90Ix6UXE",
    defaultMessage: "Channel",
    description: "AI usage detail: how the AI was reached, such as the app, the API or Slack",
  },
  ai_dimension_key: {
    id: "XjY9jRzAy/",
    defaultMessage: "Key",
    description:
      "AI usage detail: whether a call used Hyperlocalise AI or the workspace's own provider key",
  },
  ai_dimension_project: {
    id: "WGermyRKU2",
    defaultMessage: "Project",
    description: "AI usage detail: the project",
  },
  ai_dimension_task: {
    id: "Wgn57racs9",
    defaultMessage: "Job",
    description: "AI usage detail: the job",
  },
  ai_dimension_automation: {
    id: "Vz+Pht0RPH",
    defaultMessage: "Automation",
    description: "AI usage detail: the automation that ran",
  },
  ai_dimension_member: {
    id: "F2yszBCIk9",
    defaultMessage: "Member",
    description: "AI usage detail: the workspace member whose request used the AI",
  },
  ai_dimension_thread: {
    id: "2lGhmL/M39",
    defaultMessage: "Mac app thread",
    description:
      "AI usage detail: the Iris desktop app thread (one task with its agent) that used the AI",
  },
  key_our_ai: {
    id: "ECeu9B3gSM",
    defaultMessage: "Hyperlocalise AI",
    description: "AI key type: calls through Hyperlocalise, which use plan credit",
  },
  key_own_key: {
    id: "0mxTGpKz7w",
    defaultMessage: "Your own key",
    description: "AI key type: calls on the workspace's own provider key, which use no plan credit",
  },
  key_not_recorded: {
    id: "JY6P7XiHyQ",
    defaultMessage: "Not recorded",
    description:
      "AI key type: billing did not record which key was used, as on rows from before it did",
  },
  noneGroup: {
    id: "HzPT0pULyw",
    defaultMessage: "None",
    description: "AI usage group for calls without that detail, such as no job or no model",
  },
  outsideProjects: {
    id: "B6JWhVWhYA",
    defaultMessage: "Outside any project",
    description: "AI usage group: calls tied to no project, such as chat",
  },
  noTask: {
    id: "OPRH1uHv6C",
    defaultMessage: "No job",
    description: "AI usage group: calls on no job",
  },
  noAutomation: {
    id: "CTzO+JUWTM",
    defaultMessage: "No automation",
    description: "AI usage group: calls made by no automation",
  },
  noMember: {
    id: "L8o2cpm67y",
    defaultMessage: "No member",
    description: "AI usage group: calls no member asked for, such as automations",
  },
  noThread: {
    id: "+cWhRi84F5",
    defaultMessage: "No Mac app thread",
    description: "AI usage group: calls made outside an Iris desktop app thread",
  },
  feature_translation_job_create: {
    id: "KK1roj4/zb",
    defaultMessage: "Translation jobs",
    description: "AI feature: a job translating content",
  },
  feature_email_translation_job_create: {
    id: "m/jMiXxZtG",
    defaultMessage: "Translation jobs from email",
    description: "AI feature: a job made from an emailed file",
  },
  feature_contentful_agent: {
    id: "Mod2wvXZ5N",
    defaultMessage: "Contentful entry translation",
    description: "AI feature: translating a Contentful entry",
  },
  feature_contentful_field_translation: {
    id: "SkgM3ZpSJX",
    defaultMessage: "Contentful field translation",
    description: "AI feature: translating Contentful fields in a Contentful run",
  },
  feature_content_editor_ai_suggestion: {
    id: "M2DEz7qDBI",
    defaultMessage: "Editor suggestions",
    description: "AI feature: AI suggestions in the content editor",
  },
  feature_content_editor_dictation: {
    defaultMessage: "Dictated translations",
    id: "kqb9ai3HLc",
    description: "AI feature: turning translations spoken in the content editor into text",
  },
  feature_content_editor_document_regenerate: {
    id: "5uG1s/Tj9f",
    defaultMessage: "Document regenerating",
    description: "AI feature: regenerating a translated document",
  },
  feature_chat_agent_turn: {
    id: "wPhKfd2oCa",
    defaultMessage: "Chat assistant",
    description: "AI feature: the in-app chat assistant",
  },
  feature_chat_translate_string: {
    id: "PVV5kzeiKe",
    defaultMessage: "Chat string translation",
    description: "AI feature: strings the chat assistants translate",
  },
  feature_web_chat_agent_turn: {
    id: "WJxIf/08vm",
    defaultMessage: "Web chat",
    description: "AI feature: the public web chat",
  },
  feature_slack_agent_turn: {
    id: "QfEwz9eSDW",
    defaultMessage: "Slack assistant",
    description: "AI feature: the assistant in Slack",
  },
  feature_project_file_string_context_lookup: {
    id: "m+nKGIs3Va",
    defaultMessage: "String context lookup",
    description: "AI feature: looking up a string's context in a repository",
  },
  feature_repository_agent_workflow: {
    id: "ultNeGfvXw",
    defaultMessage: "GitHub requests",
    description:
      "AI feature: answering a person's mention of Hyperlocalise in a GitHub pull request",
  },
  feature_automation_assistant_turn: {
    id: "D1c26aJFHC",
    defaultMessage: "Automation assistant",
    description: "AI feature: the assistant that helps build automations",
  },
  feature_visual_workflow_ai_step: {
    id: "axWhEFeMZL",
    defaultMessage: "Visual workflow AI step",
    description: "AI feature: the AI step of a visual workflow",
  },
  feature_github_repository_commit_review: {
    id: "FpRpzYXL81",
    defaultMessage: "GitHub commit reviews",
    description: "AI feature: automatic localisation reviews of GitHub commits",
  },
  feature_github_pull_request_review: {
    id: "n6TXU+n3nd",
    defaultMessage: "GitHub pull request reviews",
    description: "AI feature: automatic localisation reviews of GitHub pull requests",
  },
  feature_ux_audit: {
    defaultMessage: "UX audits",
    id: "osC9Sg17Qg",
    description: "AI feature: judging a website's pages as visitors from several markets see them",
  },
  feature_image_text_extraction: {
    id: "BuGzwjOJQ6",
    defaultMessage: "Reading text in images",
    description: "AI feature: reading the text in an image or a video frame",
  },
  feature_scanned_pdf_text: {
    id: "Z7uX2oELeZ",
    defaultMessage: "Reading scanned PDFs",
    description: "AI feature: reading the text of a scanned PDF so that it can be translated",
  },
  feature_agent_run_create: {
    id: "8vMSZVYCp5",
    defaultMessage: "Connected TMS jobs",
    description: "AI feature: AI runs on jobs from a connected translation management system",
  },
  feature_workspace_orchestrator: {
    id: "s0B+f3G8Yz",
    defaultMessage: "Automation runs",
    description: "AI feature: the main loop of an automation run",
  },
  feature_workspace_github_repository_agent: {
    id: "Nfx6HTcwHn",
    defaultMessage: "Automation GitHub steps",
    description: "AI feature: an automation's GitHub step",
  },
  feature_workspace_gitlab_repository_agent: {
    id: "LnL0pDC7fH",
    defaultMessage: "Automation GitLab steps",
    description: "AI feature: an automation's GitLab step",
  },
  feature_workspace_bitbucket_repository_agent: {
    id: "Fl6k6C/K/M",
    defaultMessage: "Automation Bitbucket steps",
    description: "AI feature: an automation's Bitbucket step",
  },
  feature_workspace_crowdin_agent: {
    id: "Qy4JOmQ7Ba",
    defaultMessage: "Automation Crowdin steps",
    description: "AI feature: an automation's Crowdin step",
  },
  feature_workspace_crowdin_review_suggestion: {
    id: "gyDBGtZej3",
    defaultMessage: "Automation Crowdin suggestions",
    description: "AI feature: suggestions an automation makes for Crowdin strings",
  },
  feature_workspace_web_search_agent: {
    id: "dIV5pErGts",
    defaultMessage: "Automation web searches",
    description: "AI feature: an automation's web search step",
  },
  feature_workspace_ahrefs_agent: {
    id: "xTS+QGWoW0",
    defaultMessage: "Automation Ahrefs steps",
    description: "AI feature: an automation's Ahrefs step",
  },
  feature_workspace_semrush_agent: {
    id: "6I1vrUL/ho",
    defaultMessage: "Automation Semrush steps",
    description: "AI feature: an automation's Semrush step",
  },
  feature_workspace_mcp_server_agent: {
    id: "Ye6/WzD6cT",
    defaultMessage: "Automation MCP server steps",
    description: "AI feature: an automation's MCP server step",
  },
  feature_workspace_zernio_agent: {
    id: "j3rHI5kUuX",
    defaultMessage: "Automation Zernio steps",
    description: "AI feature: an automation's Zernio step",
  },
  feature_project_image_variant: {
    id: "AZ/EUzNS2q",
    defaultMessage: "Image translations",
    description: "AI feature: translated versions of a project's images",
  },
  feature_project_image_url_translation: {
    id: "MrMT7zpFGE",
    defaultMessage: "Images from links",
    description: "AI feature: images found at a link in a string",
  },
  feature_slack_image_localization: {
    id: "pp9GGJhzXL",
    defaultMessage: "Slack images",
    description: "AI feature: images sent in Slack",
  },
  feature_email_image_localization: {
    id: "iSkR3k2Z83",
    defaultMessage: "Emailed images",
    description: "AI feature: images sent by email",
  },
  feature_contentful_image_localization: {
    id: "Bi1sMbiLMN",
    defaultMessage: "Contentful images",
    description: "AI feature: Contentful image assets",
  },
  feature_project_video_variant: {
    id: "G6Gi/jdmf1",
    defaultMessage: "Video translations",
    description: "AI feature: translated versions of a project's videos",
  },
  feature_project_video_url_translation: {
    id: "oRDtAL/tPw",
    defaultMessage: "Videos from links",
    description: "AI feature: videos found at a link in a string",
  },
  feature_iris_chat_turn: {
    id: "EeC9+BdttS",
    defaultMessage: "Mac app agent",
    description: "AI feature: a turn of the agent in Iris, the desktop app",
  },
  feature_iris_localise_translate: {
    id: "XlFzTS6l6o",
    defaultMessage: "Mac app translations",
    description: "AI feature: translating a creative's copy in Iris, the desktop app",
  },
  feature_iris_image_generation: {
    id: "Dc6QxwC2BK",
    defaultMessage: "Mac app images",
    description: "AI feature: images generated or edited in Iris, the desktop app",
  },
  feature_iris_video_generation: {
    id: "II8+Emqsn6",
    defaultMessage: "Mac app videos",
    description: "AI feature: videos generated in Iris, the desktop app",
  },
  feature_iris_generation: {
    id: "PgqWfuUGkr",
    defaultMessage: "Mac app audio and media tools",
    description:
      "AI feature: speech, music, transcripts, media analysis and other tools run in Iris, the desktop app",
  },
  feature_lara_translation: {
    id: "FupH5LdUvm",
    defaultMessage: "Other Lara translations",
    description:
      "AI feature: translations by Lara, a machine translation engine, whose origin is not known",
  },
  featureUnknown: {
    id: "uq9xFpQ4IJ",
    defaultMessage: "{area} ({name})",
    description: "AI feature without a plain name: its area, then the name billing records",
  },
});
