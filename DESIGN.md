# Design rules

Rules for building and changing UI in Hyperlocalise. Each rule records why it exists and when it was decided.

## References

- **A product or picture given as a reference guides layout and behaviour, not every detail. Our own fields, components, colours, icons and unicorn stay. Mock-ups use labels, fields and actions that exist, and mark anything new as new.**
  Why: the app should still feel like ours, and a mock-up of things that exist can be built as drawn.
  <!-- 2026-12-23: "try to reflect and stay close to the design/feature we have", then about Linear "don't need to match 100%", approved with "write all" -->

- **A mock-up of a list has at least eight realistic rows, enough to scroll, with every kind of row in it. Never one or two samples.**
  Why: only a full list shows whether it is easy to scan.
  <!-- 2026-12-24: "can you have more items in the mock to reflect that", approved with "write all" -->

- **A mock-up of something people can change also shows it on hover, while editing and as read-only. Read the code first for which fields can be edited, and by whom.**
  Why: a picture at rest hides half of the design.
  <!-- 2026-12-24: "What about interactions and edit state?" and "Check the code to see what can be edited", approved with "write all" -->

- **Pictures in chat and pull requests show the default view, in the state most people see first, such as a string whose context has not been searched yet. For the content editor, the default is side by side with compact rows.**
  Why: people compare the picture with what they have open, and anything that is not the default is confusing.
  Example: the Vendor Queries In Key Details story in [`content-editor-workspace.stories.tsx`](apps/hyperlocalise-web/src/components/content-editor/workspace/content-editor-workspace.stories.tsx).
  <!-- 2026-12-24: "Very confusing to see something isn't default" and "Context ai isnt the thing most people will see at first", approved with "write all" -->

## Typography

- **A title and the text under it come as a pair. Pick one row of this table, and don't mix two.**

  | Title for                      | Title                   | Text with it          | Gap |
  | ------------------------------ | ----------------------- | --------------------- | --- |
  | A page                         | 24px semibold           | 14px grey             | 4px |
  | A section of a page            | 18px semibold           | 14px grey             | 4px |
  | A card, dialog or sheet        | 16px semibold           | 14px grey             | 4px |
  | A group in a section or form   | 14px semibold           | 14px grey             | 2px |
  | A row in a list or table       | 14px medium             | 12px grey             | 2px |
  | A group in a side panel        | 14px grey               | 14px dark values      | 8px |
  | A number on a card             | 30px semibold, tabular  | 12px medium label     | 8px |

  Why: people read the size of a title as its place on the page, so one size has to mean one thing everywhere.
  Example: [`PageHeader`](apps/hyperlocalise-web/src/components/ui/page-header.tsx) and [`Section`](apps/hyperlocalise-web/src/components/ui/section.tsx) set the pair for you, and [`composition.stories.tsx`](apps/hyperlocalise-web/src/components/ui/composition.stories.tsx) shows all seven.
  Lint: `hyperlocalise/require-title-role` keeps the marketing headings and hand-set sizes out of the app, and `hyperlocalise/title-pairs` checks the text and gap under a title.
  <!-- 2026-12-24: "missing the taste, and the composition rules to make great design system like typography pairings, spacing rules etc", approved with "Rules, Section and the fixes" -->

- **A page uses at most six text styles, counting each size and weight together.**
  Why: with more, nothing stands out. Colour and space can still tell two texts of one style apart.
  Check: `vp run test:stories` counts the styles on every whole page in Storybook, and checks that the page has one 24px `h1`. Pages that broke this before are listed in [`page-text-known-problems.json`](apps/hyperlocalise-web/.storybook/page-text-known-problems.json), and that list only gets shorter.
  <!-- 2026-12-24: same request as the type pairs -->

- **What a translator reads is dark. Grey is only for text that supports something dark beside it, and 11px only for badges and counts.**
  Whole sentences are 14px, also help under a field. So are translations, sources and messages about them. 12px is for labels, dates, counts and the second line of a row.
  Why: translators read the app all day, and grey small text costs them time on every string.
  Lint: `hyperlocalise/small-text` for 11px, and `hyperlocalise/no-faded-content` for text and controls made paler with opacity.
  <!-- 2026-12-24: same request as the type pairs, then "Matches and help text" for the 14px sentence -->

- **Keys and code are one size smaller than the text beside them.**
  Why: the code font looks larger than the text font at the same size.
  <!-- 2026-12-24: same request as the type pairs -->

- **Text in another language than the page says which: `lang={contentLang(locale)}` on every source and translation, and `lang=""` on text people wrote in any language, such as a name.**
  Why: the size, the line breaks and the voice of a screen reader all follow `lang`. Without it, a Thai translation on an English page is treated as English.
  Lint: `hyperlocalise/require-text-language` asks for `lang` wherever text has `dir="auto"`.
  Example: [`string-row.tsx`](apps/hyperlocalise-web/src/packages/content-editor/editing-side-by-side/string-row.tsx) and [`content-language.ts`](apps/hyperlocalise-web/src/lib/i18n/content-language.ts).
  <!-- 2026-12-25: "Text in every script" (HL-2442), approved from mock-ups with "Ok approve" -->

- **Scripts with tall or detailed letters, such as Thai, Arabic, Hindi, Chinese, Japanese and Korean, are one pixel larger in small text and in the content editor, with a higher line. Both sides of a row share that line height.**
  Why: at 12px and 13px their vowels, tones and strokes run together, and translators read them all day. Latin, Cyrillic and Greek letters don't need it, so their rows stay as short as they are.
  Check: `content-language.test.ts` keeps the list of languages the same in the code and in the styles.
  Example: [`content-editor-side-by-side-scripts.stories.tsx`](apps/hyperlocalise-web/src/components/content-editor/side-by-side/content-editor-side-by-side-scripts.stories.tsx).
  <!-- 2026-12-25: "Text in every script" (HL-2442), approved from mock-ups with "Ok approve" -->

- **Lines break the way the language does: Korean between words, Japanese between phrases. Never add a hyphen to a source or a translation.**
  Why: a translator can't tell a hyphen we added from one in the text.
  Lint: `hyperlocalise/no-break-all`, which also stops `break-all`. `wrap-anywhere` cuts only a word that doesn't fit on a line.
  <!-- 2026-12-25: "Text in every script" (HL-2442), approved from mock-ups with "Ok approve" -->

- **Text that is cut off is cut at its end, never above or below. Use `lineClamp={1}` or `truncate`, not `overflow-hidden` with a tight line.**
  Why: Vietnamese, Thai and Arabic carry meaning in marks above and below their letters. A mark that is cut makes another word.
  Not covered: a clamp of two or more lines still hides what is outside its lines, so give it the normal line height.
  Example: `CutOffKeepsMarks` in [`text.stories.tsx`](apps/hyperlocalise-web/src/components/ui/text.stories.tsx).
  <!-- 2026-12-25: "Text in every script" (HL-2442), approved from mock-ups with "Ok approve" -->

- **Capitals, letter spacing and slanted text are for scripts that have them. The styles switch spacing and slant off for the others.**
  Why: spacing pulls Arabic and Hindi letters apart, and a slanted Chinese or Thai letter is only a bent one.
  <!-- 2026-12-25: "Text in every script" (HL-2442), approved from mock-ups with "Ok approve" -->

## Spacing & layout

- **Space shows what belongs together. The space around a group is at least twice the space inside it.**

  | Between                                                                | Space    |
  | ---------------------------------------------------------------------- | -------- |
  | The lines of one thing, such as a title and its text                   | 2 to 4px |
  | The parts of one control or row, or a group's title and its content    | 8px      |
  | Items in dense lists and the content editor                            | 12px     |
  | Fields, a section's title and its content, and the edge of a small card | 16px     |
  | Groups in a card, panel or section, and the edge of a large card       | 24px     |
  | Sections of a page                                                     | 32px     |

  6, 10 and 20px are for the inside of design system components, not for features. The edge of a page can be wider than 32px.
  Why: when every gap is the same, people have to read the text to find where a group ends.
  Lint: `hyperlocalise/spacing-steps` for the steps, and `hyperlocalise/group-spacing` for the space around a group.
  Example: the Space By Relation story in [`composition.stories.tsx`](apps/hyperlocalise-web/src/components/ui/composition.stories.tsx).
  <!-- 2026-12-24: same request as the type pairs -->

- **Save space by tightening the inside of groups, never by shrinking text or hiding details.**
  Why: translators want as much as possible at a glance, and still have to read it.
  <!-- 2026-12-24: same request as the type pairs -->

- **Separate two things in one way: space first, then a line, then a box. Never put a card inside a card.**
  Why: each extra line or frame is one more thing to look past.
  Lint: `hyperlocalise/no-nested-cards`, for cards in the same file.
  <!-- 2026-12-24: same request as the type pairs -->

- **Everything in a column starts on one left edge. A button without a border lines up by its text, not by its hidden padding.**
  Why: a single edge lets the eye move straight down, and even a few pixels off look like a mistake.
  <!-- 2026-12-24: same request as the type pairs -->

- **In grid surfaces (Side by side, Grid + context, Review, All languages), an editor for a message with parts (plural forms, `select` cases) never replaces the row with stacked cards. It shows one line per part: the source part in the source cell and its field in the target cell, with each pair lined up. Stacked cards, with the source above each field, are only for the Edit string panel.**
  Why: translators compare the source and translation line by line in the grid. Stacked cards break that comparison and make the row much taller.
  Example: [`content-editor-plural-forms-condensed.tsx`](apps/hyperlocalise-web/src/packages/content-editor/translating-plurals/showing-forms/plural-forms-condensed.tsx) (grid) and [`content-editor-plural-forms-stacked.tsx`](apps/hyperlocalise-web/src/packages/content-editor/translating-plurals/showing-forms/plural-forms-stacked.tsx) (Edit string panel).
  <!-- 2026-12-19: "how about side-by-side condense?", then picked "Condensed + Stacked" over Ledger and Focus (HL-1374) -->

- **Two people on one string: nobody's work is replaced without them knowing.** Every save of a translation says what the person was shown: the version, the source text and, for identical strings, their texts. The server refuses it when one of these changed. A single note then floats under the row ([`conflict-notice.tsx`](apps/hyperlocalise-web/src/packages/content-editor/working-together/conflict-notice.tsx)), always built the same way: an icon and who did what, both texts with the changed words marked, and buttons that say whose text stays. Amber means nothing is lost yet, red means a save was refused. The person's own text stays in the field until they choose, and "Take theirs" can be undone. A closed row that waits for a choice says "Choose a text" or "Source changed". Lint: `hyperlocalise/save-states-its-base` and `hyperlocalise/translation-field-presence`.
- **In the content editor, white is what people write and grey is what they only read. The source, and the columns before it, are on grey (`bg-muted-opaque`), and the translation is on white. A locked translation stays on grey. The open string's source is on blue. The same goes for a source outside the rows, such as the one of a TM match, and for All languages and Edit string.**
  Why: both texts have the same font, size and color, so without a background they are hard to tell apart at a glance. Never make the source paler, smaller or thinner instead: translators read it all day.
  Example: [`target-surface.tsx`](apps/hyperlocalise-web/src/packages/content-editor/editing-side-by-side/target-surface.tsx) and [`tm-match-list.tsx`](apps/hyperlocalise-web/src/packages/content-editor/reusing-translations/tm-match-list.tsx).
  <!-- 2027-01-01: "translation and source has similar style, very hard to differentiate at glance", then chose "A. Source on grey" from three mock-ups -->

- **In Compact rows of the content editor, extra information never makes a row taller or moves other rows. It opens in the side panel or floats over the text. Only the source and the translation themselves, including plural forms, set the height of a row.**
  Why: people choose Compact to scan many strings, and one tall row breaks that.
  Check: the Compact Keeps Row Height story in [`content-editor-side-by-side.stories.tsx`](apps/hyperlocalise-web/src/components/content-editor/side-by-side/content-editor-side-by-side.stories.tsx), run by `vp run test:stories`. Add each new extra to it, or measure the row in a story of its own, as Compact Locked String there and CAT/Translation Changes do.
  <!-- 2026-12-24: "This feels like destroying the compact layout", about changes shown under the text (PR 4759), approved with "write all" -->

- **A scrolling area that centres its content keeps room for the scrollbar with `scrollbar-gutter-both`. Use `scrollbar-gutter-stable` when a sticky bar inside it has to reach the left edge.**
  Why: without it, the content jumps sideways when it grows long enough to scroll.
  Lint: `hyperlocalise/require-centered-scroll-gutter`, the same rule as in Iris.
  Example: [`content-editor-editor-panel.tsx`](apps/hyperlocalise-web/src/components/content-editor/editor/content-editor-editor-panel.tsx).

## Small screens

These rules are for phones, below 640px. Between 640 and 1024px only side panels change. Nothing changes on a computer.

- **On a phone a list becomes rows: the whole name first, on up to two lines, then the facts under it, then the person and the time at the end. Tables of numbers stay tables with every column. Their first column stays in place while the others slide.**
  Why: a name cut off after a few letters can't be told from the next one, and numbers only mean something beside each other.
  Lint: `hyperlocalise/table-phone-layout`. `stackBelow` is for lists, `stickyFirstColumn` for numbers.
  <!-- 2026-12-25: "Work on all, can we incorporate linter to make it faster to check", then "Build all five" (HL-2506) -->

- **The first row of a list shows in the top half of a phone. Figures sit in one strip, views slide sideways on one line, and the page's main button moves to a bar at the bottom.**
  Why: people open a list to see what is in it, not the controls above it.
  Use: `actions` of `PageHeader`, or `PageActions`. They hold buttons only. Search, filters and badges go in `controls`, which stay at the top.
  Check: `vp run test:phone`, for stories that name their first row with `parameters.phone.firstRow`.
  <!-- 2026-12-25: same request as the rule above -->

- **A detail page starts with its facts, all of them, under the title. Its main button stays in view at the bottom, and so does Approve in the content editor.**
  Why: a panel that is beside the text on a computer lands under everything on a phone, where nobody scrolls to.
  Use: `phoneLayout="pills"` on a `StatusPanel`, its groups or `StatusPanelProperties`. What people can change gets an outline, the rest a grey fill. `PageActions` holds the main button.
  Check: `vp run test:phone`, for buttons marked with `data-main-action`.
  <!-- 2026-12-25: same request as the rule above -->

- **A phone shows one thing at a time. A panel for a quick look slides up from the bottom. To write or work, it opens as a page of its own with a way back. A panel never lands under the list.**
  Why: when a panel opens below a long list, a tap on a row looks like it did nothing.
  Use: `SidePanel`. From 1024px up it is beside the page, below that it slides in from the side, and on a phone from the bottom.
  Lint: `hyperlocalise/no-hand-made-side-panel`.
  Example: [`qa-finding-panel.tsx`](apps/hyperlocalise-web/src/packages/qa/reviewing-findings/showing-findings/qa-finding-panel.tsx).
  <!-- 2026-12-25: same request as the rule above -->

- **Everything reacts to a finger in an area 44px high, also where less is drawn. Nothing shows only on hover, and nothing is wider than the screen.**
  Why: a finger covers about 44px and can't hover.
  Lint: `hyperlocalise/no-hover-only` and `hyperlocalise/no-wide-fixed-width`.
  Check: `vp run test:phone`. Buttons, checkboxes, tabs and menus from `components/ui` do this already. For a control of your own, add the `touch-area` class. Text fields and links inside text can be lower. Icon buttons beside each other are 44px high but keep about their own width, so that their areas don't overlap.
  <!-- 2026-12-25: same request as the rule above -->

## Surfaces

