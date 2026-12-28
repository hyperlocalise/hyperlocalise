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
// @vitest-environment happy-dom

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithIntl } from "@/packages/render-with-intl";

import {
  ContentEditorEditGlossaryTermDialog,
  type ContentEditorGlossaryTermRequests,
} from "./edit-glossary-term";
import { matchedGlossaryConceptFixture } from "./glossary-concept-card.fixture";
import { ContentEditorGlossaryGuidance } from "./glossary-guidance";
import { editableResellerConcept } from "./glossary-term-changes.fixture";

const concept = { ...matchedGlossaryConceptFixture, conceptId: "reseller", canEdit: true };

function renderGuidance({
  shown = concept,
  ...overrides
}: Partial<ContentEditorGlossaryTermRequests> & { shown?: typeof concept } = {}) {
  const requests = {
    load: vi.fn(async () => editableResellerConcept),
    save: vi.fn(async () => undefined),
    deleteConcept: vi.fn(async () => undefined),
    ...overrides,
  };
  const onGlossaryTermChanged = vi.fn();
  const guidance = (props: { isLoading?: boolean; concepts?: (typeof concept)[] } = {}) => (
    <ContentEditorGlossaryGuidance
      renderGlossaryLink={({ children, ...link }) => <a {...link}>{children}</a>}
      renderEditGlossaryTerm={(dialog) => (
        <ContentEditorEditGlossaryTermDialog {...dialog} requests={requests} />
      )}
      intelligence={{ glossaryTerms: [], glossaryConcepts: props.concepts ?? [shown] }}
      isLoading={props.isLoading}
      segmentId="segment-1"
      sourceText="Reseller"
      targetLocale="vi-VN"
      onGlossaryTermChanged={onGlossaryTermChanged}
    />
  );
  const view = renderWithIntl(guidance());
  return {
    requests,
    onGlossaryTermChanged,
    rerender: (props: Parameters<typeof guidance>[0]) => view.rerender(guidance(props)),
  };
}

async function openTerm(name: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: `Edit ${name}` }));
  const dialog = within(await screen.findByRole("dialog"));
  await dialog.findByRole("textbox", { name: "Term" });
  return { user, dialog };
}

describe("ContentEditorEditGlossaryTermDialog", () => {
  it("is only offered to people who may change the glossary", () => {
    renderGuidance({ shown: { ...concept, canEdit: false } });

    expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
  });

  it("saves the changed term, and says so once the concepts have loaded again", async () => {
    const { requests, onGlossaryTermChanged } = renderGuidance();
    const { user, dialog } = await openTerm("Đại lý");
    expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();

    const term = dialog.getByRole("textbox", { name: "Term" });
    await user.clear(term);
    await user.click(dialog.getByRole("button", { name: "Save" }));
    expect(requests.save).not.toHaveBeenCalled();
    expect(dialog.getByText("Enter the term, or delete it")).toBeInTheDocument();
    await user.type(term, "Nhà phân phối");
    await user.click(dialog.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onGlossaryTermChanged).toHaveBeenCalledOnce());
    expect(requests.save).toHaveBeenCalledWith("glossary-partner", "reseller", {
      terms: [{ id: "reseller-vi-preferred", term: "Nhà phân phối" }],
      preserveOmittedTerms: true,
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the concepts on screen while they load again", async () => {
    const { onGlossaryTermChanged, rerender } = renderGuidance({
      save: vi.fn(async () => undefined),
    });
    onGlossaryTermChanged.mockImplementation(() => rerender({ isLoading: true }));
    const { user, dialog } = await openTerm("Nhà bán lại");
    await user.click(dialog.getByRole("button", { name: "Delete term" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete term" }),
    );

    await waitFor(() => expect(onGlossaryTermChanged).toHaveBeenCalledOnce());
    expect(screen.getByRole("article")).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: "Checking the glossary for matches" }),
    ).not.toBeInTheDocument();

    rerender({ concepts: [] });
    expect(await screen.findByText("Deleted", { ignore: "[aria-live]" })).toBeInTheDocument();
  });

  it("deletes the concept with its only source term, and keeps the question when that fails", async () => {
    const deleteConcept = vi.fn(async () => {
      throw new Error("You can't change this glossary.");
    });
    const { requests } = renderGuidance({ deleteConcept });
    const { user, dialog } = await openTerm("Reseller");
    await user.click(dialog.getByRole("button", { name: "Delete concept" }));
    const question = within(await screen.findByRole("alertdialog"));
    expect(question.getByText(/the whole concept goes/)).toBeInTheDocument();
    await user.click(question.getByRole("button", { name: "Delete concept" }));

    expect(await question.findByText("You can't change this glossary.")).toBeInTheDocument();
    expect(deleteConcept).toHaveBeenCalledWith("glossary-partner", "reseller");
    expect(requests.save).not.toHaveBeenCalled();
  });

  it("says when somebody deleted the term in the meantime", async () => {
    renderGuidance({
      load: vi.fn(async () => ({
        ...editableResellerConcept,
        terms: editableResellerConcept.terms.slice(0, 1),
      })),
    });
    await userEvent.setup().click(screen.getByRole("button", { name: "Edit Đại lý" }));

    expect(await screen.findByText("This term was deleted")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete term" })).not.toBeInTheDocument();
  });
});
