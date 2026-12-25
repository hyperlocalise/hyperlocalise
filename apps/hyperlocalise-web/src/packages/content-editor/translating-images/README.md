# Translating images

An image file in every language, side by side.

- `image-gallery.tsx`: the original and a card for each language.
- `locale-image-card.tsx`: one language's image, with making it, changing it with AI and replacing an
  approved one.
- `image-generation-controller.ts` and `image-generation-store.ts`: the images being made. The app keeps
  them, so that they go on while the gallery is closed.

The app loads each image, sends the requests and says when the AI credit has run out.