- **In `ViewToolbar` bars, built-in views rest borderless and take a Dew wash (`bg-primary-muted text-primary`) when active; user-saved views use bordered pills (`border-border bg-card`) with the icon and color people picked for them, or a Phosphor `duotone` bookmark; right-side utility controls rest `quiet` and promote to Dew `pill` (`data-active`) only when active; and popovers use Hyperlocalise's frosted glass surface (`rounded-2xl bg-popover/95 backdrop-blur-xl`).**
  Why: preserves Linear-like scannable density while keeping dense grids like the Content Editor visually calm and unmistakably Hyperlocalise (Dew accents, frosted `rounded-2xl` menus, Phosphor `duotone` active glyphs).
  Example: [`view-toolbar.tsx`](apps/hyperlocalise-web/src/components/ui/view-toolbar.tsx).
  <!-- 2026-12-19: "i prefer the linear crisp but it's too much alike Linear, any suggestions to make it with our flavor, what about our design system and icon", then "approve editorial quiet" -->

- **Every list or long text that scrolls inside a panel, menu, dialog or card uses `ScrollArea`, or `maxHeight` on `List`, in mock-ups and prototypes too. Never a height limit with `overflow-y-auto`, and never a gradient or `backdrop-blur` by hand.** Content blurs and fades at the bottom while there is more to read, and at the top once scrolled down. `DialogBody`, `SheetBody`, `scroll="content"` on a dialog or sheet, menus and pickers already do this.
  Why: scrollbars stay hidden until people scroll, so without the blur a cut-off list looks finished. One component keeps the effect cheap, right on every surface colour, and off for people who ask for less transparency or more contrast.
  Not for: the page itself, code and text fields (the cursor would sit in the blur), tables with a sticky header, or collapsed text with a "Show more" button.
  Lint: `hyperlocalise/no-hand-made-scroll-list`.
  Example: [`scroll-area.tsx`](apps/hyperlocalise-web/src/components/ui/scroll-area.tsx) and the Long Text story in [`scroll-area.stories.tsx`](apps/hyperlocalise-web/src/components/ui/scroll-area.stories.tsx).
  <!-- 2026-12-22: "we also want the design pattern for scrolling list with blur bottom (When there are things to scroll) and blur top when scrolled down. Very good for long text" (HL-1867), then 2026-12-24 about a prototype: "why we don't have blur with scroll", approved with "write all" -->

- **In a list that mixes kinds of updates, such as the Inbox or an activity feed, each kind has its own icon on a tinted circle. Never rows of plain text.**
  Why: people see what happened before they read it.
  Example: [`inbox-update-row.tsx`](apps/hyperlocalise-web/src/packages/inbox/following-updates/inbox-update-row.tsx).
  <!-- 2026-12-24: "The design has no icon nor color", approved with "write all" -->

- **Something that waits for an answer, such as a query, is a card with its status icon, its number and its status as a colored circle and a plain word ("Waiting for an answer", "Answered"). It never looks like a comment.**
  Why: a comment can be skipped, and a query can't.
  Example: [`content-editor-string-questions.tsx`](apps/hyperlocalise-web/src/packages/content-editor/describing-keys/string-questions.tsx).
  <!-- 2026-12-24: "The ui look good but a bit like comments, we need some visual clarity", approved with "write all" -->

- **Comments and replies look the same everywhere: no boxes, and a thin line that joins the pictures of one thread. Use [`Comment`](apps/hyperlocalise-web/src/components/ui/comment.tsx) and its parts, and write with [`CommentComposer`](apps/hyperlocalise-web/src/packages/documents/commenting/comment-composer.tsx).**
  Every comment of a thread starts at the same edge. Its first line has the name, how long ago it was, and at the end the actions: Resolve as a word on the first comment, the rest in a menu. A comment that mentions the reader has a pale blue ground. A resolved thread folds to one row that says who resolved it, but a thread that someone resolves stays open until they leave. ⌘ Enter or Ctrl Enter sends, and text that could not be sent stays in the box. Between comments, [`CommentEvent`](apps/hyperlocalise-web/src/components/ui/comment.tsx) says what else happened, such as a new status, in small text.
  A mention has a color by what it is: the reader is solid blue, other people pale blue, a team or everyone pale blue with an icon, the agent pink with the unicorn, and a query grey with its icon.
  Why: translators and reviewers read comments in narrow panels all day, where boxes in boxes leave little room for the text, and they first look for what is meant for them.
  Not for: a query itself, which is the card in the rule above, or a chat with the agent (`Message`).
  Example: the Threads story in [`comments-section.stories.tsx`](apps/hyperlocalise-web/src/packages/content-editor/commenting-on-strings/comments-section.stories.tsx).
  <!-- 2026-12-28: "Work on 2-5 separately", about one look for comments and mentions, then chose "A. One line" (HL-2632) -->

- **Anything people look for has a color cue in front of its text: an icon, a flag, an avatar or a status color, then the word. The text always stays, because color or a picture alone leaves people guessing.**
  Why: translators scan long lists all day. They find a color or a shape before they read, and the word confirms it.
  Not for: prose, form labels, and columns where every row would have the same icon.
  Example: [`Language`](apps/hyperlocalise-web/src/components/ui/language.tsx), [`PersonAvatar`](apps/hyperlocalise-web/src/components/ui/person-avatar.tsx) and [`app-icons`](apps/hyperlocalise-web/src/components/ui/app-icons.ts).
  <!-- 2026-12-24: "we almost always want to have color cue, icon/emoji with text to provide quick glance" -->

- **A language is its flag, its name and its code, in that order: "🇩🇪 German (Germany) de-DE". Use [`Language`](apps/hyperlocalise-web/src/components/ui/language.tsx), and `LanguageList` or `LanguageRoute` for several. A narrow column shows the flag and the code, with the name on hover. A language that belongs to no single country, such as Arabic, Catalan or Latin American Spanish, shows its letters on a colored tile instead of a flag, unless its code names the country.**
  Why: the flag is found first, the name is what people say, and the code tells `fr-FR` from `fr-CA`. A guessed flag, such as Egypt's for all Arabic, is wrong for most of its readers.
  Not for: text that has to be a string, such as an accessible name or a toast. Use `formatLocaleDisplayName` or `formatLocaleNameList` there, never the bare code.
  Lint: `hyperlocalise/require-language-cue`.
  Example: [`language.stories.tsx`](apps/hyperlocalise-web/src/components/ui/language.stories.tsx).
  <!-- 2026-12-24: "Language we want flag for color cue, add tickets for disabling flag due to cultural politics later" (HL-2383, HL-2382) -->

- **A feature or status has one icon, the same one everywhere. Take it from [`app-icons`](apps/hyperlocalise-web/src/components/ui/app-icons.ts): the left menu sets the icon of a feature. Lightning means automations and nothing else. An icon must not already mean something else to most people: a question mark means help, a seal means a verified account, and signal waves mean live.**
  Why: people learn an icon in the menu, then look for it on the page. A second icon for the same thing, or a second meaning for the same icon, sends them to the wrong place.
  Not for: icons people pick for themselves, such as project and column icons.
  Lint: `hyperlocalise/one-icon-per-meaning`. It also stops near twins, such as two gears or two padlocks, and says which one to use.
  Example: the Features and Statuses stories in [`app-icons.stories.tsx`](apps/hyperlocalise-web/src/components/ui/app-icons.stories.tsx).
  <!-- 2026-12-24: "some icons shouldn't be confusing like question mark for queries, usually it meant for help", then chose "One icon per meaning, everywhere" -->

- **An icon's size follows the text beside it. There are four sizes.**

  | Size | Class      | Where                                                                                  |
  | ---- | ---------- | -------------------------------------------------------------------------------------- |
  | 14px | `size-3.5` | Beside 12px text, and in buttons up to 24px high                                       |
  | 16px | `size-4`   | Beside 14px and 16px text, and in higher buttons, also when the button has only an icon |
  | 20px | `size-5`   | In the side rails, and beside a page title                                             |
  | 24px | `size-6`   | The picture on an empty screen or a large tile                                         |

  Buttons, menus, tabs, badges and fields size the icons in them, so an icon there has no size of its own. In a component that goes beside text of any size, `size-icon` picks 14px or 16px from the font size.
  Why: with sizes two pixels apart and no rule, neighbours never matched, and the smallest icons, such as QA problems, were the hardest to see.
  Not for: marks inside a circle, a checkbox or an avatar, brand logos and [`FileKindIcon`](apps/hyperlocalise-web/src/components/ui/file-kind-icon.tsx).
  Lint: `hyperlocalise/icon-size`.
  Example: the Sizes story in [`app-icons.stories.tsx`](apps/hyperlocalise-web/src/components/ui/app-icons.stories.tsx).
  <!-- 2026-12-28: chose "A. Follow the text" from three mock-ups (HL-2633) -->

- **A character limit says what is left: "8 left", amber near the limit, and red "2 over" once it is passed, with the count beside it. The letters after the limit are marked in the text. Use [`ContentEditorCharacterMeter`](apps/hyperlocalise-web/src/packages/strings/describing-strings/character-meter.tsx), and `overLimit` on `MessageText`.**
  Near is the last tenth of the limit, and at least the last two characters. Exactly at the limit still fits, so it is amber. Where there is no room, such as the end of a closed row, only "2 over" shows. Without a limit, only the count shows, in grey.
  Count with `stringLength`, never `.length`: an emoji is one character, and only the longest form of a plural counts. QA counts the same way in Go.
  Text in an image or a video has no limit that somebody set. It is amber, never red, and says "May not fit" when it is a guess and "Doesn't fit" when it is measured, with how much longer it is than the original.
  Why: a translator wants to know how much to cut and where. With "22 / 20 characters" they have to work that out.
  Not for: limits on what people type elsewhere, such as a project's name.
  Example: [`character-meter.stories.tsx`](apps/hyperlocalise-web/src/packages/strings/describing-strings/character-meter.stories.tsx).
  <!-- 2026-12-28: chose "A. What is left" from three mock-ups (HL-2651) -->

- **Old and new text is always [`ChangedText`](apps/hyperlocalise-web/src/components/ui/changed-text.tsx): removed words red and struck through, added words green and underlined, and the rest of the text plain. Texts with little or nothing in common show the old one, an arrow and the new one. Dates, numbers, statuses and lists are never marked word by word: set `whole`.**
  In a table with a column for each version, mark each side in its own column with `show`.
  Why: a reviewer looks for what changed, and should not have to compare two sentences or learn a second set of marks. The lines keep the marks clear without color.
  Not for: text that is crossed out because it no longer counts, such as a solved problem or a forbidden term, or a fuzzy TM match, which is another text and not an older version. Its differences are amber.
  Lint: `hyperlocalise/one-changed-text`.
  Example: [`changed-text.stories.tsx`](apps/hyperlocalise-web/src/components/ui/changed-text.stories.tsx).
  <!-- 2026-12-24: "Work on all 5 separately", about five patterns without one shared rule; this is the third -->

- **A placeholder or a tag inside a source text or a translation is always a [`MessageChip`](apps/hyperlocalise-web/src/components/ui/message-chip.tsx): a variable such as `{name}` is purple, a plural or select block pink, and a tag or hidden formatting teal. Use [`MessageText`](apps/hyperlocalise-web/src/packages/strings/showing-messages/message-text.tsx) for the whole text. A chip is red only when it is missing from the translation, or not in the source.**
  An opening and a closing tag are two chips, so the words between them stay readable. A source text doesn't turn red while someone types their first translation.
  Why: translators must keep these exactly as they are, so they should find them at a glance, and know them again in a TM match, a check or an old version. Red has to mean that something is wrong.
  Not for: blue, which marks glossary terms, or status colors. Tooltips show the text as it is saved.
  Lint: `hyperlocalise/message-text-chips`.
  Example: [`message-chip.stories.tsx`](apps/hyperlocalise-web/src/components/ui/message-chip.stories.tsx).
  <!-- 2026-12-24: "work on all 5", then "approve the look" about the mock-up of the chips and the scores -->

- **The words that a search found have a strong yellow marker: [`SearchMatch`](apps/hyperlocalise-web/src/components/ui/search-match.tsx), with a `SearchMatchProvider` around the list. When the words are in a text that the row doesn't show, the row says where: "In context", and the text around them.**
  Strings and translation memory match the words as they were typed (`phraseMatcher`). Names, such as projects and jobs, match every word in any order (`wordsMatcher`). Mark the same words that the search looked for. In a compact row the line about a hidden match takes the place of the file path, so the row keeps its height.
  Why: a result without a mark makes people read the whole row to see why it is there, and one with no visible match looks like a mistake.
  Not for: glossary terms, which are blue, or pale amber, which marks how a TM match differs. The marker wins where two of them meet.
  Lint: `hyperlocalise/one-search-mark`.
  Example: [`search-match.stories.tsx`](apps/hyperlocalise-web/src/components/ui/search-match.stories.tsx), and Search Matches in [`content-editor-side-by-side.stories.tsx`](apps/hyperlocalise-web/src/components/content-editor/side-by-side/content-editor-side-by-side.stories.tsx).
  <!-- 2026-12-28: chose "A. Marker" from three mock-ups (HL-2642) -->

- **When a search or filters leave a list empty, it always says so with [`NothingFound`](apps/hyperlocalise-web/src/components/ui/nothing-found.tsx): what was typed, where it looked, and Clear search and Clear filters, each on its own.**
  Clear search keeps the filters and Clear filters keeps the search, because one of them is often enough. Another way out, such as Search in comments, comes first. Show it only once the search has answered: until then the list keeps its loading state. A new kind of list adds its sentences to [`nothing-found.messages.ts`](apps/hyperlocalise-web/src/components/ui/nothing-found.messages.ts).
  Why: people need to know whether the thing isn't there or the search looked somewhere else, and typing everything again costs them time.
  Not for: a list that has nothing in it yet (`Empty`, with its first action), or menus and pickers, which say it in one line without buttons, because the search field is right above.
  Lint: `hyperlocalise/one-nothing-found`.
  Example: [`nothing-found.stories.tsx`](apps/hyperlocalise-web/src/components/ui/nothing-found.stories.tsx).
  The unicorn stands above it, beside an empty magnifying glass.
  <!-- 2026-12-28: same request as the marker (HL-2642), then "not found should have unicorn" -->

- **How close a TM match is, is always a [`MatchScore`](apps/hyperlocalise-web/src/components/ui/match-score.tsx): green for 100% and context matches, amber from 85%, grey below. Never red.**
  Why: the color says how much is left to change. A low match is a weak hint, not a mistake.
  Example: [`match-score.stories.tsx`](apps/hyperlocalise-web/src/components/ui/match-score.stories.tsx).
  <!-- 2026-12-24: same request -->

