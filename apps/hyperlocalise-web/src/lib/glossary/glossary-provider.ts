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

import { CrowdinGlossary as CrowdinGlossaryProduct } from "./crowdin-glossary";
import { Glossary, type GlossaryConceptInput, type NativeGlossaryTermInput } from "./glossary";
import { isQueryableNativeGlossaryId } from "./glossary-persisted-id";
import { NativeGlossary as NativeGlossaryProduct } from "./native-glossary";
import type { GlossaryProviderContext } from "./glossary-provider-context";

export type { GlossaryProviderContext };

export { Glossary } from "./glossary";

export abstract class GlossaryFactory {
  constructor(protected readonly input: GlossaryProviderContext) {}

  abstract createGlossary(): Glossary;
}

class NativeGlossaryFactory extends GlossaryFactory {
  createGlossary() {
    return new NativeGlossaryProduct(this.input);
  }
}

class CrowdinGlossaryFactory extends GlossaryFactory {
  createGlossary() {
    return new CrowdinGlossaryProduct(this.input);
  }
}

export function createGlossaryFactory(input: GlossaryProviderContext): GlossaryFactory {
  if (input.glossary.source === "native") return new NativeGlossaryFactory(input);
  if (input.glossary.externalProviderKind === "crowdin") {
    return new CrowdinGlossaryFactory(input);
  }
  throw new Error("glossary_provider_not_supported");
}

export function createGlossary(input: GlossaryProviderContext): Glossary {
  return createGlossaryFactory(input).createGlossary();
}

export function getGlossaryProduct(input: GlossaryProviderContext): Glossary | null {
  try {
    return createGlossary(input);
  } catch (error) {
    if (error instanceof Error && error.message === "glossary_provider_not_supported") {
      return null;
    }
    throw error;
  }
}

/** Read mirrored sync rows from the database; live provider glossaries still use the TMS adapter. */
export function getGlossaryPersistedReadProduct(input: GlossaryProviderContext): Glossary | null {
  const { glossary } = input;
  if (
    glossary.source === "native" ||
    (glossary.source === "external_tms" && isQueryableNativeGlossaryId(glossary.id))
  ) {
    return new NativeGlossaryProduct(input);
  }
  return getGlossaryProduct(input);
}

export function crowdinConceptId(conceptId: number): string {
  return String(conceptId);
}

export function crowdinTermId(termId: number): string {
  return String(termId);
}

export async function getGlossaryProvider(input: GlossaryProviderContext): Promise<Glossary> {
  const glossary = createGlossary(input);
  if (glossary instanceof CrowdinGlossaryProduct) await glossary.validate();
  return glossary;
}

async function getCrowdinGlossaryProduct(
  input: GlossaryProviderContext,
): Promise<CrowdinGlossaryProduct> {
  const glossary = createGlossary(input);
  if (!(glossary instanceof CrowdinGlossaryProduct)) {
    throw new Error("glossary_provider_not_supported");
  }
  return glossary;
}

export async function getCrowdinGlossary(input: GlossaryProviderContext) {
  const glossary = await getCrowdinGlossaryProduct(input);
  return glossary.get();
}

export async function updateCrowdinGlossary(
  input: GlossaryProviderContext,
  payload: { name?: string; description?: string },
) {
  const glossary = await getCrowdinGlossaryProduct(input);
  return glossary.update(payload);
}

export async function deleteCrowdinGlossary(input: GlossaryProviderContext) {
  const glossary = await getCrowdinGlossaryProduct(input);
  await glossary.delete();
}

export async function listCrowdinConcepts(input: GlossaryProviderContext) {
  const glossary = await getCrowdinGlossaryProduct(input);
  return glossary.listConcepts();
}

export async function getCrowdinConcept(input: GlossaryProviderContext, conceptId: string) {
  const glossary = await getCrowdinGlossaryProduct(input);
  return glossary.getConcept(conceptId);
}

export async function createCrowdinConcept(
  input: GlossaryProviderContext,
  concept: GlossaryConceptInput,
) {
  const glossary = await getCrowdinGlossaryProduct(input);
  return glossary.createConcept(concept);
}

export async function updateCrowdinConcept(
  input: GlossaryProviderContext,
  conceptId: string,
  concept: GlossaryConceptInput,
) {
  const glossary = await getCrowdinGlossaryProduct(input);
  return glossary.updateConcept(conceptId, concept);
}

export async function deleteCrowdinConcept(input: GlossaryProviderContext, conceptId: string) {
  const glossary = await getCrowdinGlossaryProduct(input);
  return glossary.deleteConcept(conceptId);
}

export async function createCrowdinTerm(
  input: GlossaryProviderContext,
  conceptId: string,
  term: NativeGlossaryTermInput,
) {
  const glossary = await getCrowdinGlossaryProduct(input);
  return glossary.createTerm(conceptId, term);
}

export async function updateCrowdinTerm(
  input: GlossaryProviderContext,
  conceptId: string,
  termId: string,
  term: NativeGlossaryTermInput,
) {
  const glossary = await getCrowdinGlossaryProduct(input);
  return glossary.updateTerm(conceptId, termId, term);
}

export async function deleteCrowdinTerm(
  input: GlossaryProviderContext,
  conceptId: string,
  termId: string,
) {
  const glossary = await getCrowdinGlossaryProduct(input);
  return glossary.deleteTerm(conceptId, termId);
}
