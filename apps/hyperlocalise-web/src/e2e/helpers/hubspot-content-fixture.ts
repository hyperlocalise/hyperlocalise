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
/** Blog posts and forms in docker/hubspot-mock-e2e/server.mjs. Its emails are in hubspot-fixture.ts. */
import type { HubspotFormDefinition } from "@/lib/hubspot/form-definition";

import { hubspotControl } from "./hubspot-fixture";

/** A section of a post's layout, with one text module. */
type PostSections = Record<string, { rows: { text: { params: { html: string } } }[] }>;

export type HubspotPost = {
  id: string;
  name: string;
  language: string;
  slug: string;
  /** The blog that the post is in. */
  contentGroupId: string;
  translatedFromId?: string;
  isPublished?: boolean;
  htmlTitle: string;
  metaDescription: string;
  postBody: string;
  postSummary?: string;
  layoutSections: PostSections;
  /** What a marketer sees next to the published text. */
  draft?: Partial<Omit<HubspotPost, "id" | "draft">>;
};

export type HubspotForm = HubspotFormDefinition & { id: string; name: string };

type HubspotBlog = { id: string; language: string; translatedFromId?: string };

export const hubspotSections = (texts: Record<string, string>): PostSections =>
  Object.fromEntries(
    Object.entries(texts).map(([id, html]) => [id, { rows: [{ text: { params: { html } } }] }]),
  );

/** Fills the account that a token reaches. */
export async function loadHubspotContent(
  token: string,
  content: { posts?: HubspotPost[]; blogs?: HubspotBlog[]; forms?: HubspotForm[] },
) {
  await hubspotControl("PUT", `/accounts/${token}`, content);
}

/** Every post as HubSpot has it, in the order they were made. */
export async function readHubspotPosts(token: string) {
  const response = await hubspotControl("GET", `/accounts/${token}/posts`);
  return Object.values((await response.json()) as Record<string, HubspotPost>);
}

/** Every form as HubSpot has it, by name. */
export async function readHubspotForms(token: string) {
  const response = await hubspotControl("GET", `/accounts/${token}/forms`);
  const forms = Object.values((await response.json()) as Record<string, HubspotForm>);
  return Object.fromEntries(forms.map((form) => [form.name, form]));
}

/** A marketer changes a post. A published one is published again, unless they only save a draft. */
export async function editHubspotPost(
  token: string,
  id: string,
  { draft = false, ...change }: Partial<Omit<HubspotPost, "id" | "draft">> & { draft?: boolean },
) {
  await hubspotControl("PATCH", `/accounts/${token}/posts/${id}`, { ...change, draft });
}

export async function editHubspotForm(token: string, id: string, change: Partial<HubspotForm>) {
  await hubspotControl("PATCH", `/accounts/${token}/forms/${id}`, change);
}

export async function deleteHubspotForm(token: string, id: string) {
  await hubspotControl("DELETE", `/accounts/${token}/forms/${id}`);
}

/** The text of a post: its title, description, article and sections. */
export function hubspotPostTexts(post: HubspotPost) {
  const { htmlTitle, metaDescription, postBody, layoutSections } = { ...post, ...post.draft };
  return {
    htmlTitle,
    metaDescription,
    postBody,
    ...Object.fromEntries(
      Object.entries(layoutSections).map(([id, { rows }]) => [id, rows[0]?.text.params.html]),
    ),
  };
}

/** The text of a form: what it says, and the labels of its fields and their options, by name. */
export function hubspotFormTexts({ displayOptions, configuration, fieldGroups }: HubspotForm) {
  const groups = fieldGroups ?? [];
  const fields = groups.flatMap((group) => group.fields ?? []);
  return {
    submit: displayOptions?.submitButtonText,
    thanks: configuration?.postSubmitAction?.value,
    headings: groups.flatMap(({ richText }) => (richText ? [richText] : [])),
    labels: Object.fromEntries(fields.map(({ name, label }) => [name, label])),
    options: Object.fromEntries(
      fields.flatMap(({ options = [] }) => options.map(({ value, label }) => [value, label])),
    ),
  };
}
