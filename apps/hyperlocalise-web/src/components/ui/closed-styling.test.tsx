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
import { fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "./accordion";
import { AgentLoader, AgentProgress, AgentProgressFinish } from "./agent-progress";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "./alert";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog";
import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from "./avatar";
import { Badge } from "./badge";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "./breadcrumb";
import { Button, ButtonChevron, ButtonCount, ButtonIndicator } from "./button";
import { ButtonGroup, ButtonGroupSeparator, ButtonGroupText } from "./button-group";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./card";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "./carousel";
import { ChartContainer, ChartLegendContent, ChartTooltipContent } from "./chart";
import { Checkbox } from "./checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./collapsible";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
} from "./combobox";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "./command";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "./empty";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "./hover-card";
import { Input } from "./input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from "./input-group";
import {
  Message,
  MessageAvatar,
  MessageBubble,
  MessageContent,
  MessageFooter,
  MessageGroup,
  MessageHeader,
} from "./message";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "./popover";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";
import { Switch } from "./switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";
import { Textarea } from "./textarea";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuContextTrigger,
  DropdownMenuGroup,
  DropdownMenuHint,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPanel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./dialog";
import {
  Field,
  FieldContent,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
} from "./field";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemGroup,
  ItemHeader,
  ItemMedia,
  ItemSeparator,
  ItemStack,
  ItemTitle,
} from "./item";
import { Kbd, KbdGroup } from "./kbd";
import { Label } from "./label";
import { Marker, MarkerContent, MarkerIcon } from "./marker";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "./navigation-menu";
import { PageShell } from "./page-shell";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "./resizable";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "./message-scroller";
import { DROPPED_STYLES_MESSAGE } from "./layout/tokens";
import { ScrollArea, ScrollBar } from "./scroll-area";
import {
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./sheet";
import {
  Select,
  SelectContent,
  SelectDetail,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "./select";
import { Progress, ProgressLabel, ProgressValue } from "./progress";
import { Separator } from "./separator";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
} from "./sidebar";
import { Skeleton } from "./skeleton";
import { Spinner } from "./spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarIconButton,
} from "./view-toolbar";
import {
  Text,
  Title,
  TypographyBlockquote,
  TypographyH2,
  TypographyInlineCode,
  TypographyLead,
} from "./typography";

/**
 * These components are styled by their props only. Each `@ts-expect-error` fails the type check if
 * `className` or `style` comes back to the types.
 */
