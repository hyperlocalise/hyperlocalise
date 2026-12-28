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
import {
  CopyIcon,
  FolderOpenIcon,
  PencilSimpleIcon,
  TrashIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "./dropdown-menu";
import { Input } from "./input";
import { Box } from "./layout/box";
import { Row } from "./layout/row";
import { PersonAvatar } from "./person-avatar";
import { RowMenu, RowMenuButton, RowMenuLinkItems } from "./row-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "./table";
import { Text } from "./typography";

const onRename = fn();

function Items({ name }: { name: string }) {
  return (
    <>
      <RowMenuLinkItems link={<a href={`#${name}`} />} icon={<FolderOpenIcon />}>
        Open project
      </RowMenuLinkItems>
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger
          value={
            <>
              <PersonAvatar name="Mina Chen" size="xs" />
              Mina
            </>
          }
        >
          <UserCircleIcon />
          Owner
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup value="mina">
            <DropdownMenuRadioItem value="mina">Mina Chen</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="otto">Otto Berg</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem onClick={() => onRename(name)}>
        <PencilSimpleIcon />
        Rename…
      </DropdownMenuItem>
      <DropdownMenuItem>
        <CopyIcon />
        Copy project…
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive">
        <TrashIcon />
        Delete project…
      </DropdownMenuItem>
    </>
  );
}

const meta = {
  title: "UI/Row Menu",
  component: RowMenu,
  subcomponents: { RowMenuButton, RowMenuLinkItems },
  tags: ["autodocs"],
  args: { label: "Actions", items: null, children: <div /> },
} satisfies Meta<typeof RowMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Right-click a row, or press the button at its end. Both open the same menu. */
export const InATable: Story = {
  render: () => (
    <Table aria-label="Projects" frame="card" rowHover density="one-line">
      <TableHeader background="muted">
        <TableRow>
          <TableHead>Project</TableHead>
          <TableHead>Languages</TableHead>
          <TableHead width="icon" hideLabel>
            Actions
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {["Website", "Mobile app", "Help center"].map((name, index) => (
          <RowMenu key={name} label={`Actions for ${name}`} items={<Items name={name} />}>
            <TableRow>
              <TableRowHeader>
                <a href={`#${name}`}>{name}</a>
              </TableRowHeader>
              <TableCell>{index + 3}</TableCell>
              <TableCell align="end">
                <RowMenuButton />
              </TableCell>
            </TableRow>
          </RowMenu>
        ))}
      </TableBody>
    </Table>
  ),
  play: async ({ canvas }) => {
    const row = canvas.getByRole("row", { name: /Mobile app/ });
    await userEvent.pointer({ keys: "[MouseRight]", target: canvas.getByText("Mobile app") });
    await waitFor(() =>
      expect(screen.getByRole("menu", { name: "Actions for Mobile app" })).toBeVisible(),
    );
    await expect(row).toHaveAttribute("data-open");
  },
};

/** The button and the right-click share one list of items. */
export const FromTheButton: Story = {
  ...InATable,
  tags: ["!autodocs"],
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Actions for Website" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Rename…" }));
    await expect(onRename).toHaveBeenCalledWith("Website");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
};

/** A card works too. Its text field keeps the browser's own menu, for spelling and paste. */
export const OnACard: Story = {
  render: () => (
    <RowMenu label="Actions for Website" items={<Items name="Website" />}>
      <Box border="standard" borderRadius="panel" padding="2u" background="surface">
        <Row spacing="2u" alignY="center">
          <Text tagName="span">Website</Text>
          <Input aria-label="Note" defaultValue="Right-click here for the browser's menu" />
          <RowMenuButton />
        </Row>
      </Box>
    </RowMenu>
  ),
  play: async ({ canvas }) => {
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: canvas.getByRole("textbox", { name: "Note" }),
    });
    await expect(screen.queryByRole("menu")).toBeNull();
    await userEvent.pointer({ keys: "[MouseRight]", target: canvas.getByText("Website") });
    await waitFor(() => expect(screen.getByRole("menu")).toBeVisible());
  },
};

/** German names are long, and Vietnamese and Arabic names have tall letters or read the other way. */
export const WorstCase: Story = {
  render: () => (
    <Table aria-label="Projekte" frame="card" rowHover density="one-line">
      <TableBody>
        {["Benachrichtigungseinstellungen", "J", "إعدادات الإشعارات والخصوصية"].map((name) => (
          <RowMenu
            key={name}
            label={`Aktionen für ${name}`}
            items={
              <>
                <RowMenuLinkItems link={<a href={`#${name}`} />} icon={<FolderOpenIcon />}>
                  Benachrichtigungseinstellungen des Projekts öffnen
                </RowMenuLinkItems>
                <DropdownMenuSeparator />
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger
                    value={
                      <>
                        <PersonAvatar name="Aleksandra Wiśniewska-Kowalczyk" size="xs" />
                        <Text tagName="span" size="inherit" lineClamp={1}>
                          Aleksandra Wiśniewska-Kowalczyk
                        </Text>
                      </>
                    }
                  >
                    <UserCircleIcon />
                    Zuständigkeitsverantwortliche Person
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <DropdownMenuItem>Đặng Thị Ngọc Hân</DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuItem variant="destructive">
                  <TrashIcon />
                  Projekt mit allen Übersetzungen unwiderruflich löschen…
                </DropdownMenuItem>
              </>
            }
          >
            <TableRow>
              <TableRowHeader>{name}</TableRowHeader>
              <TableCell align="end">
                <RowMenuButton />
              </TableCell>
            </TableRow>
          </RowMenu>
        ))}
      </TableBody>
    </Table>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Aktionen für J" }));
    const item = await screen.findByRole("menuitem", { name: /löschen…$/ });
    await waitFor(() => expect(item).toBeVisible());
    await expect(item.scrollWidth).toBeLessThanOrEqual(item.clientWidth);
  },
};
