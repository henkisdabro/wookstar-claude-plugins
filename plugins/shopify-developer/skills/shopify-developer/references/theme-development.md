# Theme development pitfalls

Each line is the wrong move, then the right one. Schemas, attributes and full examples are on Shopify's pages, linked from [vendor-docs.md](vendor-docs.md).

## Files and templates

- Starting from Dawn -> `shopify theme init` clones the Skeleton theme, a minimal start. Read Horizon for current patterns.
- A subfolder in `assets/`, such as `assets/fonts/` -> only `templates/` has subfolders (`customers/`, `metaobject/`). Put font files directly in `assets/`.
- `templates/customers/*.liquid` in a new theme -> deprecated. Put the `<shopify-account>` component in the header. Before removing them from an existing store's theme, tell the user: publishing without them moves the store to the new customer accounts.
- `product.json` beside `product.liquid` -> a template exists as one or the other.
- A JSON template that lists a section the theme lacks -> error. It holds 25 sections at most, with 50 blocks each.

## Layout

- Stylesheets, font preloads or the import map below `{{ content_for_header }}` -> put what the first paint needs above it. On most pages Shopify sends everything above that tag to the browser while the sections still render.
- Moving a script above it that reads `Shopify.*` as the page parses -> the object does not exist yet there. Leave such scripts below, or take the value from Liquid (`{{ routes.root_url | json }}`).
- Wrapping, filtering, capturing or moving `{{ content_for_header }}` into a snippet -> turns streaming off for every page on that layout. Keep it a plain tag inside `<head>`.
- `{% section 'header' %}` and `{% section 'footer' %}` -> use section groups: `{% sections 'header-group' %}` with `sections/header-group.json`, and the same for the footer, so merchants can add and reorder. A static section cannot be moved or take app blocks.

## Sections and blocks

- Mixing block kinds in one section -> a section takes its own blocks or theme blocks, never both. For theme blocks (files in `blocks/`, reusable and nestable), put `{ "type": "@theme" }` in the schema's `blocks` and render them with `{% content_for 'blocks' %}`. Add `{ "type": "@app" }` to accept app blocks.
- A section or theme block that does not show in the picker -> it needs `presets`.
- Expecting a theme block to read variables from the section -> it sees only `block`, `section` and global objects. Only a static block (`{% content_for 'block', ... %}`) can be passed data.
- `{{ section.shopify_attributes }}` -> does not exist; Shopify wraps the section itself. Put `{{ block.shopify_attributes }}` on the outer element of each section block, and of a theme block only when its schema has `"tag": null`.
- `limit` on an `@app` block -> error.
- A schema `name` over 25 characters, or a repeated setting `id` -> error.

## Section CSS and JavaScript

- Liquid inside `{% stylesheet %}` or `{% javascript %}` -> not rendered. Pass values through data attributes or CSS custom properties in a `style` attribute. One of each tag per file.
- Treating `{% stylesheet %}` as scoped -> it is not. Prefix the class names.
- Using a class from one file's `{% stylesheet %}` in an unrelated file -> each page gets only the CSS of the files it renders. A parent may style the snippets it renders; other shared classes go in a stylesheet in `assets/`.
- Assuming `{% javascript %}` runs per instance, or shares variables -> it loads once per file, inside its own function. Loop over every matching element, and run again on `shopify:section:load` in the editor.

## Settings

- Input types that do not exist -> `boolean` (use `checkbox`), `media` (use `image_picker` or `video`), `date` (use `text`).
- `min`, `max` or `step` on `number` -> `range` only. A `range` needs a `default` and allows 101 steps at most.
- `default` on a picker -> `image_picker`, `product`, `collection`, `page`, `blog` and `article` do not accept one. `link_list` takes only `main-menu` or `footer`.
- A `richtext` default without a `<p>` or `<ul>` around it -> error.
- `placeholder` on a `text`, `textarea` or `number` setting in a section -> shows only in `settings_schema.json`. Use `info`.
- `all_products[section.settings.product]` -> legacy. A resource setting returns the object: read `section.settings.product.title`.
- `helvetica_n4` or `helvetica_n7` as a `font_picker` default -> deprecated, as are many licensed fonts. Take a handle from the current library, such as `assistant_n4`.
- Hand-made colour settings in a new theme -> Shopify recommends `color_palette` (since 2026-06, only in `settings_schema.json`); `color_scheme` still works.
- Script to hide settings that do not apply -> `"visible_if": "{{ block.settings.show_icon }}"` in the schema. It reads settings only, not page data, and a few setting types lack it.
