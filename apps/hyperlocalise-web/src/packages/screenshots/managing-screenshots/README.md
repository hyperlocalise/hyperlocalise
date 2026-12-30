# Managing screenshots

A project's Screenshots page: images, HTML previews and videos in one gallery, with search, filters,
one upload and the details of each item beside it.

- `screenshots-page.tsx`: `ScreenshotsPage`, the whole page with its dialogs
- `gallery-card.tsx`: `GalleryCard`, one item. `gallery-item-menu.tsx`: what people can do with it
- `gallery-panel.tsx`: `GalleryPanel`, the details, with sizes, themes and languages of a screen
- `gallery-figures.tsx`: `GalleryFigures`, how many strings have a picture and what needs work
- `upload-dialog.tsx` and `upload-queue.tsx`: adding files, and how far each one is
- `screenshots-view-format.ts`: how the filters are kept in a saved view

```tsx
<ScreenshotsPage
  items={items}
  total={total}
  query={query}
  onQueryChange={changeQuery}
  renderPanel={(item, open) => <ItemDetails item={item} open={open} />}
  {...rest}
/>
```

The app loads the page and each item's details, uploads files and runs what a person starts for many
items. It passes the branch picker and saved views as elements.
