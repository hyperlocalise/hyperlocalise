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

export const connectorSettingsMessages = defineMessages({
  sourceLocale: {
    defaultMessage: "Source locale",
    id: "H3GCPPhLAU",
    description: "Label of the dropdown that picks the language the original copy is written in",
  },
  chooseSourceLocale: {
    defaultMessage: "Choose a source locale",
    id: "lB+REo9iDa",
    description: "Placeholder of the source language dropdown",
  },
  iterableTemplates: {
    defaultMessage: "Templates (optional)",
    id: "zsJXkte59F",
    description: "Label of the picker of Iterable templates",
  },
  allTemplates: {
    defaultMessage: "All templates",
    id: "90mwy/kkzN",
    description:
      "Shown in the Iterable template picker when none is picked, which means all of them",
  },
  iterableSnippets: {
    defaultMessage: "Snippets (optional)",
    id: "gm1IYYRE/j",
    description: "Label of the picker of Iterable snippets",
  },
  allSnippets: {
    defaultMessage: "All Snippets",
    id: "fz0U8fW1vk",
    description:
      "Shown in the Iterable snippet picker when none is picked, which means all of them",
  },
  existingIterableTranslations: {
    defaultMessage: "Existing Iterable translations",
    id: "bK9MkMLu5a",
    description: "Label of the choice of what to do with translations that Iterable already has",
  },
  existingIterableTranslationsHint: {
    defaultMessage:
      "When a locale-suffixed Iterable copy already exists, import it into the project. The default never overwrites work already in Hyperlocalise.",
    id: "2iotSRvus9",
    description: "Help text for the choice about translations that Iterable already has",
  },
  loadingLibrary: {
    defaultMessage: "Loading library…",
    id: "vrhuB9e495",
    description: "Shown while a list of marketing content loads",
  },
  iterableLibraryLoadError: {
    defaultMessage: "Failed to load Iterable library.",
    id: "HMVIBBsuKg",
    description: "Error in place of the pickers of Iterable content",
  },
  search: {
    defaultMessage: "Search",
    id: "ry+0w5C2Eb",
    description: "Placeholder of the search field in a picker of marketing content",
  },
  noItemsFound: {
    defaultMessage: "No items found.",
    id: "TfXxW6ydhV",
    description: "Shown when a search in a picker of marketing content matches nothing",
  },
  contentToTranslate: {
    defaultMessage: "Content to translate (optional)",
    id: "xDrEULl0df",
    description: "Heading above the tree where people pick which marketing content to translate",
  },
  mailchimpContentHint: {
    defaultMessage:
      "Leave all unchecked to import everything listed. Drag-and-drop templates are shown but not importable. Use campaigns or HTML templates.",
    id: "Y7llZVbQtb",
    description: "Help text below the Mailchimp content tree",
  },
  existingMailchimpTranslations: {
    defaultMessage: "Existing Mailchimp translations",
    id: "AMFoQYCgIg",
    description: "Label of the choice of what to do with translations that Mailchimp already has",
  },
  noneYet: {
    defaultMessage: "None yet.",
    id: "0photjGYAH",
    description: "Shown under a group of marketing content that has no items",
  },
  connectHubspotFirst: {
    defaultMessage: "Connect HubSpot in Integrations before choosing content.",
    id: "kNIuWia7Ls",
    description: "Shown in place of the HubSpot content tree when HubSpot is not connected",
  },
  hubspotContentReconnect: {
    defaultMessage: "HubSpot refused the connection. Reconnect HubSpot in Integrations.",
    id: "1EwyrKcDo8",
    description: "In place of the HubSpot content tree when the connection expired",
  },
  hubspotContentLoadError: {
    defaultMessage: "Could not load HubSpot content.",
    id: "ZhAwU7laKE",
    description: "Error in place of the HubSpot content tree",
  },
  connection: {
    defaultMessage: "Connection",
    id: "5CLzXMtE5+",
    description: "Label of the dropdown that picks a saved connection to a content system",
  },
  connectWebflowFirst: {
    defaultMessage:
      "Connect Webflow in Integrations first, then pick the site connection to import from.",
    id: "JwOIy/QkkJ",
    description: "Shown in place of the Webflow connection dropdown when there is no connection",
  },
  selectWebflowConnection: {
    defaultMessage: "Select a Webflow connection",
    id: "g1Mb54jkON",
    description: "Placeholder of the Webflow connection dropdown",
  },
  webflowCollections: {
    defaultMessage: "Collections",
    id: "5IsKnxyxMk",
    description: "Label of the list of CMS collections to import from Webflow",
  },
  selectConnectionFirst: {
    defaultMessage: "Select a connection first.",
    id: "WYZJ/2yzw0",
    description: "Shown in place of settings that need a connection to be picked",
  },
  loadingCollections: {
    defaultMessage: "Loading collections…",
    id: "54KWGR+kjM",
    description: "Shown while the collections of the connected site or help center load",
  },
  webflowCollectionsLoadError: {
    defaultMessage: "Failed to load Webflow collections.",
    id: "XgIf3hbGuJ",
    description: "Error in place of the list of Webflow collections",
  },
  noWebflowCollections: {
    defaultMessage: "No CMS collections on this site.",
    id: "48xI1Dn8Y7",
    description: "Shown when the connected Webflow site has no CMS collections",
  },
  webflowCollectionsHint: {
    defaultMessage:
      "Choose at least one collection. Only plain text and rich text fields are imported.",
    id: "KzV+dhSIEt",
    description:
      "Help text below the list of Webflow collections. PlainText, RichText and Option are Webflow field types.",
  },
  webflowSourceLocale: {
    defaultMessage: "Webflow source locale",
    id: "LehPGMHFGL",
    description: "Label of the primary language of the Webflow site",
  },
  loadingSiteLocales: {
    defaultMessage: "Loading site locales…",
    id: "3cM18U5YrA",
    description: "Shown while the languages of the Webflow site load",
  },
  siteLocaleLoadError: {
    defaultMessage: "Failed to load the site primary locale.",
    id: "kkskX7anEe",
    description: "Error in place of the primary language of the Webflow site",
  },
  webflowSourceLocaleHint: {
    defaultMessage:
      "Read live from the site primary locale. It must be the same language as the project source locale.",
    id: "QnbMlPt3tI",
    description: "Help text below the primary language of the Webflow site",
  },
  unmappedSkipped: {
    defaultMessage: "Unmapped, skipped",
    id: "/fTeNssjD3",
    description:
      "Shown in place of the matching language when a project language has no match in the connected tool",
  },
  existingWebflowTranslations: {
    defaultMessage: "Existing Webflow translations",
    id: "uJmWO0rWjk",
    description: "Label of the choice of what to do with translations that Webflow already has",
  },
  existingWebflowTranslationsHint: {
    defaultMessage:
      "When a secondary locale already has content, import it into the project. The default never overwrites work already in Hyperlocalise.",
    id: "1v2JCKdS9l",
    description: "Help text for the choice about translations that Webflow already has",
  },
  publishPushedLocales: {
    defaultMessage: "Publish pushed locales live",
    id: "B2XxxHaIZg",
    description: "Switch that publishes translations in Webflow as soon as they are pushed",
  },
  publishPushedLocalesHint: {
    defaultMessage:
      "When off, approved translations are written as staged secondary-locale drafts. When on, pushed locales go live immediately.",
    id: "s1XKkoHdit",
    description: "Help text for the switch that publishes pushed translations in Webflow",
  },
  hubspotContentHint: {
    defaultMessage:
      "Tick the blog posts to translate. Nothing is imported until at least one post is ticked. Push writes unpublished drafts and never publishes.",
    id: "RBq37MGjjp",
    description: "Help text below the HubSpot content tree",
  },
  existingHubspotTranslations: {
    defaultMessage: "Existing HubSpot translations",
    id: "n6X6/idEi0",
    description: "Label of the choice of what to do with translations that HubSpot already has",
  },
  existingHubspotTranslationsHint: {
    defaultMessage:
      "When a HubSpot locale copy already exists, import it into the project. The default never overwrites work already in Hyperlocalise.",
    id: "pvt1vYHdVc",
    description: "Help text for the choice about translations that HubSpot already has",
  },
  overwriteHubspotCopies: {
    defaultMessage: "Overwrite HubSpot copies when the remote copy is newer",
    id: "obIv2Ww7Ff",
    description: "Checkbox in the HubSpot settings of an automation",
  },
  connectStoryblokFirst: {
    defaultMessage: "Connect Storyblok in Integrations first, then pick the space to import from.",
    id: "kUiYFKK0th",
    description: "Shown in place of the Storyblok connection dropdown when there is no connection",
  },
  selectStoryblokConnection: {
    defaultMessage: "Select a Storyblok connection",
    id: "5Sd2+uPYRU",
    description: "Placeholder of the Storyblok connection dropdown",
  },
  folders: {
    defaultMessage: "Folders",
    id: "ficEkrQilp",
    description: "Label of the list of Storyblok folders to import stories from",
  },
  loadingFolders: {
    defaultMessage: "Loading folders…",
    id: "lFDV1UfdTg",
    description: "Shown while the folders of the Storyblok space load",
  },
  storyblokSpaceLoadError: {
    defaultMessage: "Failed to load the Storyblok space.",
    id: "ELYupbOo1C",
    description: "Error in place of the list of Storyblok folders",
  },
  noFolders: {
    defaultMessage: "This space has no folders. Every story is imported.",
    id: "Uug8Lm32YQ",
    description: "Shown when the Storyblok space has no folders",
  },
  foldersHint: {
    defaultMessage:
      "Leave all unticked to use the connection's folders, or every story when the connection has none. Only fields marked Translatable in Storyblok are imported.",
    id: "BP99qUi5eP",
    description: "Help text below the list of Storyblok folders",
  },
  languages: {
    defaultMessage: "Languages",
    id: "o8swxXgRwe",
    description: "Label of the list that shows how project languages match Storyblok languages",
  },
  loadingLanguages: {
    defaultMessage: "Loading languages…",
    id: "YL6VQ2pNyk",
    description: "Shown while the languages of the Storyblok space load",
  },
  noStoryblokLanguages: {
    defaultMessage:
      "This space has no translation languages. Add them in Storyblok under Settings → Internationalization.",
    id: "U4WRdQMvJ9",
    description:
      "Shown when the Storyblok space has no languages. Settings and Internationalization are menu names in Storyblok.",
  },
  noMatchingStoryblokLanguage: {
    defaultMessage: "No matching Storyblok language, skipped",
    id: "0VJEK9Vfji",
    description:
      "Shown in place of the matching language when a project language has no match in Storyblok",
  },
  pickProjectWithTargets: {
    defaultMessage: "Pick a project with target languages to see how they map.",
    id: "Csy/6LfJOA",
    description: "Shown in place of the language list when the project has no target languages",
  },
  storyblokSourceHint: {
    defaultMessage:
      "The space's default language is the source. It should be the project's source language.",
    id: "kRliggzJ1d",
    description: "Help text below the list of Storyblok languages",
  },
  existingStoryblokTranslations: {
    defaultMessage: "Existing Storyblok translations",
    id: "c1B2rfConx",
    description: "Label of the choice of what to do with translations that Storyblok already has",
  },
  existingStoryblokTranslationsHint: {
    defaultMessage:
      "When a language already has translations in Storyblok, import them into the project. The default never overwrites work already in Hyperlocalise.",
    id: "Wd1PVmVfqR",
    description: "Help text for the choice about translations that Storyblok already has",
  },
  storyblokPushHint: {
    defaultMessage:
      "Push writes approved translations onto each story as field-level translations. It doesn't publish the story.",
    id: "+QKtgU1ZSn",
    description: "Explains what pushing translations to Storyblok does",
  },
  connectZendeskFirst: {
    defaultMessage: "Connect Zendesk in Integrations first, then pick the help center here.",
    id: "ttTnO6f3K7",
    description: "Shown in place of the Zendesk connection dropdown when there is no connection",
  },
  selectZendeskConnection: {
    defaultMessage: "Select a Zendesk connection",
    id: "V9b1VAA3zm",
    description: "Placeholder of the Zendesk connection dropdown",
  },
  zendeskLoadError: {
    defaultMessage: "Failed to load the Zendesk help center. Check the connection in Integrations.",
    id: "VtRYcPffBg",
    description: "Error in place of the sections and languages of a Zendesk help center",
  },
  zendeskSections: {
    defaultMessage: "Sections",
    id: "b3KPbP9pOq",
    description: "Label of the list of Zendesk help center sections to import articles from",
  },
  loadingZendeskSections: {
    defaultMessage: "Loading sections…",
    id: "3mzIziF/30",
    description: "Shown while the sections of the Zendesk help center load",
  },
  noZendeskSections: {
    defaultMessage: "This help center has no sections yet.",
    id: "EsCRjx9HjQ",
    description: "Shown when the Zendesk help center has no sections",
  },
  zendeskSectionsHint: {
    defaultMessage:
      "Leave all unticked to import the whole help center. A ticked section includes the sections inside it.",
    id: "kOWOeTgCNQ",
    description: "Help text below the list of Zendesk help center sections",
  },
  noMatchingZendeskLanguage: {
    defaultMessage: "Not switched on in the help center, skipped",
    id: "ORn/IgLcbj",
    description:
      "Shown in place of the matching language when a project language has no match in Zendesk",
  },
  sharedZendeskLanguage: {
    defaultMessage: "Another project language already uses the matching language, skipped",
    id: "Pq/BqUN0Tx",
    description:
      "Shown in place of the matching language when two project languages match one Zendesk language",
  },
  zendeskSourceMissing: {
    defaultMessage:
      "The project's source language is not switched on in this help center, so nothing can be imported.",
    id: "TNx6A6+u86",
    description: "Error below the languages of a Zendesk help center",
  },
  zendeskLanguagesHint: {
    defaultMessage:
      "Articles written in another language than the project's source language are skipped. Switch languages on in Zendesk under the help center's language settings.",
    id: "aG+bGi8GQd",
    description: "Help text below the list of Zendesk languages",
  },
  zendeskIncludeDrafts: {
    defaultMessage: "Import draft articles too",
    id: "j6JsubkSRc",
    description: "Checkbox in the Zendesk settings of an automation",
  },
  existingZendeskTranslations: {
    defaultMessage: "Existing Zendesk translations",
    id: "5giqS/03v6",
    description: "Label of the choice of what to do with translations that Zendesk already has",
  },
  existingZendeskTranslationsHint: {
    defaultMessage:
      "When an article already has a translation with the same paragraphs, import it into the project. The default never overwrites work already in Hyperlocalise.",
    id: "fkSPXuoPCz",
    description: "Help text for the choice about translations that Zendesk already has",
  },
  zendeskPublish: {
    defaultMessage: "Publish pushed translations",
    id: "eSigiOzwsa",
    description: "Checkbox in the Zendesk settings of an automation",
  },
  zendeskPublishHint: {
    defaultMessage:
      "When off, new translations are saved as drafts, and translations that are already published are left as they are. When on, they go live at once. Translations of a draft article always stay drafts.",
    id: "w/90htfI+C",
    description: "Help text of the checkbox that publishes translations in Zendesk",
  },
  zendeskOverwrite: {
    defaultMessage: "Replace translations that were changed in Zendesk",
    id: "tUq+erLn8t",
    description: "Checkbox in the Zendesk settings of an automation",
  },
  zendeskOverwriteHint: {
    defaultMessage:
      "When off, a push skips a translation that someone edited in Zendesk since the last import or push.",
    id: "Bwr8kVYuYE",
    description: "Help text of the checkbox that lets a push replace changed translations",
  },
  helpCenter: {
    defaultMessage: "Help Center",
    id: "gNcY+Sq+33",
    description: "Label of the dropdown that picks an Intercom Help Center",
  },
  loadingHelpCenters: {
    defaultMessage: "Loading help centers…",
    id: "AQK5dD4sdp",
    description: "Shown while the Intercom help centers load",
  },
  helpCentersLoadError: {
    defaultMessage: "Failed to load Intercom help centers.",
    id: "d+L//aomjk",
    description: "Error in place of the Intercom Help Center dropdown",
  },
  selectHelpCenter: {
    defaultMessage: "Select a help center",
    id: "rlIYv2FW+J",
    description: "Placeholder of the Intercom Help Center dropdown",
  },
  intercomSourceLocale: {
    defaultMessage: "Intercom source locale",
    id: "IMx54JIEO6",
    description: "Label of the dropdown that picks the language of the original Intercom articles",
  },
  selectSourceLocale: {
    defaultMessage: "Select a source locale",
    id: "QNLCX6/OMl",
    description: "Placeholder of the Intercom source language dropdown",
  },
  intercomSourceLocaleHint: {
    defaultMessage:
      "The Help Center language for original article copy. It must be the same language as the project source, for example English (United States) maps to English (en).",
    id: "NB/jwKdVB/",
    description: "Help text below the Intercom source language dropdown",
  },
  intercomCollections: {
    defaultMessage: "Collections (optional)",
    id: "Ov6VQyIJ1K",
    description: "Label of the picker of Intercom article collections",
  },
  selectHelpCenterFirst: {
    defaultMessage: "Select a help center first.",
    id: "rD8THADsOE",
    description: "Shown in place of settings that need a Help Center to be picked",
  },
  intercomCollectionsLoadError: {
    defaultMessage: "Failed to load Intercom collections.",
    id: "r+NBEs0dk/",
    description: "Error in place of the picker of Intercom collections",
  },
  allCollections: {
    defaultMessage: "All collections",
    id: "J1Hotghid0",
    description:
      "Shown in the Intercom collection picker when none is picked, which means all of them",
  },
  searchCollections: {
    defaultMessage: "Search collections",
    id: "10WXZADJbQ",
    description: "Placeholder of the search field in the Intercom collection picker",
  },
  noCollectionsFound: {
    defaultMessage: "No collections found.",
    id: "pSrt3EMenw",
    description: "Shown when a search for Intercom collections matches nothing",
  },
  intercomCollectionsHint: {
    defaultMessage: "Leave empty to import every collection in the Help Center.",
    id: "kOaL8Nw+uR",
    description: "Help text below the Intercom collection picker",
  },
  includeDraftArticles: {
    defaultMessage: "Include draft articles on import",
    id: "rfbPugBBP8",
    description: "Checkbox in the Intercom settings of an automation",
  },
  existingIntercomTranslations: {
    defaultMessage: "Existing Intercom translations",
    id: "UzxE+9sQZt",
    description: "Label of the choice of what to do with translations that Intercom already has",
  },
  existingIntercomTranslationsHint: {
    defaultMessage:
      "When an Intercom article already has a translation, import it into the project. The default never overwrites work already in Hyperlocalise.",
    id: "CM4ojYpWbA",
    description: "Help text for the choice about translations that Intercom already has",
  },
  overwriteIntercomDrafts: {
    defaultMessage: "Overwrite Intercom drafts when remote target is newer",
    id: "bJLbDCdYfY",
    description: "Checkbox in the Intercom settings of an automation",
  },
  customerIoScope: {
    defaultMessage:
      "Email (including drag-and-drop), in-app, push, SMS (including Twilio), WhatsApp, and Slack actions are eligible. Multilingual A/B variants and webhook actions are skipped. Locales must already exist on the Customer.io action, except on Design Studio emails, where push creates missing languages automatically.",
    id: "uoaKHCRSXC",
    description:
      "Explains which Customer.io messages can be translated. Design Studio is a Customer.io product name.",
  },
  customerIoContentHint: {
    defaultMessage:
      "Leave everything unchecked to discover all broadcasts, campaigns, newsletters, and transactional messages. Tick a resource for all its actions, or expand it to pick individual actions. Push only updates content and never sends.",
    id: "hh30auw9Ap",
    description: "Help text below the Customer.io content tree",
  },
  existingTranslations: {
    defaultMessage: "Existing translations",
    id: "eZFFHjgqdd",
    description: "Label of the choice of what to do with translations that Customer.io already has",
  },
  existingCustomerIoTranslationsHint: {
    defaultMessage:
      "When Customer.io already has a locale, import it into the project. The default never overwrites work already in Hyperlocalise.",
    id: "bwFtrF9jKm",
    description: "Help text for the choice about translations that Customer.io already has",
  },
  overwriteCustomerIoTranslations: {
    defaultMessage: "Overwrite translations when the remote locale is newer",
    id: "W9eDD8lzJC",
    description: "Checkbox in the Customer.io settings of an automation",
  },
  sanityProject: {
    defaultMessage: "Sanity project",
    id: "udjOcfF94M",
    description: "Label of the dropdown that picks a Sanity project",
  },
  loadingProjects: {
    defaultMessage: "Loading projects…",
    id: "5Wk7OGCkyX",
    description: "Shown while the Sanity projects load",
  },
  chooseProject: {
    defaultMessage: "Choose a project",
    id: "TRgZZsgwf7",
    description: "Placeholder of the Sanity project dropdown",
  },
  dataset: {
    defaultMessage: "Dataset",
    id: "caUxYxo8b6",
    description: "Label of the dropdown that picks a Sanity dataset",
  },
  loadingDatasets: {
    defaultMessage: "Loading datasets…",
    id: "oi4n72boVi",
    description: "Shown while the Sanity datasets load",
  },
  chooseDataset: {
    defaultMessage: "Choose a dataset",
    id: "WsM9t9COVk",
    description: "Placeholder of the Sanity dataset dropdown",
  },
  documentTypes: {
    defaultMessage: "Document types",
    id: "FD7BjuVFX1",
    description: "Label of the picker of Sanity document types to translate",
  },
  selectDatasetFirst: {
    defaultMessage: "Select a dataset first.",
    id: "W/okpReiSz",
    description: "Shown in place of the document type picker when no Sanity dataset is picked",
  },
  loadingDocumentTypes: {
    defaultMessage: "Loading translatable document types…",
    id: "IpE8b6rG6W",
    description: "Shown while the Sanity document types load",
  },
  documentTypesLoadError: {
    defaultMessage: "Failed to load document types.",
    id: "JQPZ+F3wvC",
    description: "Error in place of the picker of Sanity document types",
  },
  noDocumentTypes: {
    defaultMessage:
      "No translatable document types found. Configure document- or field-level i18n in your Sanity schema.",
    id: "HCkCboBHmR",
    description:
      "Shown when the Sanity dataset has nothing that can be translated. i18n is short for internationalization.",
  },
  searchDocumentTypes: {
    defaultMessage: "Search document types",
    id: "U4aHl5MxF2",
    description: "Placeholder of the search field in the Sanity document type picker",
  },
  noMatchingDocumentTypes: {
    defaultMessage: "No matching document types.",
    id: "BgnYw/tNsw",
    description: "Shown when a search for Sanity document types matches nothing",
  },
  documentTypesHint: {
    defaultMessage:
      "Only types with document- or field-level i18n in this dataset. Studio can list more that are not localized.",
    id: "13Rbr3Yz60",
    description: "Help text below the Sanity document type picker. Studio is Sanity's editing app.",
  },
  localesCollection: {
    defaultMessage: "Locales collection",
    id: "1ykatJ2krm",
    description: "Title of the section that sets how languages are read from Sanity",
  },
  customLocalesCollection: {
    defaultMessage: "Custom",
    id: "yU2JLu82z3",
    description:
      "Badge on the Locales collection section when its settings differ from the defaults",
  },
  preview: {
    defaultMessage: "Preview",
    id: "cqkoV/k/Do",
    description: "Heading above the languages found in Sanity with the current settings",
  },
  previewNeedsDataset: {
    defaultMessage: "Select a Sanity dataset to query locale documents in Content Lake.",
    id: "jdfhcc2Sex",
    description:
      "Shown in place of the preview of languages when no dataset is picked. Content Lake is a Sanity product name.",
  },
  localesCollectionHint: {
    defaultMessage: "Map how Hyperlocalise reads your Studio Locales collection.",
    id: "/WT1GvBpdZ",
    description: "Introduces the fields that set how languages are read from Sanity",
  },
  resetSanityDefaults: {
    defaultMessage: "Reset to Sanity defaults",
    id: "pbwimUJ35l",
    description: "Button that puts the Locales collection settings back to the defaults",
  },
  documentType: {
    defaultMessage: "Document type",
    id: "5GjmNjPmfK",
    description: "Label of the Sanity document type that stores languages",
  },
  languageTagField: {
    defaultMessage: "Language tag field",
    id: "EFEIa5tqrB",
    description: "Label of the name of the Sanity field that holds the language tag",
  },
  displayNameField: {
    defaultMessage: "Display name field",
    id: "WVDlUwHhMe",
    description: "Label of the name of the Sanity field that holds the language name",
  },
  displayNameFieldHint: {
    defaultMessage: "Optional label shown in the locale picker (falls back to the tag).",
    id: "3LUJ+uRTG8",
    description: "Help text below the display name field",
  },
  sanitySourceLocale: {
    defaultMessage: "Sanity source locale",
    id: "nt3YwJs62+",
    description: "Label of the dropdown that picks the language of the original Sanity content",
  },
  chooseSanitySourceLocale: {
    defaultMessage: "Choose source locale",
    id: "73VyteH1c8",
    description: "Placeholder of the Sanity source language dropdown",
  },
  sanitySourceLocaleHint: {
    defaultMessage:
      "The Sanity language for original copy. It must be the same language as the project source, for example English (United States) maps to English (en).",
    id: "7NiWBTIlkg",
    description: "Help text below the Sanity source language dropdown",
  },
  includeDraftDocuments: {
    defaultMessage: "Include draft documents on import",
    id: "s5GeNQJ49h",
    description: "Checkbox in the Sanity settings of an automation",
  },
  overwriteSanityDrafts: {
    defaultMessage: "Overwrite Sanity drafts when remote target is newer",
    id: "RVJrFV1Eoe",
    description: "Checkbox in the Sanity settings of an automation",
  },
  existingSanityTranslations: {
    defaultMessage: "Existing Sanity translations",
    id: "KZlKhXBcVu",
    description: "Label of the choice of what to do with translations that Sanity already has",
  },
  brazeEmailTemplates: {
    defaultMessage: "Email templates (optional)",
    id: "6I4A2IQo6I",
    description: "Label of the picker of Braze email templates",
  },
  allEmailTemplates: {
    defaultMessage: "All email templates",
    id: "t0YOet/DWH",
    description:
      "Shown in the Braze email template picker when none is picked, which means all of them",
  },
  brazeContentBlocks: {
    defaultMessage: "Content Blocks (optional)",
    id: "BgKe84lZbx",
    description: "Label of the picker of Braze Content Blocks, a Braze product name",
  },
  allContentBlocks: {
    defaultMessage: "All Content Blocks",
    id: "NEaNvsUvup",
    description: "Shown in the Content Block picker when none is picked, which means all of them",
  },
  existingBrazeTranslations: {
    defaultMessage: "Existing Braze translations",
    id: "XsQyrw1Jvy",
    description: "Label of the choice of what to do with translations that Braze already has",
  },
  existingBrazeCopiesHint: {
    defaultMessage:
      "When a locale-suffixed Braze copy already exists, import it into the project. The default never overwrites work already in Hyperlocalise.",
    id: "KC+Rj0JocZ",
    description: "Help text for the choice about copies of Braze templates in other languages",
  },
  overwriteBrazeCopies: {
    defaultMessage: "Overwrite Braze copies when the remote copy is newer",
    id: "esP2AnFD9L",
    description: "Checkbox in the Braze template settings of an automation",
  },
  brazeLibraryLoadError: {
    defaultMessage: "Failed to load Braze library.",
    id: "dOLMhrG51C",
    description: "Error in place of the pickers of Braze content",
  },
  loadingActions: {
    defaultMessage: "Loading actions…",
    id: "bAsyeaFLXa",
    description: "Shown while the messages inside a Customer.io campaign load",
  },
  actionsLoadError: {
    defaultMessage: "Could not load message actions.",
    id: "wiMtUoub6P",
    description: "Error in place of the messages inside a Customer.io campaign",
  },
  noActions: {
    defaultMessage:
      "No localizable actions. Selecting this item will not import any file until a default-language email, in-app, push, SMS, Slack, Twilio, or WhatsApp action exists.",
    id: "hC9Y6rItNK",
    description: "Shown when a Customer.io campaign has no messages that can be translated",
  },
  dragAndDrop: {
    defaultMessage: "Drag-and-drop",
    id: "TSmyUe7iG2",
    description:
      "Says why a Mailchimp template cannot be imported: it was made in the drag-and-drop editor",
  },
  connectMailchimpFirst: {
    defaultMessage: "Connect Mailchimp in Integrations before choosing content.",
    id: "zZ6GS8j+xd",
    description: "Shown in place of the Mailchimp content tree when Mailchimp is not connected",
  },
  mailchimpContentLoadError: {
    defaultMessage: "Could not load Mailchimp content.",
    id: "DZaBB5wTXx",
    description: "Error in place of the Mailchimp content tree",
  },
  brazeCampaignPermissions: {
    defaultMessage:
      "This API key also needs campaigns.details, campaigns.translations.get, campaigns.translations.update, canvas.details, canvas.translations.get, and canvas.translations.update. Connect still only checks list access.",
    id: "X3aqfo9Vaz",
    description:
      "Says which Braze API permissions are needed. Do not translate the permission names.",
  },
  brazeCampaigns: {
    defaultMessage: "Campaigns (optional)",
    id: "M9sZ8Py8Ve",
    description: "Label of the picker of Braze campaigns",
  },
  allDraftCampaigns: {
    defaultMessage: "All draft campaigns",
    id: "aFJUC1v/rO",
    description: "Shown in the Braze campaign picker when none is picked, which means all drafts",
  },
  brazeCanvases: {
    defaultMessage: "Canvases (optional)",
    id: "4Us/hEvqVF",
    description: "Label of the picker of Braze Canvases, a Braze product name",
  },
  allDraftCanvases: {
    defaultMessage: "All draft Canvases",
    id: "EAl2zrFxBJ",
    description: "Shown in the Braze Canvas picker when none is picked, which means all drafts",
  },
  existingBrazeTranslationsHint: {
    defaultMessage:
      "When Braze already has a locale map, import it into the project. The default never overwrites work already in Hyperlocalise.",
    id: "AyE/M+yNGe",
    description: "Help text for the choice about translations that Braze already has",
  },
  overwriteBrazeTranslations: {
    defaultMessage: "Overwrite Braze translations when the remote locale is newer",
    id: "D0VhJy6iTT",
    description: "Checkbox in the Braze campaign settings of an automation",
  },
  brazeCampaignsLoadError: {
    defaultMessage: "Failed to load Braze campaigns.",
    id: "yXp07ippqa",
    description: "Error in place of the pickers of Braze campaigns",
  },
  mailchimpExistingHint: {
    defaultMessage:
      "On import, prefill target locales from Mailchimp draft copies named <code>{pattern}</code> when they exist.",
    id: "wBO1Jc8DAe",
    description:
      "Help text for the choice about translations that Mailchimp already has. {pattern} shows how the copies are named.",
  },
  selectedCount: {
    defaultMessage: "{count, number} selected",
    id: "5ZfUhnjvRK",
    description: "How many items of a group of marketing content are ticked",
  },
  selectItem: {
    defaultMessage: "Select {name}",
    id: "P29DSZAjUI",
    description: "Screen reader name of the checkbox beside one item of marketing content",
  },
  collapseItem: {
    defaultMessage: "Collapse {name}",
    id: "AaKhNUwIjM",
    description:
      "Screen reader name of the button that hides the items of a group. {name} is the group.",
  },
  expandItem: {
    defaultMessage: "Expand {name}",
    id: "VSpBl8itDc",
    description:
      "Screen reader name of the button that shows the items of a group. {name} is the group.",
  },
  sourceLanguage: {
    defaultMessage: "{language} (source)",
    id: "112IXXIhEG",
    description: "Marks the source language in a list that matches languages between two systems",
  },
  connectedRegion: {
    defaultMessage: "Connected region: {region}",
    id: "E1zQikn7U0",
    description: "Shows which Intercom data region is connected",
  },
  notOnTypes: {
    defaultMessage: "(not on {types})",
    id: "FsW9ao5n3F",
    description:
      "Follows a language in the Sanity language list. {types} lists document types that do not have the language.",
  },
  moreLocales: {
    defaultMessage: "+{count, number} more",
    id: "OdPa67Rmg9",
    description: "Follows the first 12 languages found in Sanity and counts the others",
  },
  localesPreviewFields: {
    defaultMessage:
      "Language tags for the picker below come from published <type></type> documents (<tag></tag> → tag, <title></title> → label).",
    id: "wgqZW6h0n7",
    description:
      "Explains the preview of languages found in Sanity. The empty tags show names from the Sanity schema.",
  },
  localesPreviewEmptyDefault: {
    defaultMessage:
      "No published documents matched <type></type> with a defined <tag></tag> field. Add locale documents in Studio or map a custom type below.",
    id: "QVnAItG2L4",
    description:
      "Shown when no languages are found in Sanity with the default settings. The empty tags show names from the Sanity schema.",
  },
  localesPreviewEmptyCustom: {
    defaultMessage:
      "No published documents matched <type></type> with a defined <tag></tag> field. Try another document type or field name, or reset to Sanity defaults.",
    id: "7XARFuqiDZ",
    description:
      "Shown when no languages are found in Sanity with custom settings. The empty tags show names from the Sanity schema.",
  },
  documentTypeHint: {
    defaultMessage: "Sanity document type that stores each language (usually <code>locale</code>).",
    id: "ea7pba0CMs",
    description:
      "Help text below the Sanity document type field. Do not translate the word in the code tags.",
  },
  languageTagFieldHint: {
    defaultMessage: "Field whose value becomes the BCP-47 tag (for example <code>en-US</code>).",
    id: "k1SjTs86IQ",
    description:
      "Help text below the language tag field. BCP-47 is the standard for language tags.",
  },
  defaultLanguageAction: {
    defaultMessage: "{type} · Default",
    id: "W6iXjKufaO",
    description: "Beside a Customer.io message: its type, and that it is in the default language",
  },
  hiddenVariants: {
    defaultMessage:
      "{count, plural, one {# translated variant hidden.} other {# translated variants hidden.}}",
    id: "djyh/pQj6Q",
    description: "Says how many translations of Customer.io messages are not listed",
  },
  broadcastsLoadError: {
    defaultMessage: "Could not load broadcasts.",
    id: "uBIFceGZhW",
    description: "Error in place of the Customer.io broadcasts",
  },
  campaignsLoadError: {
    defaultMessage: "Could not load campaigns.",
    id: "ddhH+e2AKg",
    description: "Error in place of the Customer.io campaigns",
  },
  newslettersLoadError: {
    defaultMessage: "Could not load newsletters.",
    id: "C8UDV2DRl7",
    description: "Error in place of the Customer.io newsletters",
  },
  transactionalLoadError: {
    defaultMessage: "Could not load transactional messages.",
    id: "9ZVN4wDScp",
    description: "Error in place of the Customer.io transactional messages",
  },
  noMailchimpCampaigns: {
    defaultMessage: "No importable campaigns found.",
    id: "XdeYllasff",
    description: "Shown when Mailchimp has no campaigns that can be imported",
  },
  noMailchimpTemplates: {
    defaultMessage: "No importable templates found.",
    id: "sc6Lw3k/N5",
    description: "Shown when Mailchimp has no templates that can be imported",
  },
  groupBroadcasts: {
    defaultMessage: "Broadcasts",
    id: "BnqbUFkzUs",
    description: "Group of Customer.io broadcasts in a content tree",
  },
  groupCampaigns: {
    defaultMessage: "Campaigns",
    id: "FZQnAPxFAi",
    description: "Group of marketing campaigns in a content tree",
  },
  groupNewsletters: {
    defaultMessage: "Newsletters",
    id: "+fMxDOP7jb",
    description: "Group of Customer.io newsletters in a content tree",
  },
  groupTransactional: {
    defaultMessage: "Transactional",
    id: "uAcj/jU/JY",
    description: "Group of Customer.io transactional messages in a content tree",
  },
  groupEmails: {
    defaultMessage: "Emails",
    id: "RdCu21oBlr",
    description: "Group of HubSpot emails in a content tree",
  },
  groupBlogPosts: {
    defaultMessage: "Blog posts",
    id: "RXK64qHpWo",
    description: "Group of HubSpot blog posts in a content tree",
  },
  groupForms: {
    defaultMessage: "Forms",
    id: "/fpLDXt48Y",
    description: "Group of HubSpot forms in a content tree",
  },
  groupTemplates: {
    defaultMessage: "Templates",
    id: "KWLOG1feIp",
    description: "Group of Mailchimp templates in a content tree",
  },
  policySeedEmpty: {
    defaultMessage: "Only empty locales",
    id: "PK2/olZEb+",
    description: "Choice about existing translations: import them only where the project has none",
  },
  policyRefreshImported: {
    defaultMessage: "Refresh imported locales",
    id: "2BX08B4gB1",
    description:
      "Choice about existing translations: also update the ones that came from the connected tool",
  },
  policyOverwriteAll: {
    defaultMessage: "Overwrite all locales",
    id: "U3WV6ppGKo",
    description: "Choice about existing translations: replace what the project has",
  },
  summaryChooseDataset: {
    defaultMessage: "Choose a dataset to detect locale documents",
    id: "Ucr+MKnatt",
    description: "Summary of the Locales collection section when no Sanity dataset is picked",
  },
  summaryChecking: {
    defaultMessage: "Checking Locales collection…",
    id: "iR7aHh6HTp",
    description: "Summary of the Locales collection section while languages load",
  },
  summaryLocales: {
    defaultMessage:
      "{count, plural, one {# locale from {documentType}} other {# locales from {documentType}}}",
    id: "GSwIVctZ58",
    description:
      "Summary of the Locales collection section. {documentType} is the Sanity document type.",
  },
  summaryNoMatches: {
    defaultMessage: "No matching documents. Try other field names",
    id: "WAZF70CppR",
    description: "Summary of the Locales collection section when custom settings find no languages",
  },
  summaryNoLocales: {
    defaultMessage: "No locale documents in dataset",
    id: "qvwS2/+LVW",
    description:
      "Summary of the Locales collection section when the default settings find no languages",
  },
  regionUs: {
    defaultMessage: "US",
    id: "c9AVjLpcfc",
    description: "Intercom data region: United States",
  },
  regionEurope: {
    defaultMessage: "Europe",
    id: "xpfM8jk81/",
    description: "Intercom data region",
  },
  regionAustralia: {
    defaultMessage: "Australia",
    id: "QyMsQbXwr+",
    description: "Intercom data region",
  },
  localesInferred: {
    defaultMessage: "Inferred from content. Add a Locales collection in Studio for an exact list.",
    id: "86Bkhj+wnz",
    description: "Says that the Sanity languages were guessed from the content",
  },
  noLocalesFound: {
    defaultMessage: "No locales found.",
    id: "y22HcRgUAi",
    description: "Shown when no languages are found in the Sanity dataset",
  },
  localesFromCollection: {
    defaultMessage:
      "{count, plural, one {From Locales collection (# locale).} other {From Locales collection (# locales).}}",
    id: "Kz038XBmGM",
    description: "Says how many languages were read from the Locales collection in Sanity",
  },
});
