// @vitest-environment happy-dom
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
import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";

import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
} from "./combobox";

type Locale = { code: string; name: string };
const LOCALES: Locale[] = [
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "ja", name: "Japanese" },
];

function LocaleList() {
  return (
    <ComboboxContent>
      <ComboboxEmpty>No locales found</ComboboxEmpty>
      <ComboboxList>
        {(locale: Locale) => (
          <ComboboxItem key={locale.code} value={locale}>
            {locale.name}
          </ComboboxItem>
        )}
      </ComboboxList>
    </ComboboxContent>
  );
}

const ITEM_PROPS = {
  items: LOCALES,
  itemToValue: (locale: Locale) => locale.code,
  itemToLabel: (locale: Locale) => locale.name,
  itemToKeywords: (locale: Locale) => [locale.code],
};

describe("Combobox", () => {
  it("finds an item by keyword and shows its label once chosen", async () => {
    render(
      <Combobox {...ITEM_PROPS}>
        <ComboboxInput aria-label="Language" />
        <LocaleList />
      </Combobox>,
    );
    const input = screen.getByRole("combobox", { name: "Language" });
    await userEvent.type(input, "de");
    await userEvent.click(await screen.findByRole("option", { name: "German" }));
    await waitFor(() => expect(input).toHaveValue("German"));
  });

  it("shows the label of a value that arrives later", async () => {
    const field = (value: Locale | null) => (
      <Combobox {...ITEM_PROPS} value={value}>
        <ComboboxInput aria-label="Language" />
        <LocaleList />
      </Combobox>
    );
    const view = render(field(null));
    // A copy, as a separate request would return it.
    view.rerender(field({ code: "ja", name: "Japanese" }));
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveValue("Japanese"));
  });

  it("adds and removes chips", async () => {
    function Locales() {
      const [value, setValue] = useState<Locale[]>([{ code: "fr", name: "French" }]);
      return (
        <Combobox {...ITEM_PROPS} multiple value={value} onValueChange={setValue}>
          <ComboboxChips>
            <ComboboxValue>
              {value.map((locale) => (
                <ComboboxChip
                  key={locale.code}
                  value={locale}
                  removeLabel={"Remove " + locale.name}
                >
                  {locale.name}
                </ComboboxChip>
              ))}
            </ComboboxValue>
            <ComboboxChipsInput aria-label="Languages" />
          </ComboboxChips>
          <LocaleList />
        </Combobox>
      );
    }
    render(<Locales />);
    await userEvent.click(screen.getByRole("combobox", { name: "Languages" }));
    await userEvent.click(await screen.findByRole("option", { name: "German" }));
    expect(await screen.findByRole("button", { name: "Remove German" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove French" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Remove French" })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: "Remove German" })).toBeInTheDocument();
  });
});
