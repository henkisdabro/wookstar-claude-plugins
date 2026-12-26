# Storefront performance pitfalls

Each line is the wrong move, then the right one. Shopify keeps one page per practice, ranked by impact: <https://shopify.dev/docs/storefronts/themes/best-practices/performance>. Find the slow part first: Theme Inspector shows Liquid time, the browser's network panel the rest. On a streamed page a fast first byte does not mean fast Liquid.

## Images

- `loading: 'lazy'` on every image -> leave `loading` out. `image_tag` loads sections 1 to 3 eagerly and later ones lazily.
- `{% if section.index <= 3 %}` around the eager image -> `section.index` is `nil` in the editor, in static sections and in the Section Rendering API, so the main image takes the lazy branch there. Test the lazy case, `{% if section.index > 3 %}`, and let the rest load eagerly.
- The main visible image (LCP) as a CSS background, or behind a fade-in -> use `image_tag` with `fetchpriority: 'high'`, on that one image only, visible from the start.
- `<picture>` or `format:` to get WebP or AVIF -> the CDN picks the format. Keep `<picture>` for different mobile and desktop images.
- `image_tag` without `sizes` -> add it. The filter writes `srcset`, `width` and `height` for you.

## Preloads and CSS

- Preloading the render-blocking stylesheets and scripts in `<head>` -> Shopify already does. It sends 10 preload headers at most and image preloads come last, so extra ones push out the image that matters. Keep your own to one or two.
- Loading the whole stylesheet late (`rel="preload"` with `onload`) -> unstyled flash and layout shift. Load CSS for visible content normally, above `{{ content_for_header }}` ([theme-development.md](theme-development.md), Layout), and defer only what styles later sections.
- Many small stylesheets -> each one costs a style recalculation. Combine related ones.
- Google Fonts links -> host fonts on the Shopify CDN, or use system fonts.

## JavaScript

- `script_tag` for theme scripts -> it cannot add `defer`. Write `<script src="{{ 'theme.js' | asset_url }}" defer></script>`, and keep `async` for independent third-party scripts.
- A hard-coded asset address or home-made cache buster -> `asset_url` adds and updates `?v=`.
- Relying on Shopify to minify modern JavaScript -> it minifies CSS, and JavaScript only when that is valid ES5. Minify newer syntax before uploading.
- Rendering product or hero content in the browser -> render it in Liquid.
- Adding `es-module-shims` for import maps -> Shopify includes it.
- `getCLS`, `getLCP` or `onFID` from [`web-vitals`](https://github.com/GoogleChrome/web-vitals) -> removed in current versions. Use `onCLS`, `onLCP` and `onINP`.

## Liquid

- Nested loops over products and variants, or a metafield read inside one -> a common cause of slow Liquid. Read a value that is the same for every product once, before the loop; read one that differs per product at product level, not per variant.
- Snippets that render snippets inside a product loop -> each `render` has a fixed cost. Flatten to one level.
- Repeating a filter chain whose result does not change -> `assign` it once, before the loop.
- Choosing between `limit` and `paginate` -> [liquid.md](liquid.md), Loops and pagination.

Test streaming on the live theme: previews and the editor are not streamed.