describe("components without className", () => {
  // Every test here drops styles on purpose, and each one is reported.
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reports styles that arrive inside spread props, which the types can't see", () => {
    const look = { "aria-hidden": true, className: "bg-primary-solid" };
    render(<Skeleton {...look} />);

    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining(DROPPED_STYLES_MESSAGE),
      "bg-primary-solid",
      expect.any(String),
    );
  });

  it("reports nothing when there are no styles to drop", () => {
    render(<Skeleton width="full" />);

    expect(console.error).not.toHaveBeenCalled();
  });

  it("ignores styling passed to a skeleton", () => {
    render(
      <>
        {/* @ts-expect-error className is not a prop */}
        <Skeleton data-testid="class" className="w-24" />
        {/* @ts-expect-error style is not a prop */}
        <Skeleton data-testid="style" style={{ color: "red" }} />
      </>,
    );
    expect(screen.getByTestId("class")).not.toHaveClass("w-24");
    expect(screen.getByTestId("style").style.color).toBe("");
  });

  it("ignores styling passed to the avatar parts", () => {
    render(
      <>
        {/* @ts-expect-error className is not a prop */}
        <AvatarGroup data-testid="group" className="p-9">
          {/* @ts-expect-error className is not a prop */}
          <Avatar data-testid="avatar" className="size-9">
            {/* @ts-expect-error className is not a prop */}
            <AvatarImage src="/logo.png" alt="" className="p-9" />
            {/* @ts-expect-error className is not a prop */}
            <AvatarFallback className="text-9xl">MC</AvatarFallback>
            {/* @ts-expect-error className is not a prop */}
            <AvatarBadge data-testid="badge" className="p-9" />
          </Avatar>
          {/* @ts-expect-error className is not a prop */}
          <AvatarGroupCount className="p-9">+3</AvatarGroupCount>
        </AvatarGroup>
      </>,
    );
    expect(screen.getByTestId("group")).not.toHaveClass("p-9");
    expect(screen.getByTestId("avatar")).not.toHaveClass("size-9");
    expect(screen.getByText("MC")).not.toHaveClass("text-9xl");
    expect(screen.getByTestId("badge")).not.toHaveClass("p-9");
    expect(screen.getByText("+3")).not.toHaveClass("p-9");
  });

  it("ignores styling passed to a badge", () => {
    render(
      <>
        {/* @ts-expect-error The badge takes no className. */}
        <Badge className="ms-2">Class</Badge>
        {/* @ts-expect-error The badge takes no style. */}
        <Badge style={{ color: "red" }}>Style</Badge>
        <Badge render={<a href="#details" className="scroll-mt-4" />}>Link</Badge>
      </>,
    );

    expect(screen.getByText("Class")).not.toHaveClass("ms-2");
    expect(screen.getByText("Style")).not.toHaveAttribute("style");
    expect(screen.getByRole("link")).toHaveClass("scroll-mt-4", "rounded-full");
  });

  it("ignores styling passed to the parts of a sidebar", () => {
    const { container } = render(
      <IntlProvider locale="en">
        {/* @ts-expect-error The provider takes no className */}
        <SidebarProvider className="p-9" style={{ color: "red" }}>
          {/* @ts-expect-error A sidebar takes no className */}
          <Sidebar className="p-9" style={{ color: "red" }}>
            {/* @ts-expect-error A header takes no className */}
            <SidebarHeader className="p-9">Acme</SidebarHeader>
            {/* @ts-expect-error The content takes no className */}
            <SidebarContent className="p-9">
              {/* @ts-expect-error A group takes no className */}
              <SidebarGroup className="p-9">
                {/* @ts-expect-error A group label takes no className */}
                <SidebarGroupLabel className="p-9">Workspace</SidebarGroupLabel>
                {/* @ts-expect-error A menu takes no className */}
                <SidebarMenu className="p-9">
                  {/* @ts-expect-error A menu item takes no className */}
                  <SidebarMenuItem className="p-9">
                    {/* @ts-expect-error A menu button takes no className */}
                    <SidebarMenuButton className="p-9">Inbox</SidebarMenuButton>
                    {/* @ts-expect-error A count takes no className */}
                    <SidebarMenuBadge className="p-9">4</SidebarMenuBadge>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroup>
            </SidebarContent>
          </Sidebar>
          {/* @ts-expect-error The area beside it takes no className */}
          <SidebarInset className="p-9" style={{ color: "red" }}>
            {/* @ts-expect-error The trigger takes no className */}
            <SidebarTrigger className="p-9" />
          </SidebarInset>
        </SidebarProvider>
      </IntlProvider>,
    );

    expect(screen.getByText("Inbox")).toBeInTheDocument();
    expect(container.querySelector(".p-9")).toBeNull();
    expect(container.querySelector('[style*="color"]')).toBeNull();
  });

  it("ignores styling passed to a title", () => {
    render(
      <>
        {/* @ts-expect-error A title takes no className or style */}
        <Title className="p-9" style={{ color: "red" }}>
          Words
        </Title>
        {/* @ts-expect-error A heading takes no className */}
        <TypographyH2 className="p-9">Pricing</TypographyH2>
      </>,
    );
    const title = screen.getByRole("heading", { name: "Words" });
    expect(title).not.toHaveClass("p-9");
    expect(title.style.color).toBe("");
    expect(screen.getByRole("heading", { name: "Pricing" })).not.toHaveClass("p-9");
  });

  it("ignores styling passed to text", () => {
    render(
      <>
        {/* @ts-expect-error Text takes no className */}
        <Text className="p-9" style={{ color: "red" }}>
          Ready
        </Text>
        {/* @ts-expect-error A lead takes no className */}
        <TypographyLead className="p-9">Lead</TypographyLead>
        {/* @ts-expect-error Inline code takes no className */}
        <TypographyInlineCode className="p-9" style={{ color: "red" }}>
          en-AU
        </TypographyInlineCode>
        {/* @ts-expect-error A quote takes no className */}
        <TypographyBlockquote className="p-9">Quote</TypographyBlockquote>
      </>,
    );

    for (const text of ["Ready", "Lead", "en-AU", "Quote"]) {
      expect(screen.getByText(text)).not.toHaveClass("p-9");
      expect(screen.getByText(text).style.color).toBe("");
    }
  });

  it("ignores styling passed to a switch", () => {
    // @ts-expect-error A switch takes no className
    render(<Switch aria-label="Alerts" className="p-9" style={{ color: "red" }} />);

    expect(screen.getByRole("switch")).not.toHaveClass("p-9");
    expect(screen.getByRole("switch").style.color).toBe("");
  });

  it("ignores styling passed to the parts of a button group", () => {
    render(
      // @ts-expect-error A button group takes no className
      <ButtonGroup className="p-9" style={{ color: "red" }}>
        {/* @ts-expect-error Button group text takes no className */}
        <ButtonGroupText className="p-9">Locales</ButtonGroupText>
      </ButtonGroup>,
    );

    expect(screen.getByText("Locales")).not.toHaveClass("p-9");
    expect(screen.getByRole("group")).not.toHaveClass("p-9");
    expect(screen.getByRole("group").style.color).toBe("");
  });

  it("ignores styling passed to the parts of a navigation menu", async () => {
    render(
      // @ts-expect-error A navigation menu takes no className
      <NavigationMenu data-testid="menu" className="p-9" style={{ color: "red" }}>
        {/* @ts-expect-error A navigation menu list takes no className */}
        <NavigationMenuList className="p-9">
          {/* @ts-expect-error A navigation menu item takes no className */}
          <NavigationMenuItem className="p-9">
            {/* @ts-expect-error A navigation menu trigger takes no className */}
            <NavigationMenuTrigger className="p-9">Product</NavigationMenuTrigger>
            {/* @ts-expect-error Navigation menu content takes no className */}
            <NavigationMenuContent className="p-9">
              {/* @ts-expect-error A navigation menu link takes no className */}
              <NavigationMenuLink href="#" className="p-9">
                Pricing
              </NavigationMenuLink>
            </NavigationMenuContent>
          </NavigationMenuItem>
        </NavigationMenuList>
      </NavigationMenu>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Product" }));

    expect(await screen.findByRole("link", { name: "Pricing" })).toBeInTheDocument();
    expect(document.querySelector(".p-9")).toBeNull();
    expect(screen.getByTestId("menu").style.color).toBe("");
  });

  it("ignores styling passed to the parts of a carousel", () => {
    render(
      <IntlProvider locale="en">
        {/* @ts-expect-error A carousel takes no className */}
        <Carousel className="p-9" style={{ color: "red" }}>
          {/* @ts-expect-error Carousel content takes no className */}
          <CarouselContent className="p-9">
            {/* @ts-expect-error A carousel item takes no className */}
            <CarouselItem className="p-9">Slide</CarouselItem>
          </CarouselContent>
          {/* @ts-expect-error A carousel button takes no className */}
          <CarouselPrevious className="p-9" />
          {/* @ts-expect-error A carousel button takes no className */}
          <CarouselNext className="p-9" />
        </Carousel>
      </IntlProvider>,
    );

    expect(screen.getByText("Slide")).toBeInTheDocument();
    expect(document.querySelector(".p-9")).toBeNull();
    expect(screen.getByRole("region").style.color).toBe("");
  });

  it("ignores styling passed to the parts of a chart", () => {
    // Recharts draws nothing in a box without a size.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(320);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(224);
    render(
      <IntlProvider locale="en">
        {/* @ts-expect-error A chart takes no className */}
        <ChartContainer data-testid="chart" config={{}} className="p-9" style={{ color: "red" }}>
          <div>
            {/* @ts-expect-error A chart tooltip takes no className */}
            <ChartTooltipContent active payload={[{ name: "Tip", value: 1 }]} className="p-9" />
            {/* @ts-expect-error A chart legend takes no className */}
            <ChartLegendContent payload={[{ value: "Legend" }]} className="p-9" />
          </div>
        </ChartContainer>
      </IntlProvider>,
    );

    expect(screen.getByText("Tip")).toBeInTheDocument();
    expect(document.querySelector(".p-9")).toBeNull();
    expect(screen.getByTestId("chart").style.color).toBe("");
  });

  it("ignores styling passed to the parts of a resizable group", () => {
    render(
      // @ts-expect-error A resizable group takes no className
      <ResizablePanelGroup data-testid="group" className="p-9">
        {/* @ts-expect-error A resizable panel takes no className */}
        <ResizablePanel id="panel" className="p-9">
          Files
        </ResizablePanel>
        {/* @ts-expect-error A resizable handle takes no className */}
        <ResizableHandle className="p-9" />
        <ResizablePanel>Editor</ResizablePanel>
      </ResizablePanelGroup>,
    );

    expect(screen.getByRole("separator")).toBeInTheDocument();
    expect(document.querySelector(".p-9")).toBeNull();
  });

  it("ignores styling passed to a page shell", () => {
    // @ts-expect-error A page shell takes no className
    render(<PageShell className="p-9" style={{ color: "red" }} />);

    expect(screen.getByRole("main")).not.toHaveClass("p-9");
    expect(screen.getByRole("main").style.color).toBe("");
  });

  it("ignores styling passed to the parts of a marker", () => {
    render(
      // @ts-expect-error A marker takes no className
      <Marker data-testid="root" className="p-9">
        {/* @ts-expect-error A marker icon takes no className */}
        <MarkerIcon data-testid="icon" className="p-9" />
        {/* @ts-expect-error A marker content takes no className */}
        <MarkerContent data-testid="content" className="p-9" style={{ color: "red" }}>
          Synced
        </MarkerContent>
      </Marker>,
    );

    for (const part of ["root", "icon", "content"]) {
      expect(screen.getByTestId(part)).not.toHaveClass("p-9");
    }
    expect(screen.getByTestId("content").style.color).toBe("");
  });

  it("ignores styling passed to the parts of a message scroller", () => {
    render(
      <IntlProvider locale="en" onError={() => undefined}>
        <MessageScrollerProvider>
          {/* @ts-expect-error A message scroller takes no className */}
          <MessageScroller data-testid="root" className="p-9">
            {/* @ts-expect-error A message scroller viewport takes no className */}
            <MessageScrollerViewport data-testid="viewport" className="p-9">
              <MessageScrollerContent
                data-testid="content"
                // @ts-expect-error A message scroller content takes no className
                className="p-9"
                style={{ color: "red" }}
              >
                {/* @ts-expect-error A message scroller item takes no className */}
                <MessageScrollerItem data-testid="item" messageId="one" className="p-9">
                  Translated
                </MessageScrollerItem>
              </MessageScrollerContent>
            </MessageScrollerViewport>
            {/* @ts-expect-error A message scroller button takes no className */}
            <MessageScrollerButton data-testid="button" className="p-9" />
          </MessageScroller>
        </MessageScrollerProvider>
      </IntlProvider>,
    );

    for (const part of ["root", "viewport", "content", "item", "button"]) {
      expect(screen.getByTestId(part)).not.toHaveClass("p-9");
    }
    expect(screen.getByTestId("content").style.color).toBe("");
  });

  it("ignores styling passed to the parts of a hover card", () => {
    render(
      <HoverCard open>
        {/* @ts-expect-error A hover card trigger takes no className */}
        <HoverCardTrigger data-testid="trigger" href="/team" className="p-9">
          Team
        </HoverCardTrigger>
        {/* @ts-expect-error A hover card content takes no className */}
        <HoverCardContent data-testid="content" className="p-9" style={{ color: "red" }}>
          Owns the glossary
        </HoverCardContent>
      </HoverCard>,
    );

    expect(screen.getByTestId("trigger")).not.toHaveClass("p-9");
    expect(screen.getByTestId("content")).not.toHaveClass("p-9");
    expect(screen.getByTestId("content").style.color).toBe("");
  });

  it("ignores styling passed to the parts of an accordion", () => {
    render(
      // @ts-expect-error An accordion takes no className
      <Accordion data-testid="accordion" className="p-9" defaultValue={["files"]}>
        {/* @ts-expect-error An accordion item takes no className */}
        <AccordionItem data-testid="item" value="files" className="p-9">
          {/* @ts-expect-error An accordion trigger takes no className */}
          <AccordionTrigger data-testid="trigger" className="p-9" style={{ color: "red" }}>
            Files
          </AccordionTrigger>
          {/* @ts-expect-error An accordion content takes no className */}
          <AccordionContent data-testid="content" className="p-9">
            JSON
          </AccordionContent>
        </AccordionItem>
      </Accordion>,
    );

    for (const id of ["accordion", "item", "trigger", "content"]) {
      expect(screen.getByTestId(id)).not.toHaveClass("p-9");
    }
    expect(screen.getByText("JSON")).not.toHaveClass("p-9");
    expect(screen.getByTestId("trigger").style.color).toBe("");
  });

  it("ignores styling passed to the progress of an agent", () => {
    render(
      <>
        {/* @ts-expect-error The mark of an agent takes no className */}
        <AgentLoader label="Working" className="p-9" />
        {/* @ts-expect-error The progress of an agent takes no className */}
        <AgentProgress value={40} aria-label="German" className="p-9" />
        {/* @ts-expect-error The progress of an agent takes no className */}
        <AgentProgress value={null} aria-label="Preparing" className="p-9" />
        {/* @ts-expect-error The end of a progress takes no className */}
        <AgentProgressFinish aria-label="French" onDone={() => {}} className="p-9" />
      </>,
    );

    expect(screen.getByRole("img", { name: "Working" })).not.toHaveClass("p-9");
    for (const name of ["German", "Preparing", "French"]) {
      expect(screen.getByRole("progressbar", { name })).not.toHaveClass("p-9");
    }
  });

  it("ignores styling passed to the parts of a progress bar", () => {
    render(
      // @ts-expect-error A progress bar takes no className
      <Progress value={40} data-testid="progress" className="p-9" style={{ color: "red" }}>
        {/* @ts-expect-error A progress label takes no className */}
        <ProgressLabel data-testid="label" className="p-9">
          German
        </ProgressLabel>
        {/* @ts-expect-error A progress value takes no className */}
        <ProgressValue data-testid="value" className="p-9" />
      </Progress>,
    );

    for (const id of ["progress", "label", "value"]) {
      expect(screen.getByTestId(id)).not.toHaveClass("p-9");
    }
    expect(screen.getByTestId("progress").style.color).toBe("");
  });

  it("ignores styling passed to keys", () => {
    render(
      // @ts-expect-error A key group takes no className
      <KbdGroup data-testid="group" className="p-9">
        {/* @ts-expect-error A key takes no className */}
        <Kbd data-testid="key" className="p-9" style={{ color: "red" }}>
          K
        </Kbd>
      </KbdGroup>,
    );

    expect(screen.getByTestId("group")).not.toHaveClass("p-9");
    expect(screen.getByTestId("key")).not.toHaveClass("p-9");
    expect(screen.getByTestId("key")).not.toHaveAttribute("style");
  });

  it("ignores styling passed to the parts of a breadcrumb", () => {
    render(
      <IntlProvider locale="en">
        {/* @ts-expect-error A breadcrumb takes no className */}
        <Breadcrumb data-testid="breadcrumb" className="p-9" style={{ color: "red" }}>
          {/* @ts-expect-error A breadcrumb list takes no className */}
          <BreadcrumbList data-testid="list" className="p-9">
            {/* @ts-expect-error A breadcrumb item takes no className */}
            <BreadcrumbItem data-testid="item" className="p-9">
              {/* @ts-expect-error A breadcrumb link takes no className */}
              <BreadcrumbLink data-testid="link" href="/projects" className="p-9" />
              {/* @ts-expect-error A breadcrumb page takes no className */}
              <BreadcrumbPage data-testid="page" className="p-9" />
              {/* @ts-expect-error A breadcrumb ellipsis takes no className */}
              <BreadcrumbEllipsis data-testid="ellipsis" className="p-9" />
            </BreadcrumbItem>
            {/* @ts-expect-error A breadcrumb separator takes no className */}
            <BreadcrumbSeparator data-testid="separator" className="p-9" />
          </BreadcrumbList>
        </Breadcrumb>
      </IntlProvider>,
    );

    for (const id of ["breadcrumb", "list", "item", "link", "page", "ellipsis", "separator"]) {
      expect(screen.getByTestId(id)).not.toHaveClass("p-9");
    }
    expect(screen.getByTestId("breadcrumb")).not.toHaveAttribute("style");
  });

  it("ignores styling passed to the parts of an item", () => {
    render(
      // @ts-expect-error An item group takes no className
      <ItemGroup data-testid="group" className="p-9">
        <li>
          {/* @ts-expect-error An item stack takes no className */}
          <ItemStack data-testid="stack" className="p-9">
            {/* @ts-expect-error An item takes no className */}
            <Item data-testid="item" className="p-9" style={{ color: "red" }}>
              {/* @ts-expect-error Item content takes no className */}
              <ItemContent data-testid="content" className="p-9" />
              {/* @ts-expect-error An item media takes no className */}
              <ItemMedia data-testid="media" className="p-9" />
              {/* @ts-expect-error An item title takes no className */}
              <ItemTitle data-testid="title" className="p-9" />
              {/* @ts-expect-error An item description takes no className */}
              <ItemDescription data-testid="description" className="p-9" />
              {/* @ts-expect-error An item actions takes no className */}
              <ItemActions data-testid="actions" className="p-9" />
              {/* @ts-expect-error An item header takes no className */}
              <ItemHeader data-testid="header" className="p-9" />
              {/* @ts-expect-error An item footer takes no className */}
              <ItemFooter data-testid="footer" className="p-9" />
            </Item>
          </ItemStack>
        </li>
      </ItemGroup>,
    );

    for (const id of [
      "group",
      "stack",
      "item",
      "content",
      "media",
      "title",
      "description",
      "actions",
      "header",
      "footer",
    ]) {
      expect(screen.getByTestId(id)).not.toHaveClass("p-9");
    }
    expect(screen.getByTestId("item")).not.toHaveAttribute("style");
  });

  it("ignores styling passed to the parts of a message", () => {
    render(
      // @ts-expect-error A message group takes no className
      <MessageGroup data-testid="group" className="p-9">
        {/* @ts-expect-error A message takes no className */}
        <Message data-testid="message" className="p-9" style={{ color: "red" }}>
          {/* @ts-expect-error A message avatar takes no className */}
          <MessageAvatar data-testid="avatar" className="p-9" />
          {/* @ts-expect-error Message content takes no className */}
          <MessageContent data-testid="content" className="p-9">
            {/* @ts-expect-error A message header takes no className */}
            <MessageHeader data-testid="header" className="p-9" />
            {/* @ts-expect-error A message bubble takes no className */}
            <MessageBubble data-testid="bubble" className="p-9" />
            {/* @ts-expect-error A message footer takes no className */}
            <MessageFooter data-testid="footer" className="p-9" />
          </MessageContent>
        </Message>
      </MessageGroup>,
    );

    for (const id of ["group", "message", "avatar", "content", "header", "bubble", "footer"]) {
      expect(screen.getByTestId(id)).not.toHaveClass("p-9");
    }
    expect(screen.getByTestId("message")).not.toHaveAttribute("style");
  });

  it("ignores styling passed to the parts of an empty state", () => {
    render(
      // @ts-expect-error An empty state takes no className
      <Empty data-testid="empty" className="p-9" style={{ color: "red" }}>
        {/* @ts-expect-error An empty state header takes no className */}
        <EmptyHeader data-testid="header" className="p-9">
          {/* @ts-expect-error An empty state icon takes no className */}
          <EmptyMedia data-testid="media" className="p-9" />
          {/* @ts-expect-error An empty state title takes no className */}
          <EmptyTitle data-testid="title" className="p-9">
            No files yet
          </EmptyTitle>
          {/* @ts-expect-error An empty state description takes no className */}
          <EmptyDescription data-testid="description" className="p-9">
            Upload one to start.
          </EmptyDescription>
        </EmptyHeader>
        {/* @ts-expect-error Empty state content takes no className */}
        <EmptyContent data-testid="content" className="p-9" />
      </Empty>,
    );

    for (const id of ["empty", "header", "media", "title", "description", "content"]) {
      expect(screen.getByTestId(id)).not.toHaveClass("p-9");
    }
    expect(screen.getByTestId("empty")).not.toHaveAttribute("style");
  });

  it("ignores styling passed to the parts of a command list", () => {
    render(
      <IntlProvider locale="en" onError={() => undefined}>
        {/* @ts-expect-error A command list takes no className */}
        <Command data-testid="command" className="p-9">
          {/* @ts-expect-error A command input takes no className */}
          <CommandInput placeholder="Search" className="p-9" />
          <CommandList>
            {/* @ts-expect-error A command group takes no className */}
            <CommandGroup data-testid="group" className="p-9">
              {/* @ts-expect-error A command item takes no className */}
              <CommandItem value="sync" className="p-9">
                Sync
                {/* @ts-expect-error A command shortcut takes no className */}
                <CommandShortcut data-testid="shortcut" className="p-9">
                  S
                </CommandShortcut>
              </CommandItem>
            </CommandGroup>
            {/* @ts-expect-error A command separator takes no className */}
            <CommandSeparator data-testid="separator" className="p-9" />
          </CommandList>
          {/* @ts-expect-error An empty state takes no className */}
          <CommandEmpty className="p-9">Nothing found</CommandEmpty>
        </Command>
      </IntlProvider>,
    );

    for (const id of ["command", "group", "shortcut", "separator"]) {
      expect(screen.getByTestId(id)).not.toHaveClass("p-9");
    }
    expect(screen.getByRole("combobox", { name: "Search" })).not.toHaveClass("p-9");
    expect(screen.getByRole("option")).not.toHaveClass("p-9");
  });

  it("ignores styling passed to the parts of a combobox", () => {
    const locale = { code: "fr", name: "French" };
    render(
      <Combobox
        items={[locale]}
        itemToValue={(item) => item.code}
        itemToLabel={(item) => item.name}
        multiple
        defaultValue={[locale]}
        defaultOpen
      >
        {/* @ts-expect-error Combobox chips take no className */}
        <ComboboxChips data-testid="chips" className="p-9">
          {/* @ts-expect-error A combobox chip takes no className */}
          <ComboboxChip data-testid="chip" value={locale} removeLabel="Remove" className="p-9">
            French
          </ComboboxChip>
          {/* @ts-expect-error A combobox chips input takes no className */}
          <ComboboxChipsInput aria-label="Locales" className="p-9" />
        </ComboboxChips>
        {/* @ts-expect-error Combobox content takes no className */}
        <ComboboxContent data-testid="content" className="p-9">
          {/* @ts-expect-error An empty state takes no className */}
          <ComboboxEmpty data-testid="empty" className="p-9">
            Nothing found
          </ComboboxEmpty>
          <ComboboxList>
            {(item: typeof locale) => (
              // @ts-expect-error A combobox item takes no className
              <ComboboxItem data-testid="item" key={item.code} value={item} className="p-9">
                {item.name}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );

    for (const id of ["chips", "chip", "content", "empty", "item"]) {
      expect(screen.getByTestId(id)).not.toHaveClass("p-9");
    }
    expect(screen.getByRole("combobox", { name: "Locales" })).not.toHaveClass("p-9");
  });

  it("ignores styling passed to a toggle group and its items", () => {
    render(
      // @ts-expect-error A toggle group takes no className
      <ToggleGroup aria-label="Locales" className="p-9">
        {/* @ts-expect-error A toggle group item takes no className */}
        <ToggleGroupItem value="fr" className="p-9" style={{ color: "red" }}>
          French
        </ToggleGroupItem>
      </ToggleGroup>,
    );

    expect(screen.getByRole("group", { name: "Locales" })).not.toHaveClass("p-9");
    const item = screen.getByRole("button", { name: "French" });
    expect(item).not.toHaveClass("p-9");
    expect(item).not.toHaveAttribute("style");
  });

  it("ignores styling passed to the parts of an input group", () => {
    render(
      // @ts-expect-error className and style are not props
      <InputGroup data-testid="group" className="p-9" style={{ color: "red" }}>
        {/* @ts-expect-error className is not a prop */}
        <InputGroupAddon data-testid="addon" className="p-9">
          {/* @ts-expect-error className is not a prop */}
          <InputGroupText data-testid="text" className="p-9">
            https://
          </InputGroupText>
          {/* @ts-expect-error className is not a prop */}
          <InputGroupButton className="p-9">Copy</InputGroupButton>
        </InputGroupAddon>
      </InputGroup>,
    );
    for (const part of ["group", "addon", "text"]) {
      expect(screen.getByTestId(part)).not.toHaveClass("p-9");
    }
    expect(screen.getByTestId("group")).not.toHaveAttribute("style");
    expect(screen.getByRole("button", { name: "Copy" })).not.toHaveClass("p-9");
  });

  it("ignores styling passed to the parts of a tooltip", () => {
    render(
      <Tooltip defaultOpen>
        {/* @ts-expect-error className is not a prop */}
        <TooltipTrigger className="p-9">Sync</TooltipTrigger>
        {/* @ts-expect-error className and style are not props */}
        <TooltipContent className="p-9" style={{ color: "red" }}>
          Syncs source strings
        </TooltipContent>
      </Tooltip>,
    );
    expect(screen.getByRole("button", { name: "Sync" })).not.toHaveClass("p-9");
    const content = document.querySelector<HTMLElement>("[data-slot=tooltip-content]");
    expect(content).not.toHaveClass("p-9");
    expect(content?.style.color).toBe("");
  });

  it("ignores styling passed to a separator", () => {
    render(
      <>
        {/* @ts-expect-error className is not a prop */}
        <Separator data-testid="class" className="my-9" />
        {/* @ts-expect-error style is not a prop */}
        <Separator data-testid="style" style={{ color: "red" }} />
        {/* @ts-expect-error className is not a prop */}
        <ButtonGroupSeparator data-testid="group" className="my-9" />
        {/* @ts-expect-error className is not a prop */}
        <SidebarSeparator data-testid="sidebar" className="my-9" />
        {/* @ts-expect-error className is not a prop */}
        <ItemSeparator data-testid="item" className="my-9" />
      </>,
    );
    for (const part of ["class", "group", "sidebar", "item"]) {
      expect(screen.getByTestId(part)).not.toHaveClass("my-9");
    }
    expect(screen.getByTestId("style")).not.toHaveAttribute("style");
  });

  it("ignores styling passed to the parts of a view toolbar", () => {
    render(
      <IntlProvider locale="en">
        {/* @ts-expect-error -- className and style are not part of ViewToolbar's props. */}
        <ViewToolbar data-testid="bar" className="px-0" style={{ color: "red" }}>
          {/* @ts-expect-error -- className is not part of ViewToolbarControls' props. */}
          <ViewToolbarControls data-testid="controls" className="ms-auto">
            {/* @ts-expect-error -- className is not part of ViewToolbarIconButton's props. */}
            <ViewToolbarIconButton label="Select" className="size-20" />
          </ViewToolbarControls>
        </ViewToolbar>
        <ViewToolbarActiveFilters
          // @ts-expect-error -- className is not part of ViewToolbarActiveFilters' props.
          className="px-0"
          filters={[{ id: "locale", field: "locale", fieldLabel: "Language", valueLabel: "Thai" }]}
          onRemove={() => {}}
          onClearAll={() => {}}
        />
      </IntlProvider>,
    );

    expect(screen.getByTestId("bar")).toHaveClass("px-4");
    expect(screen.getByTestId("bar")).not.toHaveClass("px-0");
    expect(screen.getByTestId("bar")).not.toHaveAttribute("style");
    expect(screen.getByTestId("controls")).not.toHaveClass("ms-auto");
    expect(screen.getByRole("button", { name: "Select" })).not.toHaveClass("size-20");
    expect(document.querySelector("[data-slot=view-toolbar-active-filters]")).toHaveClass("px-4");
  });

  it("ignores styling passed to the parts of a collapsible", () => {
    render(
      // @ts-expect-error The collapsible takes no className.
      <Collapsible defaultOpen className="mt-9" data-testid="collapsible">
        {/* @ts-expect-error The trigger takes no className. */}
        <CollapsibleTrigger className="mt-9">Open</CollapsibleTrigger>
        {/* @ts-expect-error The content takes no className. */}
        <CollapsibleContent className="mt-9">Content</CollapsibleContent>
      </Collapsible>,
    );

    const collapsible = screen.getByTestId("collapsible");
    expect(collapsible).not.toHaveClass("mt-9");
    expect(collapsible.querySelector(".mt-9")).toBeNull();
    expect(screen.getByText("Content")).toBeInTheDocument();
  });

  it("ignores styling passed to the parts of a card", () => {
    render(
      // @ts-expect-error The card takes no className.
      <Card className="mt-9" data-testid="card">
        {/* @ts-expect-error The header takes no className. */}
        <CardHeader className="mt-9">
          {/* @ts-expect-error The title takes no className. */}
          <CardTitle className="mt-9">Title</CardTitle>
          {/* @ts-expect-error The description takes no style. */}
          <CardDescription style={{ color: "red" }}>Description</CardDescription>
          {/* @ts-expect-error The action takes no className. */}
          <CardAction className="mt-9">Action</CardAction>
        </CardHeader>
        {/* @ts-expect-error The content takes no className. */}
        <CardContent className="mt-9">Content</CardContent>
        {/* @ts-expect-error The footer takes no className. */}
        <CardFooter className="mt-9">Footer</CardFooter>
      </Card>,
    );

    const card = screen.getByTestId("card");
    expect(card).not.toHaveClass("mt-9");
    expect(card.querySelector(".mt-9")).toBeNull();
    expect(screen.getByText("Description")).not.toHaveAttribute("style");
  });

  it("ignores styling passed to the parts of an alert", () => {
    render(
      // @ts-expect-error The alert takes no className.
      <Alert announce="urgent" className="mt-9">
        {/* @ts-expect-error The title takes no className. */}
        <AlertTitle className="mt-9">Title</AlertTitle>
        {/* @ts-expect-error The description takes no style. */}
        <AlertDescription style={{ color: "red" }}>Description</AlertDescription>
        {/* @ts-expect-error The action takes no className. */}
        <AlertAction className="mt-9">Action</AlertAction>
      </Alert>,
    );

    const alert = screen.getByRole("alert");
    expect(alert).not.toHaveClass("mt-9");
    expect(alert.querySelector(".mt-9")).toBeNull();
    expect(screen.getByText("Description")).not.toHaveAttribute("style");
  });

  it("ignores styling passed to the parts of a popover", async () => {
    render(
      <Popover defaultOpen>
        {/* @ts-expect-error The trigger takes no className. */}
        <PopoverTrigger className="mt-9">Open</PopoverTrigger>
        {/* @ts-expect-error The content takes no className. */}
        <PopoverContent className="mt-9" data-testid="popover">
          {/* @ts-expect-error The header takes no style. */}
          <PopoverHeader style={{ color: "red" }} data-testid="popover-header">
            {/* @ts-expect-error The title takes no className. */}
            <PopoverTitle className="mt-9">Title</PopoverTitle>
            {/* @ts-expect-error The description takes no className. */}
            <PopoverDescription className="mt-9">Description</PopoverDescription>
          </PopoverHeader>
          {/* @ts-expect-error The close button takes no className. */}
          <PopoverClose className="mt-9">Close</PopoverClose>
        </PopoverContent>
      </Popover>,
    );

    const popover = await screen.findByTestId("popover");
    expect(popover).not.toHaveClass("mt-9");
    expect(popover.querySelector(".mt-9")).toBeNull();
    expect(screen.getByTestId("popover-header")).not.toHaveAttribute("style");
    expect(document.querySelector(".mt-9")).toBeNull();
  });

  it("ignores styling passed to the parts of tabs", () => {
    render(
      // @ts-expect-error Tabs take no className.
      <Tabs defaultValue="one" className="mt-9" data-testid="tabs">
        {/* @ts-expect-error The list takes no className. */}
        <TabsList className="mt-9">
          {/* @ts-expect-error A tab takes no className. */}
          <TabsTrigger value="one" className="mt-9">
            One
          </TabsTrigger>
        </TabsList>
        {/* @ts-expect-error A panel takes no style. */}
        <TabsContent value="one" className="mt-9" style={{ color: "red" }}>
          Panel
        </TabsContent>
      </Tabs>,
    );

    expect(screen.getByTestId("tabs")).not.toHaveClass("mt-9");
    expect(screen.getByRole("tablist")).not.toHaveClass("mt-9");
    expect(screen.getByRole("tab")).not.toHaveClass("mt-9");
    expect(screen.getByRole("tabpanel")).not.toHaveClass("mt-9");
    expect(screen.getByRole("tabpanel")).not.toHaveAttribute("style");
  });

  it("ignores styling passed to a textarea", () => {
    render(
      <>
        {/* @ts-expect-error The textarea takes no className. */}
        <Textarea aria-label="Class" className="min-h-9" />
        {/* @ts-expect-error The textarea takes no style. */}
        <Textarea aria-label="Style" style={{ color: "red" }} />
        {/* @ts-expect-error A grouped textarea takes no className. */}
        <InputGroupTextarea aria-label="Grouped" className="min-h-9" />
      </>,
    );

    expect(screen.getByRole("textbox", { name: "Class" })).not.toHaveClass("min-h-9");
    expect(screen.getByRole("textbox", { name: "Style" })).not.toHaveAttribute("style");
    expect(screen.getByRole("textbox", { name: "Grouped" })).not.toHaveClass("min-h-9");
  });

  it("ignores styling passed to an input", () => {
    render(
      <>
        {/* @ts-expect-error The input takes no className. */}
        <Input aria-label="Class" className="pe-9" />
        {/* @ts-expect-error The input takes no style. */}
        <Input aria-label="Style" style={{ color: "red" }} />
        {/* @ts-expect-error A grouped input takes no className. */}
        <InputGroupInput aria-label="Grouped" className="pe-9" />
      </>,
    );

    expect(screen.getByRole("textbox", { name: "Class" })).not.toHaveClass("pe-9");
    expect(screen.getByRole("textbox", { name: "Style" })).not.toHaveAttribute("style");
    expect(screen.getByRole("textbox", { name: "Grouped" })).not.toHaveClass("pe-9");
  });

  it("ignores styling passed to a checkbox", () => {
    render(
      <>
        {/* @ts-expect-error className is not a prop */}
        <Checkbox aria-label="Class" className="size-9" />
        {/* @ts-expect-error style is not a prop */}
        <Checkbox aria-label="Style" style={{ color: "red" }} />
      </>,
    );
    expect(screen.getByRole("checkbox", { name: "Class" })).not.toHaveClass("size-9");
    expect(screen.getByRole("checkbox", { name: "Style" }).style.color).toBe("");
  });

  it("ignores styling passed to the dropdown menu parts", () => {
    render(
      <DropdownMenu open>
        {/* @ts-expect-error className is not a prop */}
        <DropdownMenuTrigger data-testid="trigger" className="p-9">
          Open
        </DropdownMenuTrigger>
        {/* @ts-expect-error className is not a prop */}
        <DropdownMenuContent data-testid="content" className="max-w-none">
          {/* @ts-expect-error className is not a prop */}
          <DropdownMenuGroup data-testid="group" className="p-9">
            {/* @ts-expect-error className is not a prop */}
            <DropdownMenuLabel data-testid="label" className="p-9">
              Label
            </DropdownMenuLabel>
            {/* @ts-expect-error className is not a prop */}
            <DropdownMenuItem data-testid="item" className="p-9">
              Item
              {/* @ts-expect-error className is not a prop */}
              <DropdownMenuShortcut data-testid="shortcut" className="p-9">
                S
              </DropdownMenuShortcut>
              {/* @ts-expect-error className is not a prop */}
              <DropdownMenuHint data-testid="hint" className="p-9">
                Hint
              </DropdownMenuHint>
            </DropdownMenuItem>
          </DropdownMenuGroup>
          {/* @ts-expect-error className is not a prop */}
          <DropdownMenuSeparator data-testid="separator" className="p-9" />
          {/* @ts-expect-error className is not a prop */}
          <DropdownMenuPanel data-testid="panel" className="p-9" />
          {/* @ts-expect-error className is not a prop */}
          <DropdownMenuCheckboxItem data-testid="checkbox" className="p-9">
            Check
          </DropdownMenuCheckboxItem>
          {/* @ts-expect-error className is not a prop */}
          <DropdownMenuRadioGroup data-testid="radio-group" className="p-9">
            {/* @ts-expect-error className is not a prop */}
            <DropdownMenuRadioItem data-testid="radio" value="a" className="p-9">
              A
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSub open>
            {/* @ts-expect-error className is not a prop */}
            <DropdownMenuSubTrigger data-testid="sub-trigger" className="p-9">
              More
            </DropdownMenuSubTrigger>
            {/* @ts-expect-error className is not a prop */}
            <DropdownMenuSubContent data-testid="sub-content" className="max-w-none">
              Sub
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    for (const part of [
      "trigger",
      "group",
      "label",
      "item",
      "shortcut",
      "hint",
      "separator",
      "panel",
      "checkbox",
      "radio-group",
      "radio",
      "sub-trigger",
    ]) {
      expect(screen.getByTestId(part)).not.toHaveClass("p-9");
    }
    expect(screen.getByTestId("content")).not.toHaveClass("max-w-none");
    expect(screen.getByTestId("sub-content")).not.toHaveClass("max-w-none");
  });

  it("ignores styling passed to a right-click area", () => {
    render(
      <DropdownMenu>
        {/* @ts-expect-error className is not a prop */}
        <DropdownMenuContextTrigger data-testid="area" className="p-9">
          Row
        </DropdownMenuContextTrigger>
      </DropdownMenu>,
    );
    expect(screen.getByTestId("area")).not.toHaveClass("p-9");
  });

  it("ignores styling passed to a scroll area", () => {
    render(
      <>
        {/* @ts-expect-error className is not a prop */}
        <ScrollArea data-testid="class" className="p-9">
          {/* @ts-expect-error className is not a prop */}
          <ScrollBar data-testid="bar" keepMounted orientation="horizontal" className="p-9" />
        </ScrollArea>
        {/* @ts-expect-error style is not a prop */}
        <ScrollArea data-testid="style" style={{ color: "red" }} />
      </>,
    );
    expect(screen.getByTestId("class")).not.toHaveClass("p-9");
    expect(screen.queryByTestId("bar")?.className ?? "").not.toContain("p-9");
    expect(screen.getByTestId("style").style.color).toBe("");
  });

  it("ignores styling passed to the field parts", () => {
    render(
      <>
        {/* @ts-expect-error className is not a prop */}
        <FieldSet data-testid="set" className="p-9">
          {/* @ts-expect-error className is not a prop */}
          <FieldLegend data-testid="legend" className="p-9">
            Legend
          </FieldLegend>
          {/* @ts-expect-error className is not a prop */}
          <FieldGroup data-testid="group" className="p-9">
            {/* @ts-expect-error className is not a prop */}
            <Field data-testid="field" className="p-9">
              {/* @ts-expect-error className is not a prop */}
              <FieldContent data-testid="content" className="p-9">
                {/* @ts-expect-error className is not a prop */}
                <FieldLabel data-testid="label" className="p-9">
                  Label
                </FieldLabel>
                {/* @ts-expect-error className is not a prop */}
                <FieldTitle data-testid="title" className="p-9">
                  Title
                </FieldTitle>
                {/* @ts-expect-error className is not a prop */}
                <FieldDescription data-testid="description" className="p-9">
                  Help
                </FieldDescription>
                {/* @ts-expect-error className is not a prop */}
                <FieldError data-testid="error" className="p-9">
                  Wrong
                </FieldError>
              </FieldContent>
              <FieldControl
                // @ts-expect-error className is not a prop
                className="p-9"
                render={<button type="button" data-testid="control" />}
              />
            </Field>
            {/* @ts-expect-error className is not a prop */}
            <FieldSeparator data-testid="separator" className="p-9" />
          </FieldGroup>
        </FieldSet>
      </>,
    );
    for (const part of [
      "set",
      "legend",
      "group",
      "field",
      "content",
      "label",
      "title",
      "description",
      "error",
      "control",
      "separator",
    ]) {
      expect(screen.getByTestId(part)).not.toHaveClass("p-9");
    }
  });

  it("ignores styling passed to a label", () => {
    render(
      <>
        {/* @ts-expect-error className is not a prop */}
        <Label data-testid="class" className="p-9">
          Name
        </Label>
        {/* @ts-expect-error style is not a prop */}
        <Label data-testid="style" style={{ color: "red" }}>
          Name
        </Label>
      </>,
    );
    expect(screen.getByTestId("class")).not.toHaveClass("p-9");
    expect(screen.getByTestId("style")).not.toHaveAttribute("style");
  });

  it("ignores styling passed to select parts", () => {
    render(
      <Select defaultOpen defaultValue="fr">
        {/* @ts-expect-error className is not a prop */}
        <SelectTrigger data-testid="trigger" className="p-9">
          {/* @ts-expect-error className is not a prop */}
          <SelectValue data-testid="value" className="p-9" />
        </SelectTrigger>
        {/* @ts-expect-error className is not a prop */}
        <SelectContent data-testid="content" className="p-9">
          {/* @ts-expect-error className is not a prop */}
          <SelectGroup data-testid="group" className="p-9">
            {/* @ts-expect-error className is not a prop */}
            <SelectLabel data-testid="label" className="p-9">
              Languages
            </SelectLabel>
            {/* @ts-expect-error className is not a prop */}
            <SelectItem data-testid="item" value="fr" className="p-9">
              French
            </SelectItem>
          </SelectGroup>
          {/* @ts-expect-error className is not a prop */}
          <SelectSeparator data-testid="separator" className="p-9" />
          {/* @ts-expect-error className is not a prop */}
          <SelectDetail data-testid="detail" className="p-9">
            1
          </SelectDetail>
        </SelectContent>
      </Select>,
    );
    for (const part of [
      "trigger",
      "value",
      "content",
      "group",
      "label",
      "item",
      "separator",
      "detail",
    ]) {
      expect(screen.getByTestId(part)).not.toHaveClass("p-9");
    }
  });

  it("ignores styling passed to a spinner", () => {
    render(
      <IntlProvider locale="en" onError={() => undefined}>
        {/* @ts-expect-error className is not a prop */}
        <Spinner data-testid="class" className="size-9" />
        {/* @ts-expect-error style is not a prop */}
        <Spinner data-testid="style" style={{ color: "red" }} />
        <Spinner data-testid="small" size="xs" tone="subtle" />
      </IntlProvider>,
    );
    expect(screen.getByTestId("class")).toHaveClass("size-4");
    expect(screen.getByTestId("class")).not.toHaveClass("size-9");
    expect(screen.getByTestId("style").style.color).toBe("");
    expect(screen.getByTestId("small")).toHaveClass("size-3", "text-muted-foreground");
  });

  it("ignores styling passed to the dialog parts", () => {
    render(
      <Dialog open>
        {/* @ts-expect-error className is not a prop */}
        <DialogContent className="max-w-none" showCloseButton={false}>
          {/* @ts-expect-error className is not a prop */}
          <DialogHeader data-testid="header" className="p-9">
            {/* @ts-expect-error className is not a prop */}
            <DialogTitle className="text-9xl">Rename</DialogTitle>
            {/* @ts-expect-error className is not a prop */}
            <DialogDescription className="text-9xl">Pick a name.</DialogDescription>
          </DialogHeader>
          {/* @ts-expect-error className is not a prop */}
          <DialogFooter data-testid="footer" className="p-9" />
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByRole("dialog")).not.toHaveClass("max-w-none");
    expect(screen.getByTestId("header")).not.toHaveClass("p-9");
    expect(screen.getByText("Rename")).not.toHaveClass("text-9xl");
    expect(screen.getByText("Pick a name.")).not.toHaveClass("text-9xl");
    expect(screen.getByTestId("footer")).not.toHaveClass("p-9");
  });

  it("ignores styling passed to the alert dialog parts", () => {
    render(
      <AlertDialog open>
        {/* @ts-expect-error className is not a prop */}
        <AlertDialogContent className="max-w-none">
          {/* @ts-expect-error className is not a prop */}
          <AlertDialogTitle className="text-9xl">Delete?</AlertDialogTitle>
        </AlertDialogContent>
      </AlertDialog>,
    );
    expect(screen.getByRole("alertdialog")).not.toHaveClass("max-w-none");
    expect(screen.getByText("Delete?")).not.toHaveClass("text-9xl");
  });

  it("ignores styling passed to the triggers, but keeps their control's own", () => {
    render(
      <>
        <Dialog>
          {/* @ts-expect-error className is not a prop */}
          <DialogTrigger className="p-9" render={<button type="button" className="p-1" />}>
            Open
          </DialogTrigger>
        </Dialog>
        <AlertDialog>
          {/* @ts-expect-error className is not a prop */}
          <AlertDialogTrigger className="p-9">Delete</AlertDialogTrigger>
        </AlertDialog>
      </>,
    );
    expect(screen.getByText("Open")).toHaveClass("p-1");
    expect(screen.getByText("Open")).not.toHaveClass("p-9");
    expect(screen.getByText("Delete")).not.toHaveClass("p-9");
  });

  it("ignores styling passed to a dialog's close button", () => {
    render(
      <Dialog open>
        <DialogContent showCloseButton={false}>
          <DialogTitle>Rename</DialogTitle>
          {/* @ts-expect-error className is not a prop */}
          <DialogClose className="p-9">Done</DialogClose>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByText("Done")).not.toHaveClass("p-9");
  });

  it("ignores styling passed to the sheet parts", () => {
    render(
      <Sheet open>
        {/* @ts-expect-error className is not a prop */}
        <SheetContent className="max-w-none" showCloseButton={false}>
          {/* @ts-expect-error className is not a prop */}
          <SheetHeader data-testid="header" className="p-9">
            {/* @ts-expect-error className is not a prop */}
            <SheetTitle className="text-9xl">Activity</SheetTitle>
            {/* @ts-expect-error className is not a prop */}
            <SheetDescription className="text-9xl">What changed.</SheetDescription>
          </SheetHeader>
          {/* @ts-expect-error className is not a prop */}
          <SheetBody data-testid="body" className="p-9" />
          {/* @ts-expect-error className is not a prop */}
          <SheetFooter data-testid="footer" className="p-9">
            {/* @ts-expect-error className is not a prop */}
            <SheetClose className="p-9" render={<button type="button" className="p-1" />}>
              Done
            </SheetClose>
          </SheetFooter>
        </SheetContent>
      </Sheet>,
    );
    expect(screen.getByRole("dialog")).not.toHaveClass("max-w-none");
    expect(screen.getByTestId("header")).not.toHaveClass("p-9");
    expect(screen.getByText("Activity")).not.toHaveClass("text-9xl");
    expect(screen.getByText("What changed.")).not.toHaveClass("text-9xl");
    expect(screen.getByTestId("body")).not.toHaveClass("p-9");
    expect(screen.getByTestId("footer")).not.toHaveClass("p-9");
    expect(screen.getByText("Done")).toHaveClass("p-1");
    expect(screen.getByText("Done")).not.toHaveClass("p-9");
  });

  it("ignores styling passed to a sheet's trigger, but keeps its control's own", () => {
    render(
      <Sheet>
        {/* @ts-expect-error className is not a prop */}
        <SheetTrigger className="p-9" render={<button type="button" className="p-1" />}>
          Open
        </SheetTrigger>
      </Sheet>,
    );
    expect(screen.getByText("Open")).toHaveClass("p-1");
    expect(screen.getByText("Open")).not.toHaveClass("p-9");
  });
});

describe("Skeleton", () => {
  it("sizes from its props", () => {
    render(
      <Skeleton data-testid="line" width={64} maxWidth="1/2" aspectRatio="16/9" align="end" grow />,
    );
    const line = screen.getByTestId("line");
    expect(line).toHaveStyle({ maxWidth: "calc(100% * 1/2)", aspectRatio: "16/9" });
    expect(line).toHaveClass("ms-auto", "flex-1");
  });
});

describe("Dialog", () => {
  it("keeps hidden text available to screen readers", () => {
    render(
      <Dialog open>
        <DialogContent showCloseButton={false}>
          <DialogTitle visuallyHidden>Choose a model</DialogTitle>
          <DialogDescription visuallyHidden>Search by name.</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    expect(
      screen.getByRole("dialog", { name: "Choose a model", description: "Search by name." }),
    ).toBeInTheDocument();
  });

  it("does not name the dialog after its icon", () => {
    render(
      <Dialog open>
        <DialogContent showCloseButton={false}>
          <DialogTitle icon={<svg aria-hidden="true" />}>Import finished</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByRole("dialog", { name: "Import finished" })).toBeInTheDocument();
  });
});

describe("Sheet", () => {
  it("keeps hidden text available to screen readers", () => {
    render(
      <Sheet open>
        <SheetContent showCloseButton={false}>
          <SheetTitle visuallyHidden>Assistant</SheetTitle>
          <SheetDescription visuallyHidden>Ask for a change.</SheetDescription>
        </SheetContent>
      </Sheet>,
    );
    expect(
      screen.getByRole("dialog", { name: "Assistant", description: "Ask for a change." }),
    ).toBeInTheDocument();
  });

  it("uses its size only at the sides", () => {
    const { rerender } = render(
      <Sheet open>
        <SheetContent size="lg" showCloseButton={false} />
      </Sheet>,
    );
    expect(screen.getByRole("dialog")).toHaveClass("sm:max-w-lg");
    rerender(
      <Sheet key="bottom" side="bottom" open>
        <SheetContent size="lg" showCloseButton={false} />
      </Sheet>,
    );
    expect(screen.getByRole("dialog")).not.toHaveClass("sm:max-w-lg");
  });
});

describe("Avatar", () => {
  it("gives a person the same color at every size", () => {
    render(
      <>
        <Avatar size="xs">
          <AvatarFallback identity="user-linh">LT</AvatarFallback>
        </Avatar>
        <Avatar size="lg">
          <AvatarFallback identity="user-linh">Linh</AvatarFallback>
        </Avatar>
        <Avatar>
          <AvatarFallback>MC</AvatarFallback>
        </Avatar>
      </>,
    );
    expect(screen.getByText("LT").className).toBe(screen.getByText("Linh").className);
    expect(screen.getByText("LT")).not.toHaveClass("text-muted-foreground");
    expect(screen.getByText("MC")).toHaveClass("text-muted-foreground");
  });
});

describe("Button", () => {
  it("takes no className or style, in any part", () => {
    render(
      // @ts-expect-error -- a button takes no style
      <Button data-testid="button" style={{ color: "red" }}>
        Filter
        {/* @ts-expect-error -- a chevron takes no className */}
        <ButtonChevron className="p-9" />
        {/* @ts-expect-error -- a count takes no className */}
        <ButtonCount className="p-9">3</ButtonCount>
        {/* @ts-expect-error -- an indicator takes no className */}
        <ButtonIndicator className="p-9" />
      </Button>,
    );
    const button = screen.getByTestId("button");
    expect(button).not.toHaveAttribute("style");
    expect(button.innerHTML).not.toContain("p-9");
  });

  it("drops a className that reaches it inside spread props", () => {
    const spread = { className: "p-9" };
    render(<Button {...spread}>Save</Button>);
    expect(screen.getByRole("button")).not.toHaveClass("p-9");
  });
});