- **A status is a colored circle and a plain word, with no box around them: [`StatusBadge`](apps/hyperlocalise-web/src/components/ui/status-badge.tsx). Say what the status means, and the component picks the circle. The circle fills as work moves on.**

  | Kind      | Looks like                 | Means                                  | Such as                              |
  | --------- | -------------------------- | -------------------------------------- | ------------------------------------ |
  | `queued`  | Grey, dashed circle        | Not started                            | Queued, Draft, Untranslated          |
  | `running` | Blue, half full            | Moving by itself, or being worked on   | Running, Processing                  |
  | `waiting` | Amber, three quarters full | Waits for a person                     | Needs review, Not verified           |
  | `problem` | Amber, exclamation mark    | Went partly wrong                      | Partly imported, Out of date         |
  | `failed`  | Red, cross                 | Went wrong                             | Failed, Rejected                     |
  | `done`    | Green, check               | Went well, or is on                    | Done, Approved, Live, Connected      |
  | `stopped` | Grey, minus                | Over or off                            | Cancelled, Skipped, Revoked          |

  Where a row is too narrow for a word, such as the content editor's compact view, `StatusMark` shows the circle alone and the word on hover. Never a colored box or a colored word, and never colour alone.
  Why: "Succeeded" was blue on one page and green on another. One look lets people read a list by colour, and the circle says the same to people who can't tell the colours apart. The color stays in the circle, so a long list is calm and the names in it stand out.
  Not for: a kind of thing, a count or a priority (`Badge`), and rows in a [`StatusPanel`](#progress-and-waiting).
  Lint: `hyperlocalise/status-badge`, which also stops solid badges and status words in a `Badge`.
  Example: the Kinds story in [`status-badge.stories.tsx`](apps/hyperlocalise-web/src/components/ui/status-badge.stories.tsx).
  <!-- 2026-12-24: "we almost always want to have color cue, icon/emoji with text to provide quick glance", then chose "Filling badge" from four variants (HL-2384); 2026-12-25: "Let do the linear way, more subtle", which took the box away -->

- **A sync, or the account it runs with, always says how it is doing with [`SyncState`](apps/hyperlocalise-web/src/components/ui/sync-state.tsx): the status circle, a word, and a quiet second line that says when content last came in. When it stops working, the word names the cause ("Sign-in expired", "Key refused") and the button beside it fixes it ("Reconnect").**

  The words are Not synced yet, Syncing, Synced, Couldn't sync and Paused, and for accounts Connected and Checking. "Synced" and not "Up to date", because a sync that people start by hand can't know that nothing changed since.
  Why: an expired sign-in once looked like a service that nobody had connected. People need to see what stopped, and how old the content is that they work on.
  Never: the time of a failed try, because it reads as fresh content. Leave the second line out when the time or the count isn't known. No status on a service that nobody connected, because its Connect button says that.
  Example: [`sync-state.stories.tsx`](apps/hyperlocalise-web/src/components/ui/sync-state.stories.tsx), and [`integration-row.tsx`](apps/hyperlocalise-web/src/packages/integrations/browsing-integrations/integration-row.tsx).
  <!-- 2026-12-25: chose "Build all of it" from mock-ups of one look for sync state -->

- **Every settings page looks the same, for a workspace and for a project. A menu with an icon for each page, the page's title, then sections of rows: the setting's name and one line about it at the start, its control at the end, and a line between rows. The parts are [`SettingsMenu`](apps/hyperlocalise-web/src/components/settings/settings-menu.tsx), [`SettingsSection`](apps/hyperlocalise-web/src/components/settings/settings-section.tsx) and [`SettingsItem`](apps/hyperlocalise-web/src/components/settings/settings-item.tsx).**
  The line under a name is one short sentence, and it is left out when the name says enough. Why a control can't be used is said only while it can't.
  No grey cards around sections, and no colored icon beside a section's title. A long text gets its own line under the name (`control="below"`). Each setting is saved by itself, as the rule about saving in Interaction says.
  Why: people go from one settings page to the other, and a second look makes them search for the same kind of control again.
  Example: the General story in [`project-settings-page-content.stories.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-settings-page-content.stories.tsx).
  <!-- 2026-12-25: "The settings page is great but it doesn't have the same design language, project settings is different" -->
  <!-- 2026-12-25: "the project setting showing too much text" -->

- **Something people can't change has one icon, a filled padlock, and says why. "Locked" is amber: work on a string stopped, and a person can open it again. "View only" is dark: the person's role, or a connected TMS, doesn't let them change it. On a page or in a settings section the reason is one visible line under the title ([`LockedNote`](apps/hyperlocalise-web/src/components/ui/locked.tsx)), and it says who to ask or where to change it: "View only. Ask an admin or localization manager to change these settings."**
  Values people can't change are dark plain text, and a switch becomes On or Off ([`SwitchValue`](apps/hyperlocalise-web/src/components/ui/switch.tsx)). Never a faded control. Wrap the form in [`ViewOnlyFields`](apps/hyperlocalise-web/src/components/ui/view-only-fields.tsx), which does this for every field, and put the buttons people can't use in `EditOnly`, which leaves them out. Where there is no room for the line, as in a table cell or a row in the content editor, `LockedMark` is the padlock alone, with the reason on hover. Opening a locked string in the Compact view says who locked it, in a note that floats, so the row keeps its height. An empty string that can't be edited never says "Click to translate".
  Why: a faded control doesn't say if it is broken, still loading or not allowed, and grey text is hard to read for people who only came to read it. A reason with a name tells them what to do next.
  Not for: a button that can't be used yet because a field is empty or something is running (`disabled`, `pending`), and a locked branch or a private item, which say so in their own words.
  Lint: `hyperlocalise/view-only-fields` stops fields that are off because of a person's role, `hyperlocalise/one-icon-per-meaning` stops other padlocks, and `hyperlocalise/no-faded-content` stops content that is faded by hand.
  Example: [`locked.stories.tsx`](apps/hyperlocalise-web/src/components/ui/locked.stories.tsx).
  <!-- 2026-12-25: chose "Build it, amber padlock on strings" from mock-ups for "Locked and read-only: one icon and a short reason why you can't edit" -->

- **When two texts on a page have different readers, they stand one under the other, and each says at the end of its title row who reads it: the users icon and a short line, such as "Only managers see this" and "Everyone on this job sees this". People who can't read the private text see neither it nor the labels.**
  This goes for every text with fewer readers than the one beside it, such as an internal comment, not only for notes on jobs.
  Why: people look for the reader where they write, and a private note is easy to type into the wrong box.
  Example: [`job-readers-label.tsx`](apps/hyperlocalise-web/src/packages/jobs/editing-jobs/job-readers-label.tsx), beside a job's description and its note for managers ([`job-manager-note.tsx`](apps/hyperlocalise-web/src/packages/jobs/editing-jobs/job-manager-note.tsx)).
  <!-- 2026-12-26: "approve Paired", over a tab of dated notes and a line under the title; the reason and the reach were proposed, then approved with "Write all" -->

- **A file is a colored tile for its kind, its name, where it is, and what is left to do. The tile is [`FileKindIcon`](apps/hyperlocalise-web/src/components/ui/file-kind-icon.tsx): app text, document, PDF, slides, spreadsheet, web page, subtitles, image or video. Lists of a project's files are [`ProjectFilesTree`](apps/hyperlocalise-web/src/packages/files/browsing-files/project-files-tree.tsx), with two lines for each file. Where there is room, [`ProjectFilesTable`](apps/hyperlocalise-web/src/packages/files/browsing-files/project-files-table.tsx) gives each file one line with columns. One file on its own, or a short list next to other facts, is [`FileLabel`](apps/hyperlocalise-web/src/components/ui/file-label.tsx), and a file people just chose is `FileRow`.**
  The second line is a status circle with a count of strings ("84 left", "3 to review"), or "Approved". Never a percentage alone: 0% is the same for one string and for nine thousand. A folder that holds a single file gets no row, and the file's row names the folder. A name that doesn't fit is cut in the middle.
  In the table, each file and folder also has a bar: approved, then to review, then left, with the count beside it. Above the table, one large bar adds up all files. One click opens a file, and Cmd, Ctrl or the middle button opens it in a new tab.
  Beside other facts, such as under a language on the project overview, [`FilesToFinish`](apps/hyperlocalise-web/src/packages/files/browsing-files/files-to-finish.tsx) lists the files with work left, most work first. A click opens the editor on the strings that need it.
  In every bar that shows how far translations are, green is approved and amber is translated and waiting for review.
  Why: translators ask what a file is and how much of it is left. Icons for file formats, code folders and version control states answer a developer's questions.
  Not for: the file's format when it matters by itself, such as in download options. Write its name there.
  Lint: `hyperlocalise/file-kind-icon`, which stops a plain file icon beside a file's name.
  Example: the Worst Case story in [`content-editor-files-sidebar.stories.tsx`](apps/hyperlocalise-web/src/packages/content-editor/opening-files/files-sidebar.stories.tsx).
  <!-- 2026-12-24: "need a design language for it that's flexible and suitable for localisation work", "right now it's too developer vibe", then chose "Build as proposed" (HL-2430); 2026-12-28: "better nicer UI with better color", for the bars and the click -->

- **A due date is a calendar and a date: [`DueDate`](apps/hyperlocalise-web/src/components/ui/due-date.tsx). The calendar is grey, amber within 24 hours, and red with the word "Overdue" once the date has passed. Finished and cancelled work shows its date in grey, because it can no longer be late.**

  | When                | Looks like                                     |
  | ------------------- | ---------------------------------------------- |
  | More than a day off | Grey calendar, `Jun 18`                        |
  | Within 24 hours     | Amber calendar, `Today, 5:00 PM` or `Tomorrow` |
  | Past                | Red calendar, `Overdue, Jun 7`                 |

  The time shows only today, and not for work due by the end of the day. The full date, time and distance show on hover. Never a colored box or a colored word around it.
  Why: the board, My Jobs, the job page and Overview each warned in their own way, and the job page not at all. One look lets a translator find what is late in any list.
  Not for: a sentence about a deadline, such as an update in the Inbox, and forms where people pick a date.
  Example: the Urgency story in [`due-date.stories.tsx`](apps/hyperlocalise-web/src/components/ui/due-date.stories.tsx).
  <!-- 2026-12-24: "work on all 5", about five suggested patterns; this is the third -->

- **When something happened is how long ago it was today, and its day after that: [`RelativeTime`](apps/hyperlocalise-web/src/components/ui/relative-time.tsx). A record that people look up later, such as a release, an import, an invoice or a run, always has its full date and time: `ExactTime`.**

  | When              | Lists and cards        | Narrow rows and comments (`format="compact"`) |
  | ----------------- | ---------------------- | -------------------------------- |
  | Under a minute    | `Now`                  | `now`                            |
  | Today             | `12 minutes ago`       | `12m`, `3h`                      |
  | Yesterday         | `Yesterday, 9:20 AM`   | `23h`, `1d`                      |
  | Earlier           | `Dec 12`               | `2d`, and `Dec 12` after a week  |
  | In another year   | `Nov 4, 2025`          | `Nov 4, 2025`                    |

  Days are calendar days in the time zone from the person's Preferences. The weekday, full date, time and time zone show on hover. Text that isn't JSX uses the functions in [`format-timestamp.ts`](apps/hyperlocalise-web/src/lib/time-zone/format-timestamp.ts). After other words the first letter stays small, with `inSentence`: "Synced yesterday, 9:20 AM". Name a time zone in the text only when the time isn't in the person's own, as for a Hyperlab experiment. Reports count in UTC days. The month is always a word, because 6/7 is June in one country and July in another.
  Why: the same moment read "yesterday", "1d", "2 days ago" or "6/7/2026" on different screens, and run steps were in UTC. A translator needs "how fresh is this?" for today and a day to point to for the rest.
  Not for: a due date, which is a `DueDate`, and a chart's axis.
  Lint: `hyperlocalise/one-date-look`.
  Example: the stories in [`relative-time.stories.tsx`](apps/hyperlocalise-web/src/components/ui/relative-time.stories.tsx).
  <!-- 2026-12-28: chose "A. How long ago, then the day" out of three mock-ups (HL-2631) -->

- **Percent done is a whole number, rounded down: 99.6% reads as 99%, and 100% means nothing is left. Work that has started reads as "<1%", never 0%. Use `percentDone` in a message with a percent sign and `formatPercentDone` elsewhere, both from [`percent-done.ts`](apps/hyperlocalise-web/src/lib/primitives/percent-done.ts).**
  [`Meter`](apps/hyperlocalise-web/src/components/ui/meter.tsx) keeps a gap at its end until everything is done. When the parts of one whole stand side by side, what is left gets the rest, so that they add up to 100%.
  Why: French with 10 of 2,500 words left read 99%, 99.6% or 100%, depending on the screen. A translator who sees 100% stops looking for the last strings.
  Not for: shares that are not progress, such as matches in a report.
  Example: the Almost Done And Just Started story in [`meter.stories.tsx`](apps/hyperlocalise-web/src/components/ui/meter.stories.tsx).
  <!-- 2026-12-25: "4 and 5 too" about five suggested patterns, then "Ok approve" about the mock-ups (HL-2443) -->

- **Where there is no value, show [`NoValue`](apps/hyperlocalise-web/src/components/ui/no-value.tsx): a grey "—" that screen readers call "No value", or by what is missing, such as "No due date". Zero is a value and stays 0.**
  While a value loads, show a `Skeleton`. When it did not load, show `ValueLoadError`: an amber warning, "Couldn't load" and a button to try again.
  Why: a dash for "none", "still loading" and "failed" alike hides the failure, and a dash with no name is silent in a screen reader.
  Not for: a place where a word says why there is nothing, such as "Not scanned" or "Not priced", or a field people can fill, which says what to do, such as "Set due date".
  Lint: `hyperlocalise/no-hand-typed-dash`.
  Example: the In A Table story in [`no-value.stories.tsx`](apps/hyperlocalise-web/src/components/ui/no-value.stories.tsx).
  <!-- 2026-12-25: "4 and 5 too", about one way to show numbers, then "Ok approve" about the mock-ups of percent done and no value -->

- **An estimated number carries a purple sign: [`Estimate`](apps/hyperlocalise-web/src/components/ui/estimate.tsx) shows "~790", with the sign that the reader's language uses. A number without the sign was measured. Say once per group where the numbers come from, with `NumberSource`: "Estimated by DataForSEO".**
  A total that includes an estimate is an estimate too. Keep two digits that count, so 787 reads as ~790. Keep every digit of money, which has to match a quote, and of numbers that arrive already rounded, such as search volume.
  Why: 787 visits that a model worked out looked as exact as a position that was looked up on Google, and people make decisions about markets and budgets with both.
  Not for: made-up numbers on a preview screen, which say "Sample data", or a match score, which is worked out from the text itself.
  Example: the In A Table story in [`estimate.stories.tsx`](apps/hyperlocalise-web/src/components/ui/estimate.stories.tsx).
  <!-- 2026-12-25: "Work on measured or estimated design language", then chose "A. Sign on the number" from three mock-ups (HL-2482) -->

- **Every list on a page is the same table. A row is one line of 36px, with the second line beside the name, so people see more at once. Each person can switch every list to two lines of 56px.** Columns and row size are kept with the person's account, so they are the same on another computer. A saved view keeps its own columns, and opening it never changes the usual ones. Use [`GroupedTable`](apps/hyperlocalise-web/src/components/ui/grouped-table.tsx) with `useTableLayout` and a [`TableColumnsMenu`](apps/hyperlocalise-web/src/components/ui/table-columns-menu.tsx), and [`RowName`](apps/hyperlocalise-web/src/components/ui/row-name.tsx) for the first column.
  - **Order:** checkbox, name, status, where it belongs (source, project, languages), people, numbers, dates, then the row's buttons. People can move every column but the name.
  - **Sort:** press a heading to sort, again to turn it around, and once more for the list's own order. Words start with A, numbers with the largest, dates with the newest, statuses with what needs work. Rows without a value come last both ways. A list that loads in parts sorts on the server, or its headings don't sort.
  - **Width:** drag the edge of a heading, double-click it to fit, or press Alt with an arrow key. The other columns keep their width, and the name stays in place when the list slides sideways.
  - **Align:** numbers to the end, everything else to the start, dates too.
  - **What is wrong with a row** is its second line, with `RowProblem`. It takes the place of the usual second line.

  Why: rows were between 46 and 89px high, only one list sorted by its headings, and the same column sat in a different place in each list.
  Not for: things made from one another, which are a tree (below), or a small table in a dialog or on a settings page. A small table has the same look, without `table`, so no menus on its headings. On phones rows stack, as [Small screens](#small-screens) says.
  Lint: `hyperlocalise/no-hand-made-list-table`. The small tables it leaves alone are listed in `vite.config.ts`.
  Example: the People Set It Up story in [`grouped-table.stories.tsx`](apps/hyperlocalise-web/src/components/ui/grouped-table.stories.tsx).
  <!-- 2026-12-27: "Do all 4 separately" about four suggested design languages, then chose "A. One line" from a working mock-up (HL-2625) -->
- **When a list gets narrower, its columns give way before anything slides out of sight. Chips slide under each other, then become a count such as "+4". The name gives way last.** Give a column that can shrink a `minRem`, and the languages `LANGUAGES_COLUMN_SIZE` with `<LanguageList collapses>`. Other chips use [`ChipStack`](apps/hyperlocalise-web/src/components/ui/chip-stack.tsx). The list slides sideways only once every column is at its narrowest. A column that somebody resized keeps its width.
  Why: translators see every column at a glance, whatever is open beside the list.
  Example: the Worst Case story in [`job-list.stories.tsx`](apps/hyperlocalise-web/src/packages/jobs/tracking-jobs/job-list.stories.tsx).
  <!-- 2026-12-28: "learn from Linear with its animation to collapse and show more info in a responsive way", then "write all" -->
- **Things made from one another, such as branches, show as a tree, each under the one it came from. Use [`TreeList`](apps/hyperlocalise-web/src/components/ui/tree-list.tsx).** A search keeps the ones above a match in grey (`faint`), so people see where it belongs. Finished ones come last.
  Why: the lines show at once what merges into what. In a table, a "Copied from" column has to be read row by row.
  Not for: folders that open and close, which are a file tree.
  Example: the Tree story in [`branches-page.stories.tsx`](apps/hyperlocalise-web/src/packages/projects/managing-branches/branches-page.stories.tsx).
  <!-- 2026-12-28: "table looks hard to see than tree" about the Branches page, then "write all" -->
- **A page that manages any other kind of thing uses the shared table above. On both, the page's one main button opens a `FormDialog` to make a new one. Never a form that is always open, and never a card for each item.**
  Why: people already know how the other lists work.
  Example: [`branch-list.tsx`](apps/hyperlocalise-web/src/packages/projects/managing-branches/branch-list.tsx) and [`new-branch-dialog.tsx`](apps/hyperlocalise-web/src/packages/projects/managing-branches/new-branch-dialog.tsx).
  <!-- 2026-12-28: "branch page is very out of place compared to other screens", then "write all" -->

- **AI work says what it costs beside the button that starts it, with what is left: "~$1.86 · $14.30 AI credit left" and a bar. Give a `FormDialog` the `aiCost`, or put an [`AiCostLine`](apps/hyperlocalise-web/src/components/ui/ai-cost.tsx) beside another button.**

  | Before it runs                         | The line says                        | The button                                                       |
  | -------------------------------------- | ------------------------------------ | ---------------------------------------------------------------- |
  | There is enough credit                 | The cost and what is left            | Starts the work                                                  |
  | It may cost more than what is left     | The same in amber, and a warning     | "Start anyway"                                                   |
  | No credit is left                      | "No AI credit left" and when it renews | "Change plan", or "Ask an admin" for people who can't change it |
  | It runs on the workspace's own key     | "Billed to your OpenAI key"          | Starts the work                                                  |
  | The cost is not known                  | "Cost isn't known yet"               | Starts the work                                                  |
  | The person can't see billing           | "Enough AI credit left", no amounts  | Starts the work                                                  |

  A small action, such as one suggestion or a lookup, would drown in prices: its cost goes in the tooltip, or under its name in a menu ([`aiCostHint`](apps/hyperlocalise-web/src/components/ui/ai-cost.tsx)). Once no credit is left the button is off, and [`NoAiCredit`](apps/hyperlocalise-web/src/components/ui/ai-cost.tsx) stands beside it: "No AI credit left until Jan 1."
  An automation runs without anyone pressing a button, so its line also says what a month costs ([`AutomationCost`](apps/hyperlocalise-web/src/packages/automations/estimating-costs/automation-cost.tsx)): "~$0.38 a run, ~$8.36 a month."
  Once the work has run, say what it used beside the estimate ([`JobAiCredit`](apps/hyperlocalise-web/src/packages/jobs/viewing-jobs/job-ai-credit.tsx)): "$1.79 used, estimated ~$1.86."
  Lint: `hyperlocalise/ai-button-cost`, which stops buttons, menu items and dialogs with the unicorn that show no cost. Where a button only opens something, or uses no AI credit, turn it off on that line and say why.

  The cost opens to its languages or items, and to where the estimate comes from. It never keeps the button from working while it loads or when it fails.
  Why: people started work without knowing that it would use up the credit of the whole workspace, and found out when the next job was refused.
  Not for: a cost of $0.00 when it is only unknown, or a dialog of its own that says that the credit ran out.
  Example: the AI Work stories in [`form-dialog.stories.tsx`](apps/hyperlocalise-web/src/components/ui/form-dialog.stories.tsx), and every case in [`ai-cost.stories.tsx`](apps/hyperlocalise-web/src/components/ui/ai-cost.stories.tsx).
  <!-- 2026-12-25: "Work on all" about showing AI cost before it runs, then chose "B. Beside the button" from three mock-ups (HL-2507) -->

- **A button that uses one of what the plan counts says how many are left, and once none is, the way out takes its place. Give a `FormDialog` the `planLimit`, or put [`PlanLimitedAction`](apps/hyperlocalise-web/src/components/ui/plan-limit.tsx) around another button. `usePlanLimit` gives you the props.**

  | The plan                          | The line says                                                          | The button                                        |
  | --------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------- |
  | Has some left                     | "3 of 5 seats left" and a blue bar                                     | Does its work                                     |
  | Is 80% used                       | The same in amber                                                      | Does its work                                     |
  | Has none left                     | "No seats left on Starter" in red, and what the next plan has          | "Change plan", or "Ask an admin"                  |
  | Has less than is used             | "7 seats used, Starter has 5", and that nothing is taken away          | "Change plan", or "Ask an admin"                  |
  | Doesn't have it                   | "Integrations come with Starter", not in red, because nothing is wrong | "Change plan", or "Ask an admin"                  |
  | Has no limit, or isn't known      | Nothing                                                                | Does its work                                     |

  Only admins can change the plan. Everyone else asks one, which sends an Inbox message, and then reads who was asked instead of the button. [`usePlanWayOut`](apps/hyperlocalise-web/src/components/billing/use-plan-limits.ts) knows which of the two a person gets, so never link to Billing by hand.
  A page of a feature that isn't in the plan is a [`PlanFeaturePage`](apps/hyperlocalise-web/src/components/plan-feature-page/plan-feature-page.tsx), and a box or card is a [`MissingPlanFeature`](apps/hyperlocalise-web/src/components/billing/plan-button.tsx). Both name the plan that has it.
  Lint: `hyperlocalise/one-name`, which stops "Upgrade plan".

  Why: people filled in a form and were refused only when they sent it, and translators got a button to a page they can't open.
  Not for: a limit that isn't about the plan, such as the size of a file.
  Example: every case in [`plan-limit.stories.tsx`](apps/hyperlocalise-web/src/components/ui/plan-limit.stories.tsx).
  <!-- 2026-12-28: chose "A, with Ask an admin" from three mock-ups (HL-2638) -->

- **Every chart can be read without pointing at it: a scale from 0, a legend with each part's total and share, and the last date always named. Use the charts in `components/ui`: [`BarChart`](apps/hyperlocalise-web/src/components/ui/bar-chart.tsx), [`LineChart`](apps/hyperlocalise-web/src/components/ui/line-chart.tsx), [`RankedBars`](apps/hyperlocalise-web/src/components/ui/ranked-bars.tsx), [`SplitBar`](apps/hyperlocalise-web/src/components/ui/split-bar.tsx) and [`Sparkline`](apps/hyperlocalise-web/src/components/ui/sparkline.tsx).**
  - Colors: blue, teal, purple, pink and brown, in that order, and grey for "Other". Every pair is easy to tell apart, also with color blindness, so a series keeps its color when others are left out. Red, amber and green mean a status, such as open errors, and never a series.
  - 0 has no bar. A bar that isn't complete is striped, and its details say why: "So far" or "Only Nov 27 – 29".
  - A small chart has no scale, so it names its first and last date. Its line is always blue: the change beside it says whether that is good news.
  - While it loads, when it is empty and when it failed, its place is as high as the chart: `ChartSkeleton`, `ChartEmpty` and `ChartLoadError`. An empty chart says "in these dates" when other dates may have something, and offers them.

  Why: Reports' charts had no scale, so people had to point at each bar to learn its size, and two of their colors looked the same to many people.
  Not for: one number (`Stat`), or how much is done (`Meter`).
  Lint: `hyperlocalise/one-chart-look`, which stops chart libraries, hand-picked chart colors and hand-drawn bars.
  Example: the Default story in [`bar-chart.stories.tsx`](apps/hyperlocalise-web/src/components/ui/bar-chart.stories.tsx).
  <!-- 2026-12-25: "Work on all, can we incorporate linter to make it faster to check", then chose "A. Clear" from three mock-ups (HL-2503) -->

- **Who wrote a translation is an icon and a word: [`WrittenBy`](apps/hyperlocalise-web/src/components/ui/written-by.tsx). There are four writers, with the same icon, color and word on every screen.**

  | Writer             | Looks like           | Means                                                       |
  | ------------------ | -------------------- | ----------------------------------------------------------- |
  | AI                 | The unicorn          | An AI model wrote it, whether a job or the agent ran it     |
  | Translation memory | Teal, the menu icon  | It was filled in from the translation memory                |
  | Person             | Blue, a person       | A person wrote it                                           |
  | Import             | Pink, an upload      | It came with a file that doesn't say who wrote it           |

  AI text that a person then changed is "AI, edited". Never "Machine", "Human", "Manual" or "Unknown". In a chart, each writer keeps its color.
  Who saved or approved a translation is another question. Show that person's avatar and name beside it, or `AgentAvatar` for the agent.
  Why: a reviewer reads AI text differently from a colleague's, and has to see which one it is without learning a new word on each screen.
  Example: the Versions story in [`content-editor-segment-revisions.stories.tsx`](apps/hyperlocalise-web/src/components/content-editor/activity-log/content-editor-segment-revisions.stories.tsx).
  <!-- 2026-12-24: "work on all 5", about five suggested rules; this is the fourth (HL-2404) -->

- **Why AI wrote a translation is one click from the string: [`HowTranslated`](apps/hyperlocalise-web/src/packages/content-editor/explaining-translations/how-translated.tsx), the "How it was translated" panel.** It names the glossary terms, TM matches and context AI got, and says what to check first.
  In the grid, `AiMark` sits under the match percentage, with an amber sign when there is something to check. It adds no height to a row. Say what was recorded, not a guess: there is no AI confidence percentage, and a translation from before this was saved says so. A term is "Not in the translation", never "wrong", because an inflected form can look missing.
  Why: a translator checks AI text faster when they see what it was told, and which term it missed.
  Example: [`how-translated.stories.tsx`](apps/hyperlocalise-web/src/packages/content-editor/explaining-translations/how-translated.stories.tsx).
  <!-- 2026-12-27: "We don't want to add more spaces/line to the compact row", then "How about display the below the match %" (HL-2623) -->

- **AI features carry the unicorn, never a sparkle. Use [`UnicornIcon`](apps/hyperlocalise-web/src/components/unicorn-icon/unicorn-icon.tsx), or an icon for the action itself when AI is not the point. The unicorn keeps its own colours, so when colour also carries meaning, such as severity, put it next to the coloured icon instead of replacing it.**
  Why: a sparkle says "AI" the way every other product does, and the unicorn is ours in both the web app and Iris.
  Lint: `hyperlocalise/no-sparkles-icon`. Icons people pick for themselves, such as project and column icons, may still offer a sparkle.
  Example: [`screenshots-page.tsx`](apps/hyperlocalise-web/src/packages/screenshots/managing-screenshots/screenshots-page.tsx).
  <!-- 2026-12-23: "we would like to use Unicorn for AI related, just like iris, can you look at some of the lint that Iris has" -->

- **A picture has one job, and a screen has at most one picture. When none of these jobs fits, the screen has no picture.**

  | Picture | It says | Where | Not for |
  | --- | --- | --- | --- |
  | The unicorn's face | This is AI | Buttons, menu items, the agent's avatar, the writer of a text | Decoration, automations without AI |
  | The unicorn moving | The agent is working right now | The agent's progress and chat | Loading, saving, uploading, exporting |
  | The unicorn standing | Nothing to do here, and that is fine | Whole pages: nothing yet, all done, a new chat, not found, offline or an outage (also in the card of the connection sign), a long export. Also a list where search or filters found nothing | The one line of a menu or picker, no access, errors, dialogs and small panels with nothing in them yet |
  | A place, from the craft landscapes | You arrive somewhere | Setup, invitations, the page of one market, marketing pages | Working screens, billing, beside the unicorn |
  | A sketch of the product | This is how it works | The first visit to a feature, What's new, product pages | A feature people already use |

  The face on a button is an icon and doesn't count as the picture of the screen. A color gradient is a background: it can sit behind a sketch and means nothing alone. In a sketch the unicorn plays the agent, so it may move once.
  A place always names its craft and country, such as "Inspired by woodblock prints, Japan". [`WORKSPACE_SETUP_SCENES`](apps/hyperlocalise-web/src/components/workspace-setup/workspace-setup-layout.tsx) keeps the picture and its credit together.
  Why: people learn what a picture means only when it always means the same, and a picture without a job is in the way of the work.
  <!-- 2026-12-26: "What about the design language for including iris the unicorn and illustrations", then chose "A. Rules, fixes and project letters" (HL-2513) -->

- **The unicorn has two drawings: the face from 14 to 32px ([`UnicornIcon`](apps/hyperlocalise-web/src/components/unicorn-icon/unicorn-icon.tsx)), and the whole body from 40px. It is never recolored, cropped or drawn again. It stays calm: the object beside it is empty, unplugged or asleep, and the unicorn never cries, panics, says sorry or speaks an error.**
  A new object for [`EmptyScene`](apps/hyperlocalise-web/src/components/ui/empty-scene.tsx) comes from translation work and stands on the left. It has a plum line of 2.2, flat fills in the unicorn's colors and a soft shadow, holds no words, only single letters, and reads on white and on dark. Look through the scenes we have first.
  A page about one project passes its languages to `EmptyScene` as `locales`, so the bubble shows a letter people know the language by, or its own question mark. Several languages take turns, one a day. A new letter goes in [`language-letters.ts`](apps/hyperlocalise-web/src/lib/i18n/language-letters.ts), once someone who reads the language has checked it.
  Why: the whole body is a smudge at 20px, and several unicorns look like several products.
  Lint: `hyperlocalise/one-unicorn`. [`empty-scene.test.tsx`](apps/hyperlocalise-web/src/components/ui/empty-scene.test.tsx) checks the colors and the line of every scene.
  <!-- 2026-12-26: same request and choice; four drawings of the unicorn were in use -->

- **The whole unicorn appears on an empty screen at seven moments: the first visit to a feature ([`FirstRun`](apps/hyperlocalise-web/src/components/ui/first-run.tsx)), a page with nothing yet, all done, a new chat, page not found, a page that the connection keeps closed, and a list where search or filters found nothing (all six with [`EmptyScene`](apps/hyperlocalise-web/src/components/ui/empty-scene.tsx)). It arrives once and then stands still, with no rainbow. The last one is [`NothingFound`](apps/hyperlocalise-web/src/components/ui/nothing-found.tsx), which draws it small, also in a panel or a dialog. Otherwise leave it out in small panels, pickers and dialogs, when one part of a page fails to load, and when people have no access.**
  Why: people see these screens rarely, so the mascot stays a treat. Standing still keeps it apart from the unicorn's face, which means AI, and from movement and the rainbow, which mean an agent is working.
  Example: [`my-jobs-view.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/my-jobs-view.tsx).
  <!-- 2026-12-23: "let's review all the empty screen design pattern, I would love to incorporate our unicorn mascot in someway", then chose "All five moments in the mock-up". 2026-12-28: "not found should have unicorn, i thought that's one of the taste rule" -->

- **Outside empty screens the unicorn turns up in three places. The card of the connection sign is one (see the next rule). In the other two it speaks the language of the work. On Overview it stands on the edge of the numbers with a greeting for the time of day ([`OverviewGreeting`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/dashboard/_components/overview-greeting.tsx)); it stays away while work is late or failed. When an agent finishes a language while someone watches, it hops once and says "done" ([`AgentProgressFinish`](apps/hyperlocalise-web/src/components/ui/agent-progress.tsx)). Its words live in [`unicorn-words.ts`](apps/hyperlocalise-web/src/lib/i18n/unicorn-words.ts) and are never translated.**
  Why: a mascot that greets people in the language they are working on belongs to a translation product, and one short word stays out of the way.
  <!-- 2026-12-23: "maybe in the overview and finish line is great, but add language flavor", then "probably just say good morning/afternoon/evening in different locale" -->

- **A problem with the connection has one sign, in the app's header: [`ConnectionSign`](apps/hyperlocalise-web/src/packages/workspace/showing-connection/connection-sign.tsx). It says what is wrong and what happens to the person's edits, and its card says what still works. No toast, no banner, and nothing that stops people from working.**

  | Sign                         | Color | Means                                                              |
  | ---------------------------- | ----- | ------------------------------------------------------------------ |
  | You're offline               | Amber | Neither our servers nor our status page answer                     |
  | Hyperlocalise isn't answering | Amber | The person's internet works and our servers don't                  |
  | Slow connection              | Amber | An edit has been on its way for four seconds                       |
  | Live updates paused          | Grey  | Only teammates' changes don't arrive live. Saving works            |
  | Back online                  | Green | For four seconds after the last edit is sent                       |

  Red is only for edits that exist in the open tab alone, because closing it loses them. Say "safe in this browser" only about edits that are stored there. In the editor an amber cloud marks each string whose edit waits. Say whose fault it is only when we checked. A page that can't open says so with [`ConnectionPage`](apps/hyperlocalise-web/src/packages/workspace/showing-connection/connection-page.tsx) and opens by itself later.
  Why: a translator on a train has to know at a glance whether their work is safe, and during an outage nobody should restart their router.
  Not for: one part of a page that fails while the rest works (`LoadError`), or a save the server refused (`FailureNotice`).
  Example: the EveryState story in [`connection-sign.stories.tsx`](apps/hyperlocalise-web/src/packages/workspace/showing-connection/connection-sign.stories.tsx).
  <!-- 2026-12-25: "We need offline components and providers and design language for it (with unicorn) to indicate if there is a problem with their internet or offline, and assure it's ok", then chose "A. In the header" from three mock-ups (HL-2509) -->

- **The list of services shows what the workspace uses first, and the rest by category under it. What needs attention is on top. Services in use share one frame; the ones people can add are plain rows with a quiet Connect button, and services that aren't ready yet come last, with no button. A service's settings open in a sheet beside the list, never inside its row, and end with [`PanelActions`](apps/hyperlocalise-web/src/packages/integrations/browsing-integrations/panel-actions.tsx): Disconnect at the start, Save at the end.**
  Logos keep their own colors, because people look for the logo before the name. A service stays where it is while its settings are open and moves to its new place when they close.
  Why: about 30 blue Connect buttons hid the few services that a workspace works with, and settings that opened inside a card pushed the rest of the list away.
  Example: [`integrations-overview.stories.tsx`](apps/hyperlocalise-web/src/packages/integrations/browsing-integrations/integrations-overview.stories.tsx).
  <!-- 2026-12-25: "Integration setting is also ugly and doesn't have good taste" -->

- **A feature that we turn on per client shows in one place until it is on: the page where people would set it up, with Ask us instead of Connect. Where people build with it, as in the workflow steps, a short note says that it needs a connection. Everywhere else it isn't there: no tab, filter, template or prompt, and no padlock or disabled button.** For an external TMS (Crowdin, Phrase, Lokalise, Smartling) this is how it looks:

  | Workspace             | What people see                                                                                                                                       |
  | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Off                   | The TMS rows in Integrations with Ask us, which opens an email to us. TMS steps in workflows with "Needs a TMS connection"                             |
  | On, nothing connected | The same steps with the same note, and Connect in Integrations. No page asks people to connect one                                                     |
  | Connected             | Its glossaries and memories in the same list as our own, with the TMS in the Source column and in the filters. Never a group or a tab for each source |

  What someone already uses stays visible after the feature is turned off: a step, a tool, a saved filter. A connection that was saved before shows as Turned off in Integrations with a Disconnect button, because it still counts toward the plan. An old link opens Integrations with one neutral notice. Ask [`useExternalTmsEnabled`](apps/hyperlocalise-web/src/components/app-shell/store/app-shell-store-context.tsx) in the app and pass the answer to packages as a prop such as `offersTms`.
  Why: a TMS isn't what Hyperlocalise sells, and a locked button on every page advertises something most clients can't use.
  Not for: something that a person's role or plan doesn't allow, which is shown as locked with a reason.
  Example: the Tms Off stories in [`integrations-page-content.stories.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integrations-page-content.stories.tsx).
  <!-- 2026-12-27: "I want to gate tms connection so we can enable for each client on demand", then "It's not the focus/main selling point so be subtle". 2026-12-28: "still should show in the integrations, but Ask Us instead of Connect", "still show for workflow steps, just a note", and "we should not need to group in glossaries etc UI anymore if tms isn't the main experience" -->

- **Everything we send outside the app shares one look, the facts card: what happened with its icon and color, the name of the thing, each fact on its own line, and one button that names what it opens. Build emails from [`email-parts.tsx`](apps/hyperlocalise-web/src/emails/parts/email-parts.tsx).**
  An email with several updates puts "Needs you" first and "Other" after it, by the Inbox's own rule. The last line says why the person gets the email, only when we know, and links to where they can change or stop it.
  Mail apps block pictures and change colors, so an icon, a flag or a color never says something alone. Icons and flags are PNGs, drawn by `vp run generate:email-images`: Windows has no flag emoji, and not every mail app draws an SVG.
  Why: a translator reads these on a phone between other work, and in the old emails late work looked like everything else.
  Example: [`issue-inbox-notifications-email.stories.tsx`](apps/hyperlocalise-web/src/emails/issue-inbox-notifications-email.stories.tsx).
  Slack messages start with a colored circle ([`slack-look.ts`](apps/hyperlocalise-web/src/lib/agents/slack/slack-look.ts)): red is late or failed, yellow waits for someone, blue is new, green is done. The facts are on the next line, and the button is last. Words that a person or the agent wrote go out as written.
  What goes to a client, such as a quote, carries the workspace's name and not ours. An Excel file has real numbers and dates, the result first, and status words in color ([`xlsx-workbook.ts`](apps/hyperlocalise-web/src/lib/spreadsheet/xlsx-workbook.ts)). A CSV file keeps its columns, because other tools read them. A message never shows an id or an error code.
  <!-- 2026-12-28: chose "A. Facts card" from three mock-ups (HL-2641) -->

## Interaction

- **A view has one solid blue button, for what most people do next. In a list that repeats an action, only one row's button is solid. The other actions are outlined or quiet.**
  A page with nothing yet has its button in the middle, not also in its header. A choice of one is a `SegmentedControl` and a choice of several is a `ToggleGroup`, never a row of buttons with the chosen one solid. Buttons with only an icon, such as Play and Send, don't count.
  Why: the solid button answers "what now?", and two of them ask the question again.
  Lint: `hyperlocalise/one-choice-control`, for a `ToggleGroup` where one option is always chosen.
  Example: the One Solid Button story in [`composition.stories.tsx`](apps/hyperlocalise-web/src/components/ui/composition.stories.tsx).
  Check: `vp run test:stories` ([`page-layout.ts`](apps/hyperlocalise-web/.storybook/page-layout.ts)), which also fails on text that is cut off above or below.
  <!-- 2026-12-24: same request as the type pairs -->

- **On a settings page each setting is saved by itself. A switch, a choice or a list is saved at once and says "Saved" beside its name. Text is an open field that gets ✕ and ✓ inside it once it changes, for Cancel and Save: Enter saves, Escape puts the saved text back.** A long form whose fields belong together, such as a sync, an automation, an experiment or a flag, is saved as a whole, and its on and off choices are checkboxes. A dialog keeps its one button at the bottom. A page saves in one of these ways, never two.
  The long form is a [`SaveForm`](apps/hyperlocalise-web/src/components/ui/save-form.tsx) around the whole page. One bar stays in view with the number of unsaved changes, Discard and Save changes, and each changed field says "Not saved" beside its name: one mark is one change. Nothing else on the page is a solid button while the bar is there. Adding or removing a whole thing, such as a version of an experiment, still happens at once, because it asks in its own dialog.
  Use [`TextSetting`](apps/hyperlocalise-web/src/components/settings/text-setting.tsx) with `useTextSetting`. A list of several choices is saved when it closes, and when its save fails it shows what is saved again, with a Try again. A list or group that is saved as a whole goes through [`useChangesInTurn`](apps/hyperlocalise-web/src/hooks/use-changes-in-turn.ts), so two quick changes don't undo each other. For a text in a row that has no label, use `TextSettingField`. A page with text that isn't saved asks before people leave it.
  Why: a choice is easy to change back, but half a name is not a name, and people should not have to look for the button that belongs to what they changed.
  Example: [`general-settings.tsx`](apps/hyperlocalise-web/src/packages/projects/editing-project-settings/general-settings.tsx) and the stories of [`text-setting.stories.tsx`](apps/hyperlocalise-web/src/components/settings/text-setting.stories.tsx).
  <!-- 2026-12-28: "do you mean option A for everything? C seems expected for some long form", then "ok" to this split (HL-2640) -->

- **A field turns red only when people are done with it: a wrong text when they leave the field, an empty one when they press the button. The message goes as soon as the text is right.** It says what to enter ("Enter a project name."), not that something is required or invalid, and the help text stays. What people typed is never taken away, also when the server refuses it: its reason shows at that field.
  Why: a warning while someone still types is noise, and putting the old value back beside an error hides what was wrong with the new one.
  In a dialog the button can always be pressed. It then shows every mistake at once, counts them beside itself ("2 fields to fix"), and moves the cursor to the first. It is off only while something loads, or when there is nothing to send. Give a field `required="Enter a name."`, and a [`FormDialog`](apps/hyperlocalise-web/src/components/ui/form-dialog.tsx) `missing` for a choice that isn't made. The dialog does the rest.
  Example: the Wrong and Refused stories in [`text-setting.stories.tsx`](apps/hyperlocalise-web/src/components/settings/text-setting.stories.tsx), and Fields To Fix in [`form-dialog.stories.tsx`](apps/hyperlocalise-web/src/components/ui/form-dialog.stories.tsx).
  <!-- 2026-12-28: same request, shown in a mock-up before the "ok" -->

- **A field that can stay empty says "Optional" in grey after its name. Nothing marks the fields that are needed: no red star, no "(required)".** The word is not in the name, the help or the placeholder. Where every field can stay empty, none says so.
  Use `optional` on [`FieldLabel`](apps/hyperlocalise-web/src/components/ui/field.tsx), [`Label`](apps/hyperlocalise-web/src/components/ui/label.tsx) or [`OptionRow`](apps/hyperlocalise-web/src/components/ui/option-row.tsx). It is part of the name, so screen readers say it too.
  Why: most fields are needed, so a star on each says little, and red is for mistakes. A word in brackets had a different look in every form.
  Lint: `hyperlocalise/one-optional-mark`.
  Example: the Optional story in [`field.stories.tsx`](apps/hyperlocalise-web/src/components/ui/field.stories.tsx).
  <!-- 2026-12-28: same request, shown in a mock-up before the "ok" (HL-2640) -->

- **A dialog asks before it closes when people typed something in it: "Discard your changes?", with Keep editing and Discard. A dialog with nothing new in it closes at once.** A search is not something to lose.
  `FormDialog` notices typed text by itself. Tell it with `hasChanges` when people choose more than they type, and give it `false` when closing loses nothing.
  Why: Escape and a click beside the dialog are easy to hit by accident, and what was typed can't be brought back.
  Example: Asks Before Closing in [`form-dialog.stories.tsx`](apps/hyperlocalise-web/src/components/ui/form-dialog.stories.tsx).
  <!-- 2026-12-28: same request, shown in a mock-up before the "ok" (HL-2640) -->

- **A field changes where it is shown, and each field appears once on a page. A side panel is never a read-only summary with the same fields repeated below it. People who may not change a field see the same row as plain text, with a `LockedNote` above that says why.**
  Why: people act where they look, and two copies of one field leave them to work out which one counts.
  Not for: a workspace's own fields on a job or project, which the next rule covers.
  Example: [`issue-status-panel.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-status-panel.tsx) and [`job-properties-group.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-properties-group.tsx).
  <!-- 2026-12-23: "users should be able to update Status, People / Agent Links, don't need to repeat in Properties", approved with "write all" -->

- **A workspace's own fields on a job or project show on one card, to read. Its Edit button opens one `FormDialog` with all of them and one Save. In a table, each value still changes in its cell.**
  Why: a client or finance needs these details complete, so people fill them in together and see what is missing. In a table, people change one value on many rows.
  Not for: built-in fields such as status, assignee and due date, or the custom fields of a query, which change where they are shown.
  Example: [`custom-fields-card.tsx`](apps/hyperlocalise-web/src/packages/custom-fields/filling-in-fields/custom-fields-card.tsx) and [`field-table.tsx`](apps/hyperlocalise-web/src/packages/custom-fields/listing-by-fields/field-table.tsx).
  <!-- 2026-12-26: "approve One form, with the table from Columns added to it", over "In place" and "Columns" in a prototype, approved with "write all" -->

- **Anything with a "..." button opens the same menu on a right-click, in web and in Iris, on every page and not only in the editor. A right-click is never the only way to an action.** Use [`RowMenu`](apps/hyperlocalise-web/src/components/ui/row-menu.tsx) around the row or card and a `RowMenuButton` at its end, so both share one list of items.
  - **Values:** an item that changes a field shows what it is set to now, with its icon and color: "Assignee", then the picture and name. Give `DropdownMenuSubTrigger` a `value`. Every action is one line with an icon.
  - **Order:** open, change, share, then delete in red. What a person can't do is left out.
  - **Several rows:** on a ticked row the menu changes every ticked row, and its first line says how many. On another row it changes only that one.
  - **Text:** in a text field or over selected text, web keeps the browser's menu. Iris shows spelling, cut, copy and paste.

  Why: people learn one menu and find it everywhere, and they see the state of a row without opening it.
  Example: the Right Click and Right Click On Selected stories in [`job-list.stories.tsx`](apps/hyperlocalise-web/src/packages/jobs/tracking-jobs/job-list.stories.tsx).
  <!-- 2026-12-28: "Work on a design language for a right click panel across the app, including web and desktop. Can exist in many places not just editor", then chose "A. Values" from three mock-ups, approved with "Write all" (HL-2629) -->

- **A list that people put in order looks and works the same everywhere: six dots at the start of each row to drag it by, and an up and a down arrow in the row. Pressing the dots opens Move up, down, to top and to bottom. Alt+↑ or Alt+↓ anywhere in a row moves it one place, with Shift to the top or bottom.** Where the order decides something, such as which glossary wins, each row shows its number after the dots.
  - **While dragging:** a copy of the row follows the pointer, its empty place stays grey, and the other rows slide apart. Tall rows fold to one line, so people see where a row will land. Escape puts it back.
  - **Motion:** rows slide for `duration-move`. A key press moves them at once.
  - **Can't change it:** no dots and no arrows, but the numbers stay.

  Use [`SortableList`](apps/hyperlocalise-web/src/components/ui/sortable-list.tsx) with `SortableHandle` at the start of the row and `SortableArrows` before its other buttons.
  Why: dragging is the quickest way to move a row far, the arrows are exact and always in sight, and people who can't drag need a way that is just as good.
  Not for: the columns of a table, which move by their headings.
  Lint: `hyperlocalise/no-hand-made-reorder`.
  Example: the stories of [`sortable-list.stories.tsx`](apps/hyperlocalise-web/src/components/ui/sortable-list.stories.tsx).
  <!-- 2026-12-29: "ok work on them separately", then chose "C. Grip and arrows" from three mock-ups (HL-2686) -->

- **A list to choose a person from says who can do the work and who has time. The first line is the name and the flags of the languages they have worked in, the second their open jobs, what is overdue or due soon, and their time off. People who have worked in the languages of the work come first, whoever has the least to do before the others, and people who are away last. Typing a language finds who knows it.**
  Give a `PropertyMenu` the groups of [`peopleGroups`](apps/hyperlocalise-web/src/packages/workspace/choosing-people/people-options.tsx) and the `locales` of the work, or use `PeopleMenu` for several people. Leave out what is not known, never guess it. Someone who is away can still be chosen.
  Why: a list of names leaves people to remember who speaks what and to ask who is free.
  Not for: a filter over people already shown in a list.
  Example: the stories of [`people-menu.stories.tsx`](apps/hyperlocalise-web/src/packages/workspace/choosing-people/people-menu.stories.tsx).
  <!-- 2026-12-28: "A. Two lines", chosen from three looks -->

- **Built-in fields in a side panel show an icon and the value, with no name beside them, in a [`PropertyMenu`](apps/hyperlocalise-web/src/components/ui/property-menu.tsx) or `PropertyPill`. The pill fills in on hover, an empty field says what to do ("Assign", "Set priority"), and a list of values has search and number keys. Custom fields keep their names, and so do built-in ones whose value does not explain itself.**
  Why: short rows are quicker to scan, and the icon already says which field it is.
  <!-- 2026-12-23: three screenshots of Linear's issue sidebar with "here is what i expect", approved with "write all" -->

- **Secondary actions in a panel are quiet text in the row they belong to, such as "Open in editor" beside the string. No large buttons in a panel, and no arrow without words.**
  Why: loud controls compete with the content, and an arrow on its own does not say what it does.
  Example: [`issue-panel-link.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-panel-link.tsx).
  <!-- 2026-12-23: "it isn't as elegant as the video, i mean the panel, and the open in content editor button and arrow, so meaningless", approved with "write all" -->

- **A failure is explained once, on a red tint with a red icon and title, and the reason and the way to fix it in dark text. A warning looks the same in amber.**
  Why: translators work through many strings and must not miss a problem, and dark text keeps the reason and the fix easy to read.
  Example: [`job-failure-notice.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-failure-notice.tsx) and [`content-editor-format-checks.tsx`](apps/hyperlocalise-web/src/packages/content-editor/showing-checks/format-checks.tsx).
  <!-- 2026-12-24: "The error is too muted", which replaces the neutral card approved on 2026-12-23 -->

- **A failure message starts with "Couldn't" and what was not done: "Couldn't save the glossary". Then it says why, when we know, and what to do about it. Never "Could not", "Failed to" or "Unable to". When something else did work, say that first: "The file was saved, but its edits couldn't be written back to segments".**
  Why: a message that always starts the same way is recognized before it is read, and the reason and the fix are what people need next.
  Lint: `hyperlocalise/failure-message-opening`.
  <!-- 2026-12-24: "any more components design languages we should consider", then "Work on all 5 separately" about the five proposed -->

- **A failure shows next to what failed: under the field, in the dialog, or above the list, with a red icon and title ([`FailureNotice`](apps/hyperlocalise-web/src/components/ui/failure-notice.tsx)). It stays until people try again or close it.** In the content editor, `useContentEditorFailures()` puts it under one string (`showOnString`) or above the list (`showOnPage`).
  Why: a toast leaves before a translator deep in a string has looked up, and takes the reason with it.
  <!-- 2026-12-24: same request -->

- **A success shows where people acted, in one or two words with a green icon, and goes after two seconds.**
  - A switch, a setting or a field that saves itself: "Saved" beside it, with [`useDoneMark`](apps/hyperlocalise-web/src/components/ui/done-mark.tsx).
  - A Save button: the button says "Saved" itself, at the same width, with `done` on [`Button`](apps/hyperlocalise-web/src/components/ui/button.tsx).
  - Rows changed together: the [`SelectionBar`](apps/hyperlocalise-web/src/components/ui/selection-bar.tsx) says what changed, with [`useSelectionResult`](apps/hyperlocalise-web/src/components/ui/selection-result.tsx).
  - Something added to a list: its new row says "Added" and scrolls into view. In a table or a divided list it also flashes once, with `flash` on `TableRow` or `ListItem`.
  - Something removed: "Removed" in the place it was, with [`useRemovedRow`](apps/hyperlocalise-web/src/hooks/use-removed-row.tsx), and with Undo when it can come back. Undo has no timer: it stays until people leave or change the list. The row fades and the rows below slide into its place; the hook does this.
  - Work that goes on after the click: its own line in the list or history straight away, with a `Spinner`, which then becomes the result.

  A next step, a warning or a value to copy is not a success message. Keep it on the page until it is no longer needed.
  Why: people are looking at the control they pressed. A message in the corner makes them look away, and is gone if they don't.
  Example: [`email-integration-row.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/email-integration-row.tsx) for a switch, and [`semrush-connection-panel.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/semrush-connection-panel.tsx) for a list.
  <!-- 2026-12-24: "it's anti pattern to have toast appear elsewhere rather at the action", then "Build as proposed" -->

- **Deleting works one way. If it can come back, do it at once and offer Undo where it was. If it can't, ask first with [`DeleteDialog`](apps/hyperlocalise-web/src/components/ui/delete-dialog.tsx). Only a whole project, translation memory or glossary asks people to type its name.**
  - The title is the question with its name: "Delete Brand names?". The button repeats the verb and the kind of thing: "Delete dictionary", never only "Delete" or "Yes".
  - The description says what goes with it, with numbers. The dialog adds "You can't undo this." beside an amber icon. Set `warning` when something more exact is true, such as "To connect again, you need the API key".
  - What stops working, such as the projects that use it, is a list with icons (`DeleteDialogAffected`). The button stays off until that list has loaded.
  - A way to keep it, such as Archive instead or Export first, is in the dialog too.

  Why: a question before everything is a question nobody reads. When it is rare and names what is lost, people stop at it.
  Example: [`delete-glossary-dialog.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/delete-glossary-dialog.tsx).
  <!-- 2026-12-24: "work on all 5", about "Asking before deleting: offer Undo when it can come back and a question when it can't. Typing the name is only for a whole project, memory or glossary" -->

- **Use a toast only when the place is gone: Undo after its page closed, a result people need now on another page, or a shortcut that changed something out of view. Show one at a time, with a button or a link, and never make it the only place for the news.** The lint rule `no-success-toast` reports the others. For a toast that belongs, disable the rule for that line and say why its place is gone.
  Why: when toasts are rare, the one that appears gets read.
  <!-- 2026-12-24: "Use toast sparely" -->

- **Every history is the same timeline: who did what, what changed, and the way back, newest first and in days. Use [`Timeline`](apps/hyperlocalise-web/src/components/ui/timeline.tsx) with a `TimelineEntry` for each row.** Strings, jobs, files, glossary terms, translation memory entries, releases, dictionaries, experiments and the workspace log all have it.
  - **Who:** the picture and name of the person, the agent, the API key or the service, with a small colored mark for what they did. The sentence starts with the name: "Linh Tran changed the due date".
  - **What changed:** the old and the new value, always in full, with `ChangedText`. Never behind "Show details". Only a new or deleted record with more than five fields folds the rest. Ids and other raw data for an audit can be.
  - **The way back:** "Restore this version" on an earlier version, which puts back exactly the text or value in that row. "Undo" on the newest change, or on an action that changed many things. Both are always visible, and where someone may not use them they are left out.
  - **After an undo of many things,** say how many went back, which ones stayed as they are and why.
  - The times are in the person's own time zone, and the full date shows on hover.

  Why: each history had its own look, some hid what changed, and "Restore" put back the version before the row in one place and the row's own version in another.
  Lint: `hyperlocalise/no-hand-made-history`.
  Not for: the updates in someone's Inbox, or the steps of one run.
  Example: [`timeline.stories.tsx`](apps/hyperlocalise-web/src/components/ui/timeline.stories.tsx) and [`viewing-activity.stories.tsx`](apps/hyperlocalise-web/src/packages/content-editor/viewing-activity/viewing-activity.stories.tsx).
  <!-- 2026-12-27: "Do all 4 separately" about four suggested design languages, then chose "A. One timeline, everywhere" (HL-2624) -->

- **In the content editor, show everything a translator needs to decide without a click: QA results, glossary terms and definitions, TM matches, context. What they read is dark text, and what they press for every string ("Use", "Fix") looks like a button.**
  Why: translators have these panels open all day, and a hidden or faint detail costs them time on every string.
  Example: [`glossary-guidance.tsx`](apps/hyperlocalise-web/src/packages/content-editor/using-glossaries/glossary-guidance.tsx).
  <!-- 2026-12-24: "Our user is localisation translator, please remember that, can’t show too simple or too muted for their work" and "we want to show as much as possible at glance" -->

- **The text in an image or a video is edited in a list beside the picture, with every text and its translation open at once. Each text has a number ([`TextNumber`](apps/hyperlocalise-web/src/packages/content-editor/editing-images/text-number.tsx)), and its frame on the picture has the same number in the same color. In a video, so has its mark on a small timeline below the player. Frames are thin and without color, and only what needs work stands out: amber always means that the words may not fit, red that the picture shows other words, and blue is the picked text. Picking a frame or a mark puts the cursor in its row. Never put the editor on top of the picture, the rows below it, or the text on timeline tracks.**
  Why: "we want to show as much as possible at glance". An editor on the picture covers what people are checking, and rows below it take the picture out of view. A strong color on every frame hides the ones that need work.
  Example: [`image-text-list.tsx`](apps/hyperlocalise-web/src/packages/content-editor/editing-images/image-text-list.tsx) and [`video-text-list.tsx`](apps/hyperlocalise-web/src/packages/content-editor/editing-videos/video-text-list.tsx).
  <!-- 2026-12-25: picked "List beside" over "On the picture" and "Rows below" in a prototype for images, and over "Timeline" and "Scene by scene" for videos; the quote is from 2026-12-24 -->

- **Images and videos are edited on the same screen, [`PictureStudio`](apps/hyperlocalise-web/src/packages/content-editor/arranging-pictures/picture-studio.tsx): the picture fits the middle on a neutral stage, its tools and its time are below it, and its words are beside it and scroll by themselves. One button at the end of the words is the next step, with the same words for both: Localise, Update when changes wait, Regenerate when none do. What went wrong is said above that button. Every language is on the left with a small picture and where it stands, or in a strip above the picture where the screen is narrow, and opening one saves the words first. F gives the picture the room of the other panels, with its own panels as cards on the stage, and H shows it alone. The same elements stay, so a video keeps playing.**
  Why: people move between images and videos of one campaign, and shouldn't look for the same step in two places.
  Example: [`image-workspace.tsx`](apps/hyperlocalise-web/src/packages/content-editor/editing-images/image-workspace.tsx) and [`video-workspace.tsx`](apps/hyperlocalise-web/src/packages/content-editor/editing-videos/video-workspace.tsx).
  <!-- 2026-12-28: "I like studio with the flexibility option for wider focus on the assets", then "Build it, Iris first" (HL-2630) -->

- **The agent works beside a picture, in a line under its words that is at the same place for images and videos ([`AskAgent`](apps/hyperlocalise-web/src/packages/content-editor/asking-the-agent/ask-agent.tsx)). What it changes shows under each text as old and new with Keep and Undo. It only changes the draft: the person saves and updates the picture. A text that someone changed while the agent worked stays theirs, and the agent's words are offered with Use and Dismiss. "Open chat" shows the whole conversation.**
  <!-- 2026-12-28: "this should allow collaboration ui ux with agent" (HL-2630) -->
- **Sound looks the same everywhere: the original above a line and its translation below it, on one time scale ([`SoundWave`](apps/hyperlocalise-web/src/components/ui/sound-wave.tsx)). The original is grey and the translation has its speaker's color. What people hear is strong and the other is pale. Amber is what is still heard after the original has ended, with the length in words beside it. A sound on its own is on both sides of the line.**
  Why: translators check whether the new speech starts, pauses and ends with the original, and two waves on one line show that before they press Play.
  - A video on its own is a [`VideoPlayer`](apps/hyperlocalise-web/src/components/ui/video-player.tsx), never the browser's own controls. Other players call `claimPlayback` first.
  - Nothing starts by itself, and one sound plays at a time. Changing the language keeps the moment and goes on playing. Holding S gives the original.
  - Times are `mediaTime`: 0:12.3 in editors and 0:12 elsewhere. Waves, marks and times run left to right in right-to-left languages too.
  - Every wave that people can move through is a slider, so the arrow keys work and screen readers say the time.
  Example: [`video-timeline.tsx`](apps/hyperlocalise-web/src/packages/content-editor/editing-videos/video-timeline.tsx).
  <!-- 2026-12-27: picked "A. Mirror" over two tracks and length bars in a prototype -->

- **List and editor screens with views, filters, and display controls always compose `ViewToolbar` (`apps/hyperlocalise-web/src/components/ui/view-toolbar.tsx`) instead of building per-screen header bars.**
  Why: keeps view switching, saved views, filtering, and display options consistent across workspace screens.
- **A list page starts the same way everywhere: figures where they help, then one line ([`ListToolbar`](apps/hyperlocalise-web/src/components/ui/list-toolbar.tsx)) with the views, search, Filter, display and the main button, then the list. The page's name isn't repeated there, because the path above shows it.**
  Why: people find search and the main button in the same place on every list, and the first row is near the top.
  Not for: the content editor, dialogs and pickers.
- **Every list ends with [`ListEnd`](apps/hyperlocalise-web/src/components/ui/list-end.tsx): "Showing 50 of 128 jobs" and one button, "Show 50 more". With all rows in view it only says "7 jobs". No Previous and Next, and no loading by scrolling.**
  Why: rows people have read or selected stay where they are, and they always know how much is left.
  <!-- 2026-12-29: picked "A. Figures, then one line" over one line only and one frame around everything -->
- **A list has one Filter button and one menu, never a filter dialog. The menu starts with a search over fields and values, then the fields people use every day, a line, and the rest (`secondary` on a category). A value applies as soon as it is picked.**
  Why: a dialog of fifteen selects hides the list it changes, and people had to read every field to find one.
- **Active filters show in one row above the list ([`ViewToolbarExtensionActiveFilters`](apps/hyperlocalise-web/src/components/ui/view-toolbar-connected.tsx)), as field, match and value. Each part can be changed in place, and `+ Filter` and Clear end the row. Show the result count there unless the list already shows it.**
  Why: people see what narrows the list at a glance and correct it without starting over.
- **A dialog has one main thing and one action, as [`FormDialog`](apps/hyperlocalise-web/src/components/ui/form-dialog.tsx). Something new starts with its name, then its properties in one line above the buttons. Options are rows of a name and a value ([`OptionRow`](apps/hyperlocalise-web/src/components/ui/option-row.tsx)). A dialog that sets up many things groups them in `OptionSection`s, with no boxes around fields. Errors are red under their field, or above the properties when a property is wrong. What failed shows there too, and the dialog keeps what people typed (`errors` and `failure`). Amber is for warnings only, and the note beside the buttons says what will happen.**
- **A question about a status shows the thing by name, with its status now and the one it gets, as two `StatusBadge`s. What is unfinished goes in amber (`warning` of `ConfirmDialog`), and a choice is a checkbox, so there are never more than two buttons.**
  Why: a column of labelled boxes gives every field the same weight, and people had to read all of them to find the one they came for.
  Not for: a list to pick one thing from, or something to read. Use the parts of `Dialog` there, and say why beside them.
  Lint: `hyperlocalise/dialog-shape`, which stops dialogs put together from their parts.
  Example: [`create-glossary-dialog.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/_components/create-glossary-dialog.tsx).
  <!-- 2026-12-24: "lots of dialog too clutter, hard to read as localisation manager", with New query as the good example -->
- **A page that asks people to decide something asks it as a question: "Which translation of “Open” should we suggest?". When an answer is already chosen, a line under the question says why. A line beside the button says what happens to the rest, and whether it can be undone.**
  Why: people feel clueless when a page shows data without saying what it wants from them.
  Example: [`text-question.tsx`](apps/hyperlocalise-web/src/packages/memories/choosing-translations/text-question.tsx).
  <!-- 2026-12-30: "user will feel a bit clueless at first", about a page that listed translations to clean up -->
- **A long list of decisions starts with the safe ones, as one button for all of them with Undo and a second button to check them first. The rest is asked one at a time, beside a list that shows how many are left. Never a table where every row waits for a decision.**
  Why: one question is easier to start on than a full table.
  Not for: a list people read, sort or pick rows from. That stays a table with a `SelectionBar`.
  Example: [`choose-translations-page.tsx`](apps/hyperlocalise-web/src/packages/memories/choosing-translations/choose-translations-page.tsx).
  <!-- 2026-12-30: "Approve Queue", one question at a time, over Ledger (all on one page) and Swap (a table with Keep and Archive columns) -->
- **A list with filters lets people save them as a view, on the left of `ViewToolbar`. Use the [`saving-views`](apps/hyperlocalise-web/src/packages/workspace/saving-views/README.md) package for it, never storage of the list's own. Save view shows only when there is something new to save, and a view whose filters changed gets a dashed border, a dot and Update.**
  Why: people come back to the same few filters every day, and saving should work the same way in every list.
  <!-- 2026-12-24: "we should make saving views more generic to support other type of filters in many places" -->
- **A person is shown with their avatar and their name, everywhere: lists, filters, pickers, comments and the filters that are on. Use [`PersonAvatar`](apps/hyperlocalise-web/src/components/ui/person-avatar.tsx), or [`personFilterOption`](apps/hyperlocalise-web/src/components/ui/view-toolbar-person-option.tsx) in a filter. Without a picture it shows initials in the person's own color. The agent has [`AgentAvatar`](apps/hyperlocalise-web/src/components/unicorn-icon/agent-avatar.tsx).**
  Why: people find a face or a color faster than they read a name, and it tells a person from a label, a team or a job in the same list.
  Not for: the people working in a content editor right now, whose color is the one of their cursor.
  Lint: `hyperlocalise/person-avatar`, which stops initials made by hand.
  <!-- 2026-12-24: "we need to have a design rule that display human/people need to have avatar, current the filters don't show any cue, just name" -->
- **A list where people select rows has one bar for them, [`SelectionBar`](apps/hyperlocalise-web/src/components/ui/selection-bar.tsx), right after the list. It stays at the bottom of the screen and holds the count, Select all, Clear, then the actions, with Delete last. Each action has a colored icon and a word. The bar is slate blue (`bg-tooltip`) with white words, in light and dark, and its buttons keep the page's colors. Shift selects a range ([`useRangeSelection`](apps/hyperlocalise-web/src/hooks/use-range-selection.ts)), and Esc clears. Selected rows are pale blue.**
  Select all says what it reaches: "Select all 1,240", or "Select all 50 on this page" when it can't reach the rest.
  Why: people learn one place and one order for every list. A bar above the list would push the rows down under the pointer, just as people go for the next checkbox. A white bar on a white page was easy to miss.
  Not for: the content editor, where selecting is a mode of its own toolbar.
  Example: the Under A List story in [`selection-bar.stories.tsx`](apps/hyperlocalise-web/src/components/ui/selection-bar.stories.tsx).
  Lint: `hyperlocalise/no-hand-made-selection-bar`.
  <!-- 2026-12-24: "Work on all 5 separately", about five suggestions, the fourth being one bar for selected rows; and "we almost always want to have color cue, icon/emoji with text to provide quick glance". 2026-12-30: "can we improve the multiselect toolbar, white on white is hard to notice", then "B. Slate blue" -->
- **Offer dates as Today, Last 7 days and Last 30 days before custom dates. Keep the period itself in the link, and turn it into a day with [`firstDayOf`](apps/hyperlocalise-web/src/lib/time-zone/date-periods.ts) only when asking the server.**
  Why: a link or a saved view with "Last 7 days" should still mean the last 7 days next week.
  Example: [`view-toolbar.tsx`](apps/hyperlocalise-web/src/components/ui/view-toolbar.tsx) and [`view-toolbar.stories.tsx`](apps/hyperlocalise-web/src/components/ui/view-toolbar.stories.tsx).
  <!-- 2026-12-19: "this isn't just workspace header, but rather a design system component / pattern" -->

- **An icon in the collapsed left rail whose page can hold work for the person opens a preview of the first few items on hover or keyboard focus, each item a link. Build it from [`HoverPreview`](apps/hyperlocalise-web/src/components/ui/hover-preview.tsx). Other rail icons keep a tooltip.**
  Why: a count says how much is waiting, but not what it is or whether it is urgent.
  Example: [`workspace-navigation-previews.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/_components/navigation-previews/workspace-navigation-previews.tsx).
  <!-- 2026-12-24: a screenshot of Linear's rail with "preview popup with info - like popover when hover a rail icon to show quick glance info", approved with "write all" -->

- **A tooltip and a shortcut hint are slate blue (`bg-tooltip`) with white words, never black or white. A plain count on an icon is grey (`bg-count`) with dark numbers, and a count of errors is red. Text inside a tooltip takes the tooltip's own color.**
  Why: black was the harshest thing on the page, and a white tooltip is hard to see on a white page.
  Example: [`tooltip.tsx`](apps/hyperlocalise-web/src/components/ui/tooltip.tsx) and [`panel-badge.tsx`](apps/hyperlocalise-web/src/packages/content-editor/arranging-panels/panel-badge.tsx).
  <!-- 2026-12-29: "badge and tooltip in black background is slightly unfriendly", then "white on white is hard to see", then chose "E. Slate blue" (HL-2653) -->

- **News about the product waits until people ask for it. A change goes in the What's new list with a dot on its button, only for the roles whose work it changes, and never in the Inbox. A new page also carries a "New" mark in the menu until people open it, for 14 days at most. The card with a picture is for a big launch: only on Overview, and not in someone's first week.**
- **A first visit starts with the work, not with questions or a tour. A slim bar names a few real actions, each ticks only when it has really happened, the next one is tinted, and people can hide the bar for good. `FirstStringsBar` in the Content Editor is the model.**
  Why: a card over the page stops people in the middle of a string, and news in the Inbox hides the work that waits for them.
  Example: [`announcing-updates`](apps/hyperlocalise-web/src/packages/workspace/announcing-updates/README.md), with the updates in [`product-updates.ts`](apps/hyperlocalise-web/src/components/app-shell/whats-new/product-updates.ts).
  <!-- 2026-12-25: "what about onboarding? Announcer?", then chose "Build both" from four mock-ups (HL-2479) -->

- **Every button that shows only an icon has a name for screen readers, in the app's language. Use a translated `aria-label`, or a `VisuallyHidden` child. A tooltip alone is not a name.**
  Why: without one, screen readers announce it as just "button".
  Lint: `hyperlocalise/require-icon-button-name`.
  Example: [`storyblok-connection-panel.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/storyblok-connection-panel.tsx).
  <!-- 2026-12-23: "any other strict lint rules, ... i'm talking more toward i18n, a11y and codebase hygene", then "Yes" to this rule -->

- **A list that gathers updates or work from several projects for one person puts what needs them first and the rest after, as "Needs you" and "Other" do in the Inbox. Never by time alone. Tables that people sort themselves stay as they are.**
  Why: people open these lists to find out what to do next.
  Example: `notificationNeedsReader` in [`inbox-updates.ts`](apps/hyperlocalise-web/src/packages/inbox/following-updates/inbox-updates.ts).
  <!-- 2026-12-24: picked the "Urgency" version of the Inbox, "urgency is good - similar to linear concept", approved with "write all" -->

- **In a text box with several lines, a list that opens by itself while someone types never takes Enter until they have moved through it with the arrow keys. Tab takes the highlighted item. Lists people open themselves, such as with @, keep Enter.**
  Why: Enter should not insert a word nobody asked for.
  Example: [`word-completion-extension.ts`](apps/hyperlocalise-web/src/packages/content-editor/writing-translations/completing-words/word-completion-extension.ts).
  <!-- 2026-12-24: "implement list", after this change to Enter was suggested, approved with "write all" -->

- **A feature has one name everywhere, including its buttons and panel titles: "New query", never "Ask a question".**
  The names for what has had two or more:

  | Say                                                                              | Not                                                                              |
  | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
  | String                                                                           | Segment, except in the rules that split text                                     |
  | Language, also for images and videos                                             | Locale, except where another service or a file says so. Market, except in Domains |
  | Translation memory, or TM where room is short. A row in it is an entry           | Memory, TM segment, translation unit                                                               |
  | QA issue                                                                         | Finding                                                                          |
  | Suggestion                                                                       | Recommendation, proposal                                                         |
  | Query                                                                            | Question. Issue, except in Linear, Jira and Crowdin                              |
  | Workspace, member, due date                                                      | Organization, teammate or user, deadline                                         |
  | Untranslated, Needs review, Approved. "3 to review" with a number                | Not translated, in review, waiting for review, ready for review, unreviewed      |
  | Done, Mark done                                                                  | Succeeded, Complete anyway                                                       |
  | Approve a translation, a term or an entry. Accept a job, invitation or suggestion | Confirm                                                                          |
  | Import what comes in, push what goes out                                         | Ingest, write-back. Pull, except in Git and on the command line                  |
  | Choose from a list, select rows or objects                                       | Pick                                                                             |
  | Turn on, turn off                                                                | Enable, disable, activate                                                        |
  | Sign out                                                                         | Log out                                                                          |

  These stay apart, because they mean two things: Delete is gone for good, and Remove takes something out of a place where it still exists. "New job" opens the dialog, and "Create job" is its last button. Add puts something into a list. Review is checking and approving, and Proofread is a kind of job. Source is the text to translate, and Original is the first version of an image, a video or its sound.
  Lint: `hyperlocalise/one-name`, which knows the words that were replaced.
  Why: two names look like two features.
  <!-- 2026-12-24: "The design is great but the labels don't match our features" and "Ask a question is Query right?", approved with "write all"; 2026-12-26: chose "Language and string"; 2026-12-28: chose "Approve the whole list" from the word list (HL-2652) -->

- **A button that repeats something that failed says "Try again". "Retry" is only for a button that names what runs again, such as "Retry job".** Why: two words for one action look like two actions.

- **Numbers, dates and lists are written in the app's language, not the browser's. Use `intl.formatNumber` and, for dates, `RelativeTime` or `ExactTime`, or pass `intl.locale` to helpers outside React.**
  Why: with no locale, someone using the app in German on an English computer sees English dates inside German sentences.
  Lint: `hyperlocalise/require-format-locale`.
  Example: [`plan-usage.ts`](apps/hyperlocalise-web/src/lib/billing/plan-usage.ts).
  <!-- 2026-12-23: same request as the rule above -->

## Finding your way

- **The path in the header ends with the page people are on. A page has no "Back to …" link of its own.**
  Each page of the app has its icon there, and a thing with a name, such as a job, shows that name.
  Why: the path says where a page lives and how to go up, on every page in the same place.
  How: [`app-shell-title.ts`](apps/hyperlocalise-web/src/components/app-shell/app-shell-title.ts) makes the path from the address. A page adds its own name with `useAppShellBreadcrumbAppend`.
  <!-- 2026-12-28: "one rule for page paths, the back button, and what opens in a side panel, a dialog or a new page"; "A. Path, and where you came from" -->

- **People who came from a page that is not in the path get a button back to it before the path, such as "← My Jobs". On a phone, the one arrow leads there.**
  Why: someone who works through My Jobs wants the next one of their jobs, not the project's list.
  How: nothing to do for a new page. [`trail-store.ts`](apps/hyperlocalise-web/src/components/app-shell/store/trail-store.ts) knows the pages of the tab.
  <!-- 2026-12-28: same request as the path -->

- **Going back brings a list back as people left it: its filters, its scroll position, and the row they opened. Opening it from the navigation starts it afresh.**
  Why: finding the place again after every row is most of the work in a long list.
  How: write the filters to the address, or pass them to [`useKeptFilters`](apps/hyperlocalise-web/src/components/app-shell/store/use-kept-filters.ts). An element that scrolls instead of the page carries `data-page-scroll`.
  <!-- 2026-12-28: same request as the path -->

- **What opens where depends on what people do there.**

  | They want to                                | It opens                                 | Its own link | Closes with    |
  | ------------------------------------------- | ---------------------------------------- | ------------ | -------------- |
  | Change one value                            | A menu, where the value is               | No           | Esc            |
  | Make, choose or confirm one thing           | A dialog                                 | No           | Esc            |
  | Go through a list, one row after another    | A side panel beside the list, with J and K | Yes        | Esc or Back    |
  | Work in a thing that has a name             | A page                                   | Yes          | The path, Back |
  | Read another website                        | A new tab                                | Yes          |                |

  A page of the app never opens in a new tab, unless people would lose work that is not saved.
  Why: the same action then behaves the same everywhere, and a new tab has no way back.
  Lint: `hyperlocalise/own-pages-same-tab`.
  How: [`useOpenRowInAddress`](apps/hyperlocalise-web/src/hooks/use-open-row-in-address.ts) gives a side panel its link.
  Example: the issues in [`workspace-qa-findings-table.tsx`](apps/hyperlocalise-web/src/components/qa/workspace-qa-findings-table.tsx).
  <!-- 2026-12-28: same request as the path -->

## Progress and waiting

- **Anything that can take longer than a second names what it is doing and shows [`OperationProgress`](apps/hyperlocalise-web/src/components/ui/operation-progress.tsx) next to the control that started it. A bare spinner is only for waits under a second. What it shows depends on what the code really knows:**

  | What reports back                                   | What to show                                                 | Props                 |
  | --------------------------------------------------- | ------------------------------------------------------------ | --------------------- |
  | Each item or batch, out of a known total            | Bar and count: "Deleting screenshots, 12 of 50"              | `completed`, `total`  |
  | The bytes of an upload                              | Bar, sizes and percent for all files, and each file's own under its name: "7.5 MB of 11 MB · 68%" | `completed`, `total`, `unit="bytes"` |
  | Each batch, but the total is unknown or an estimate | Count only: "Approving entries, 4,000 so far"                | `completed`           |
  | One request for many items                          | The size in the label, no bar: "Updating 40 jobs"            | `label`               |
  | One slow request (publish, import preview, export)  | The work in the label, and a line after ten seconds          | `label`, `slowHint`   |
  | A page or list that is loading                      | `Skeleton` in the shape of the content, not this component   |                       |

  An upload isn't over at 100%: once every byte is sent, say "Finishing" until the server has saved the file. `fetch` can't report bytes, so send the file with [`fetchReportingSent`](apps/hyperlocalise-web/src/lib/file-storage/fetch-reporting-sent.ts).

  Each file carries its own upload around its icon, with [`FileProgressIcon`](apps/hyperlocalise-web/src/components/ui/file-progress-icon.tsx) (`progress` on `FileRow`): the outline fills with the bytes, turns while the server finishes, and becomes a check. Words under the name say the same. A file that failed stays in the list with its reason under its name, and when more files are picked than fit, say how many and which were left out.

  Take files with [`FileDropArea`](apps/hyperlocalise-web/src/components/ui/file-drop-area.tsx). While files are held over it, it says how many and whether they can be added. It shakes once when it refuses a file, and the reason stays below it.

  An upload that goes on after its page was left shows in the app's header, with [`UploadsSign`](apps/hyperlocalise-web/src/packages/files/following-uploads/uploads-sign.tsx). A page says what happens to its files with `useFollowUpload`. One that went well leaves by itself, and one with a failed file stays until the person clears it.

  Never move a bar on a timer or pass an estimate as `total`. To get a real count, send the work in batches or have the server report progress. When the server saves each item on its own, sending about ten at a time is enough: see the issue and job bulk actions.
  Why: "is it stuck?" is the question a spinner cannot answer, and a bar that lies once is not believed again.
  Example: [`operation-progress.stories.tsx`](apps/hyperlocalise-web/src/components/ui/operation-progress.stories.tsx).
  <!-- 2026-12-22: "it's just a simple loading, can we have a pattern to show progress", then "i mean progress pattern for bulk or slow loading" -->

- **A page has one loading state, its own: its real title, buttons and filters, with `Skeleton` only where the data goes. Nothing on it moves when the data arrives.**
  When someone moves to a page inside the app, `loading.tsx` shows the page itself in that state ([`EarlyPage`](<apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/_components/early-page.tsx>)), not a drawing of some other page. Add a new top-level or project page there, with what each role may do from `pageAccess`. A page that needs more from the server than the role and the plan keeps the general skeleton.
  The wait starts before the click. [`OrgNavLink`](apps/hyperlocalise-web/src/components/app-shell/org-nav-link.tsx) loads a page, its code and its data once the pointer or the focus rests on a link for 60 ms, and so does a highlighted command in the command menu. Use it for every link to a workspace page. [`PageAhead`](<apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/_components/page-ahead.tsx>) finds out by itself what data a page asks for, and asks only for what the browser doesn't have. A page that asks for a lot, such as an automation with all its connections, loads only its code early: leave it out of `PAGES`.
  Leave the room that the data will take: a control shows without its count until the count is known, a list shows as many rows as last time ([`useLoadingRows`](apps/hyperlocalise-web/src/lib/primitives/last-visit/use-last-visit.ts)), and a section that only sometimes shows leaves the height it had on the last visit.
  Skeletons stay hidden for the first 200 ms of a page, so a page that is ready soon doesn't flash grey.
  Test: a `LoadsWithoutJumps` story with [`expectToLoadInPlace`](apps/hyperlocalise-web/src/lib/primitives/loads-in-place/loads-in-place.tsx), which fails when something moves by more than 2 px.
  Why: two or three skeletons after each other, each in another shape, feel slower than the wait itself, and people press the wrong thing when a page jumps.
  Example: [`projects-page-view.tsx`](apps/hyperlocalise-web/src/packages/projects/tracking-projects/projects-page-view.tsx).
  <!-- 2026-12-27: "the skeleton doesn't match the layout causing layout shift and we have too many skeleton", then chose "Build all three steps" -->
  <!-- 2026-12-31: "we want to the web to be more instant with harmonia, it's nearly there, but i feel like we need to do more preload?" -->

- **What loads is shown as grey shapes, never as words: no "Loading members…" on the screen, and no spinner where content will be. This holds for pages, panels, dialogs, menus and single values.** The words go to screen readers, as the `label` of the shape.

  | What loads | What to show |
  | --- | --- |
  | A list, a menu or a tree | [`LoadingRows`](apps/hyperlocalise-web/src/components/ui/loading-shapes.tsx), `loadingRows` on a `GroupedTable`, `CommandLoading` in a searchable list |
  | Text, such as a guide or a comment | `LoadingText` |
  | A form or a settings section | `LoadingFields` |
  | One value, such as a count or a name in a button | `LoadingValue` |
  | The page of one thing | A skeleton of that page, the same in `loading.tsx` and while its data loads: [`MemoryPageSkeleton`](apps/hyperlocalise-web/src/packages/memories/viewing-memories/memory-page-skeleton.tsx) |

  A spinner stays for a file or picture whose shape nobody knows yet, for newer data behind content that already shows, and inside a button. Work that someone started, such as an import or a check, names itself in words with `OperationProgress`.
  Lint: `hyperlocalise/no-loading-words`.
  Why: a page that says "Loading" next to one that shows its shape looks like two products, and a line of words jumps to a full list.
  Example: [`loading-shapes.stories.tsx`](apps/hyperlocalise-web/src/components/ui/loading-shapes.stories.tsx).
  <!-- 2026-12-28: "many screen/page loading is inconsistent, some say loading memory, some with correct behavior - skeleton" -->

- **The rainbow means an agent is working right now, and nothing else. Use [`AgentLoader`](apps/hyperlocalise-web/src/components/ui/agent-progress.tsx) as the row's icon and `AgentProgress` as its bar. Both stop the moment the agent finishes, fails, waits for someone or can no longer be reached.** The unicorn moves only when a real count arrives. In a list, give it to the first three rows at work and pass `unicorn={false}` to the rest.
  Why: one signal that only agents use can be read at a glance, and it stops meaning anything once other loading borrows it.
  Example: [`job-activity-view.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-activity-view.tsx).
  <!-- 2026-12-23: "can we have the loading a bit more fun - rainbow like and reflect unicorn spirit", then "i like the custom loader and progress bar, can you add that to our design system components" -->

- **The agent answers with small signs before it answers in words, and each sign has one meaning. Use [`MessageReaction`](apps/hyperlocalise-web/src/components/ui/message-reaction.tsx) for a mark on someone's message and [`AgentMessageHead`](apps/hyperlocalise-web/src/packages/ai/chatting-with-ai/agent-message-head.tsx) above the agent's reply.**

  | Mark | It says | Who decides |
  | --- | --- | --- |
  | 👀 | The server has started. It leaves when the reply begins | The app |
  | Flags | The agent took on these languages. More than four are three flags and a number | The app, from the job that was created |
  | ❤️ | The message was only thanks. There is no written reply | The agent |
  | 🎉 | Good news, such as a launch | The agent |

  A message has one mark, and a new one replaces the old. The agent never uses hand signs, which are rude in some countries, or an emoji that looks like one of our statuses, such as ✅. It never puts an emoji on a problem, a complaint, a failure or a question about cost. A mark that was there when the chat opened doesn't move.
  The unicorn that breathes while the agent works stays where it is and becomes the face above the reply. It hops once when a turn took longer than ten seconds. Words that say what the agent does fade ([`FadingLine`](apps/hyperlocalise-web/src/components/ui/fading-line.tsx)) and never scramble.
  Why: people see at a glance that the agent has understood them, and for translators the flags say it better than any emoji. A sign that only decorates would soon be ignored.
  Example: [`conversation-message-list.stories.tsx`](apps/hyperlocalise-web/src/packages/inbox/following-conversations/conversation-message-list.stories.tsx).
  <!-- 2026-12-27: "Review the design language of agent, and have a look at way to make it more lively- claude and cursor add emoji reactions to user messages", then chose "Only the agent's side" (HL-2594) -->

- **A page about one piece of work shows where it stands in a [`StatusPanel`](apps/hyperlocalise-web/src/components/ui/status-panel.tsx) beside the main content. The row's icon carries the only colour, and its text stays neutral. A row opens to its items only while someone needs to see them, such as a locale that failed. Each field has a small grey icon, so people can find one without reading them all; the same field has the same icon on every page. [Interaction](#interaction) says when a field also shows its name. Green means it went well, also when an agent did the work, as in the [status table](#surfaces). Amber (`needed`) means a person has to do something. When that person is the reader, the status also says “Needs you”.**
  Why: people come back to see what needs them, and a settled row that stays one line lets the open one stand out.
  Example: [`job-agent-status-panel.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-agent-status-panel.tsx), and [`content-editor-agent-context.tsx`](apps/hyperlocalise-web/src/packages/content-editor/describing-keys/agent-context.tsx) for one agent action inside a slim tool panel.
  <!-- 2026-12-23: "we want to have a design pattern for multiplayer and agents collaboration", then "the design accent, color cue and spacing" and "i like the mock"; 2026-12-24: the grey check for a finished agent became green, "work on all 5" -->

- **A bulk action that the browser sends in parts runs through [`useBulkRun`](apps/hyperlocalise-web/src/hooks/use-bulk-run.ts) and ends with one result in the bar people pressed it in, with [`useSelectionResult`](apps/hyperlocalise-web/src/components/ui/selection-result.tsx). One failed item does not stop the rest. Items that worked leave the selection; items that failed stay selected, and the bar says why, and offers "Try again" when trying again can work. A result without problems goes away by itself.**
  Why: people look at the bar when they press its button, and two messages, or a cleared selection, leave people to work out for themselves which items still need doing.
  Example: [`project-screenshots-page-content.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/screenshots/_components/project-screenshots-page-content.tsx).
  <!-- 2026-12-22: same request; 2026-12-24: the toast went, after "Use toast sparely" and "work on all 5" -->

- **Offer Stop when more than one request is left to send. It takes effect after the current request, and what is saved stays saved. While a run is going, disable the controls that would start another one or change the selection, do not let its dialog close, and keep its progress on screen even when nothing is selected.**
  Why: long runs started by mistake need a way out, and a closed dialog hides work that is still going on.
  Example: the delete dialog in [`tm-entry-explorer.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-entry-explorer.tsx).
  <!-- 2026-12-22: same request -->

## Marketing pages

- **Open with real people's words, each linked to where they said it. The evidence, such as a comparison table, comes after.** Quote word for word, in the language it was written in, and say who and when. The homepage is the exception: it opens with the product at work.
  Why: people recognise their own problem in someone else's words, and then want the proof.
  Example: [`compare-fall.tsx`](apps/hyperlocalise-web/src/components/marketing/compare/matrix/compare-fall.tsx).
  <!-- 2027-01-01: "matrix is good but voices is great as initial hook", then "Write both" -->
- **What a visitor types moves the way the page's own scene does.** On the compare pages a question falls into the table like the quotes before it. With reduced motion it is simply there.
  Why: the visitor joins the story instead of using a search box beside it.
  Example: [`ask-flight.ts`](apps/hyperlocalise-web/src/components/marketing/compare/matrix/ask-flight.ts).
  <!-- 2027-01-01: "we want user to have a ask box too for search, and same animations can apply to user search", then "Write both" -->

## Motion

Token values are in [`DESIGN-TOKENS.md`](apps/hyperlocalise-web/DESIGN-TOKENS.md#motion).

- **All motion follows the Emil skills in [`.agents/skills`](.agents/skills): use `animate` to build it and `review-animations` to check it.**
  Why: one source of judgement keeps motion consistent across components and feature code.
  <!-- 2026-12-23: "Use the emil skills for any animation and ui guidance", then "write all" -->
- **Actions started from the keyboard never animate: shortcuts, arrow keys and menus opened with a key show their result at once.** Pointer actions on the same component may animate.
  Why: keyboard actions repeat all day, and a transition makes each one feel slower.
  Example: `data-[modality=keyboard]:transition-none` in [`dropdown-menu.tsx`](apps/hyperlocalise-web/src/components/ui/dropdown-menu.tsx).
  <!-- 2026-12-23: proposed in the animation review, approved with "write all" -->
- **Product UI motion uses the duration tokens (`duration-enter`, `duration-exit`, `duration-feedback`, `duration-move`, `duration-progress`) with `ease-out-quint`, never `ease-in`.** DropdownMenu (100ms) and Tooltip (125ms) stay faster on purpose. A menu that a right-click opens at the pointer shows at once, with its submenus, and only fades away: the computer's own menus do the same, and people open them all day. Marketing pages may run longer.
  Why: shared timing makes the app feel like one product, and `ease-in` starts slowly just when the user is watching.
  Lint: `hyperlocalise/motion-tokens`, which also stops loaders made by hand.
  <!-- 2026-12-23: proposed in the animation review, approved with "write all"; 2026-12-28: the menu at the pointer, approved with "Write all" -->
- **Reduced motion removes movement and keeps a fade. Never remove all feedback.** Loading uses `Spinner`, which fades in place. Scripted scrolls use `preferredScrollBehavior()`.
  Why: a frozen spinner looks stuck, and a fade still shows that something changed.
  Lint: `hyperlocalise/motion-tokens` for smooth scrolling.
  Example: [`spinner.tsx`](apps/hyperlocalise-web/src/components/ui/spinner.tsx) and [`scroll-behavior.ts`](apps/hyperlocalise-web/src/lib/primitives/scroll-behavior.ts).
  <!-- 2026-12-23: proposed in the animation review, approved with "write all" -->
- **Moving to another page fades the page area once, and a loading skeleton fades out over the page that replaces it. The header, rail and footer stay still, and pages never slide.** Filters, query-string tabs, refreshed data and the content editor change at once. `AppShellClient` and `loading.tsx` do this already, so a page adds nothing.
  Why: people switch pages all day. A short fade softens the jump, and a slide would make each switch feel slower.
  Example: [`page-transition.tsx`](apps/hyperlocalise-web/src/components/app-shell/page-transition.tsx). What floats over pages, such as the chat dock, needs the `above-view-transitions` class.
- **Between a project's Files page and the content editor, the list of files travels to its place on the other page, while the rest fades in. Use [`moveWithFilesList`](apps/hyperlocalise-web/src/components/app-shell/files-and-editor-transition.tsx), or `FilesPageLink` for a link.** This is the one move between pages where something travels. From the keyboard, and with the browser's Back button, the page changes at once.
  Why: the files panel is the list people just clicked in. Seeing it move there says where they are and how to get back.
  Example: the Opens In The Editor story in [`project-files-page-content.stories.tsx`](apps/hyperlocalise-web/src/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-page-content.stories.tsx).
  <!-- 2026-12-28: "better color and transition when open from file -> content editor" -->
- **Parts that collapse follow the width itself, frame by frame, with no timed animation of their own. A chip that comes back may fade in, but never on page load.** Use container queries and `cqi` widths, not measuring in JavaScript. `Table` sets `data-reflowing` while its width moves, so a fade starts with `in-data-reflowing:starting:opacity-0`.
  Why: the list moves as one piece with the menu and never lags behind it.
  Example: [`chip-stack.tsx`](apps/hyperlocalise-web/src/components/ui/chip-stack.tsx).
  <!-- 2026-12-28: "learn from Linear with its animation to collapse and show more info in a responsive way", then "write all" -->
- **Expandable sections always glide open and closed, except when opened from the keyboard. Use `Collapsible` or `Accordion`, which do both and put `className` on an element inside the panel, so padding never makes it jump.**
  Why: a section that pops open makes the content below it jump. Padding on the panel is part of its measured height, so it snaps at both ends.
  Example: [`collapsible.tsx`](apps/hyperlocalise-web/src/components/ui/collapsible.tsx).
  <!-- 2026-12-23: proposed in the animation review, approved with "write all" -->
