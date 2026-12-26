# Liquid pitfalls

Each line is the wrong move, then the right one. Look up a tag, filter or object on its own page: `https://shopify.dev/docs/api/liquid/tags/<name>`, `.../filters/<name>` or `.../objects/<name>`, with `.md` on the end for plain text. **(observed)** marks points Shopify's documentation does not state.

## Comments and parsing

- `{# note #}` -> that is Jinja. Liquid prints it on the page and still runs any Liquid inside it **(observed)**. Write `{% # note %}`, with a `#` on every line of a multi-line one, or `{% comment %}...{% endcomment %}` when the text itself holds Liquid tags.
- Liquid the old parser let through -> since 2026-01-13 parsing is strict on every theme. A filter works only in `{{ }}`, `assign` and `echo`; `and`/`or` only in `if`, `elsif` and `unless`. So `{% if i | modulo: 2 == 0 %}`, `{% assign x = a or b %}`, `{% when 'x' and y %}` and `{% render 'card', alt: image.alt | escape %}` all fail: `assign` the filtered value first, and branch with `if`.
- A comparison as a `render` argument (`skip: forloop.index > 1`) -> `assign` a flag to `false`, set it to `true` inside an `if`, then pass the flag.
- `{% block %}` and `{% partial %}` in a live theme -> developer preview since 2026-07. Use them only on a development store with that preview enabled.

## Conditions

- Reading `a and b or c` left to right, or adding parentheses -> operators run right to left and parentheses are invalid. Nest `if` tags or set a flag variable.
- `{% if section.settings.title %}` to test for text -> only `nil` and `false` are falsy; `""`, `0` and an empty array are truthy. Compare with `!= blank`. For a handle lookup, use `{% unless pages.about == empty %}`.
- `contains` to find an object in an array of objects -> it matches strings only. Use `has: 'id', target.id` for a yes or no, `find` with the same arguments for the object.
- `product.on_sale`, `product.coming_soon` -> neither exists. Compare `compare_at_price > price` on the one variant whose price you show: on `product`, each is the lowest across all variants and can come from different ones. Use a tag or metafield for custom states.

## Loops and pagination

- A `for` loop over a long array -> it stops at 50 iterations. Wrap it in `paginate` and loop over the same array you paginate (`collection.products`, never `paginate.collection.products`). Only the arrays listed on the `paginate` page can be paginated.
- A fixed row of products -> `{% for product in collection.products limit: 4 %}` alone. For `collection.products` and `collections`, `limit` also cuts what is fetched, and a `paginate` block would change the row's contents on `?page=2`. (Shopify's [performance page](https://shopify.dev/docs/storefronts/themes/best-practices/performance/limit-product-queries-with-pagination) says this; its `paginate` tag page still says `limit` never cuts the fetch.)
- A short list from another array (`blog.articles`, `search.results`, `product.variants`, `pages`, `customer.orders`) -> `limit` cuts only the iterations there. Use `paginate ... by 4` with `limit: 4` to cut the fetch, on pages where nothing else uses `?page=`.
- `paginate ... by 250` for products -> stay at 50 or below. The tag accepts 250, but the `collection.products` page and Theme Check both say 50. No array pages past item 25,000.
- `collection.products.size` as the product count -> it counts loaded products. Use `products_count` (all pages, filters applied) or `all_products_count` (filters ignored).
- `{% tablerow %}` on its own -> it prints only `<tr>` and `<td>`; add the `<table>`. Its loop object is `tablerowloop`.

## Filters

- Filters from other dialects - `limit`, `offset`, `flatten`, `format_money` -> none exist in Shopify Liquid. Use the `for` tag's `limit:` and `offset:`, or the `slice` filter for part of an array; format prices with `money`.
- `image_url` with no size -> error. Give it a `width` or `height`, 5760 at most, and pipe it into `image_tag`.
- `"text" | reverse` -> arrays only: `split: ""`, `reverse`, `join: ""`.
- `5 | divided_by: 2` for 2.5 -> an integer divisor rounds down. Divide by `2.0`.
- `truncate: 10` expecting ten characters plus dots -> the ellipsis counts towards the length.
- `sort: "title"` for shoppers -> case-sensitive. Use `sort_natural`.
- `"{{ value | json }}"` in a script -> `json` already adds any quotes and escaping. Write `{{ value | json }}` bare.
- `default` on a true/false value -> it replaces `false` too. Add `allow_false: true`.

## Objects

- Treating prices as dollars -> they are integers in the currency's subunit, so 10000 is $100.00. JPY and KRW are multiplied by 100 as well. Always output through a money filter.
- Properties models invent, or copy from the APIs -> use these instead:

  | Not in Liquid | Use |
  |---|---|
  | `request.query_string`, `request.path_with_query` | `request.path`; read the query string in JavaScript |
  | `request.canonical_url` | the global `canonical_url` |
  | `shop.checkout.*_policy_url` | `shop.privacy_policy.url`, `shop.refund_policy.url`, `shop.terms_of_service.url` |
  | `variant.product_id` | `variant.product.id` |
  | `item.product_title`, `item.variant_title` | `item.product.title`, `item.variant.title` |
  | `order.line_items_count`, `order.shipping_method` | `order.item_count`, the `order.shipping_methods` array |
  | `customer.email_marketing_consent` | `customer.accepts_marketing` |
  | `product.updated_at`, `product.discount_percent`, `section.blocks_by_type`, `order.updated_at` | nothing: leave out or work it out |

- `line_item.price`, `line_item.line_price`, `cart.discounts` -> deprecated. Use `final_price`, `final_line_price` and `cart.discount_applications`.
- `all_products['handle']` across a page -> 20 unique handles at most. Use a collection or a `product` setting.
- Looping over `product.variants` to build an option picker -> it returns 250 at most of a possible 2,048, and is slow. Use `product.options_with_values`, whose values carry `available` and `selected`.
- `variant.inventory_quantity` as stock -> when inventory is untracked it is the number sold. Check `inventory_management` first; use `available` for the buy button.

## Metafields and metaobjects

- Printing `product.metafields.custom.key` -> that is the metafield object. Add `.value`. `metafield_tag` writes the HTML for you, but takes few list types; loop over `.value` for the others.
- A key named `size`, `first` or `last` in dot notation -> read as a filter. Use `metafields.custom["size"]`.
- `.value.size` on a list of references -> use `.value.count`; `size` is for lists of plain values.
- `shop.metaobjects`, or `.fields` on an entry -> use the global `metaobjects.<type>['<handle>']` or `metaobjects.<type>.values`; fields sit directly on the entry (`entry.author.value`). Lookups by handle stop at 20 per page.

## Snippets and LiquidDoc

- Expecting a snippet to see variables the caller made -> `render` isolates them; pass each one. Global objects, the template's own object and `section` still work.
- `@param {String}`, or a default value in `{% doc %}` -> types are lower case (`{string}`, `{product}`, `{product[]}`), `[name]` marks an optional parameter, and defaults go in the snippet with the `default` filter. The tag only documents: it checks nothing at run time.
