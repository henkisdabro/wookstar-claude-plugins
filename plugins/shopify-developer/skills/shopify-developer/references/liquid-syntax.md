# Liquid Syntax Reference

## Tag Categories

### Control Flow Tags

#### if/elsif/else/endif

```liquid
{% if product.available %}
  <button>Add to Cart</button>
{% elsif product.tags contains 'coming-soon' %}
  <p>Coming Soon</p>
{% else %}
  <p>Sold Out</p>
{% endif %}
```

**Operators:**
- `==` - equals
- `!=` - not equals
- `>` - greater than
- `<` - less than
- `>=` - greater than or equal
- `<=` - less than or equal
- `contains` - substring or array contains
- `and` - logical AND
- `or` - logical OR

**Examples:**
```liquid
{% # Prices are in the currency's minor unit: 10000 is $100.00 %}
{% if product.price > 10000 and product.available %}
  Premium item in stock
{% endif %}

{% if product.tags contains 'sale' or product.type == 'clearance' %}
  On sale!
{% endif %}
```

#### unless

Negated if statement:

```liquid
{% unless customer.name == blank %}
  Hello, {{ customer.name }}
{% endunless %}

{% # Equivalent to: %}
{% if customer.name != blank %}
  Hello, {{ customer.name }}
{% endif %}
```

#### case/when

Switch-case statement:

```liquid
{% case product.type %}
  {% when 'shoes' %}
    <icon>👟</icon>
  {% when 'boots' %}
    <icon>👢</icon>
  {% when 'sneakers' %}
    <icon>👟</icon>
  {% else %}
    <icon>📦</icon>
{% endcase %}
```

### Iteration Tags

#### for loop

```liquid
{% for product in collection.products %}
  {{ product.title }}
{% endfor %}
```

A `for` loop stops after 50 iterations, with no error. Use [`paginate`](#paginate) for any array that can be longer.

**Modifiers:**

`limit` shortens the loop, not the data fetched: `collection.products` still loads up to 50 products. To load fewer, paginate - see section 5 of [performance.md](performance.md).

```liquid
{% # Limit to first 5 %}
{% for product in collection.products limit: 5 %}
  {{ product.title }}
{% endfor %}

{% # Skip first 10 %}
{% for product in collection.products offset: 10 %}
  {{ product.title }}
{% endfor %}

{% # Reverse order %}
{% for product in collection.products reversed %}
  {{ product.title }}
{% endfor %}

{% # Combine modifiers %}
{% for product in collection.products limit: 5 offset: 10 %}
  {% # Items 11-15 %}
{% endfor %}
```

**forloop object (available inside loops):**

```liquid
{% for item in array %}
  {{ forloop.index }}        {% # 1-based: 1, 2, 3, ... %}
  {{ forloop.index0 }}       {% # 0-based: 0, 1, 2, ... %}
  {{ forloop.rindex }}       {% # Reverse 1-based: 3, 2, 1 %}
  {{ forloop.rindex0 }}      {% # Reverse 0-based: 2, 1, 0 %}
  {{ forloop.first }}        {% # true on first iteration %}
  {{ forloop.last }}         {% # true on last iteration %}
  {{ forloop.length }}       {% # Total number of items %}
{% endfor %}
```

**Example usage:**

```liquid
{% for product in collection.products %}
  {% if forloop.first %}
    <h2>Featured Product</h2>
  {% endif %}

  <div class="product-{{ forloop.index }}">
    {{ product.title }}
  </div>

  {% if forloop.index == 3 %}
    <hr> {% # Divider after 3rd item %}
  {% endif %}

  {% if forloop.last %}
    <p>Showing {{ forloop.length }} of {{ collection.products_count }} products</p>
  {% endif %}
{% endfor %}
```

#### break and continue

```liquid
{% for product in collection.products %}
  {% if product.handle == 'target' %}
    {% break %}  {% # Exit loop entirely %}
  {% endif %}

  {% if product.available == false %}
    {% continue %}  {% # Skip to next iteration %}
  {% endif %}

  {{ product.title }}
{% endfor %}
```

#### tablerow

Creates HTML table rows. The tag outputs only `<tr>` and `<td>`, so wrap it in a `<table>`:

```liquid
<table>
  {% tablerow product in collection.products cols: 3 %}
    {{ product.title }}
  {% endtablerow %}
</table>

{% # Output: %}
<table>
  <tr class="row1">
    <td class="col1">Product 1</td>
    <td class="col2">Product 2</td>
    <td class="col3">Product 3</td>
  </tr>
  <tr class="row2">
    <td class="col1">Product 4</td>
    ...
  </tr>
</table>
```

**tablerowloop object:**

```liquid
<table>
  {% tablerow product in collection.products cols: 3 limit: 12 %}
    {{ tablerowloop.col }}         {% # Current column (1-based) %}
    {{ tablerowloop.col0 }}        {% # Current column (0-based) %}
    {{ tablerowloop.row }}         {% # Current row (1-based) %}
    {{ tablerowloop.index }}       {% # Item index (1-based) %}
    {{ tablerowloop.first }}       {% # true on first item %}
    {{ tablerowloop.last }}        {% # true on last item %}
    {{ tablerowloop.col_first }}   {% # true on first column %}
    {{ tablerowloop.col_last }}    {% # true on last column %}
  {% endtablerow %}
</table>
```

#### paginate

Needed for any array of more than 50 items, because a `for` loop stops there. Loop over the same array you paginate:

```liquid
{% paginate collection.products by 12 %}

  {% for product in collection.products %}
    {% render 'product-card', product: product %}
  {% endfor %}

  {% # Pagination controls %}
  {% if paginate.pages > 1 %}
    {{ paginate | default_pagination }}
  {% endif %}

{% endpaginate %}
```

**paginate object:**

```liquid
{{ paginate.current_page }}      {% # Current page number %}
{{ paginate.pages }}              {% # Total pages %}
{{ paginate.items }}              {% # Total items %}
{{ paginate.page_size }}          {% # Items per page %}

{{ paginate.previous.url }}       {% # Previous page URL (if exists) %}
{{ paginate.previous.title }}     {% # Previous page title %}
{{ paginate.previous.is_link }}   {% # Boolean %}

{{ paginate.next.url }}           {% # Next page URL (if exists) %}
{{ paginate.next.title }}         {% # Next page title %}
{{ paginate.next.is_link }}       {% # Boolean %}

{{ paginate.parts }}              {% # Array of page links %}
```

**Custom pagination:**

```liquid
{% paginate collection.products by 20 %}

  <div class="pagination">
    {% if paginate.previous %}
      <a href="{{ paginate.previous.url }}">← Previous</a>
    {% endif %}

    {% for part in paginate.parts %}
      {% if part.is_link %}
        <a href="{{ part.url }}">{{ part.title }}</a>
      {% else %}
        <span class="current">{{ part.title }}</span>
      {% endif %}
    {% endfor %}

    {% if paginate.next %}
      <a href="{{ paginate.next.url }}">Next →</a>
    {% endif %}
  </div>

{% endpaginate %}
```

### Variable Assignment

#### assign

Single-line variable assignment:

```liquid
{% assign sale_price = product.price | times: 0.8 %}
{% assign is_available = product.available %}
{% assign product_count = collection.products_count %}
{% assign full_name = customer.first_name | append: ' ' | append: customer.last_name %}
```

#### capture

Multi-line content capture:

```liquid
{% capture product_title %}
  {{ collection.title }} - {{ product.title }}
{% endcapture %}

{{ product_title }}  {% # "Summer Sale - Blue T-Shirt" %}

{% capture greeting %}
  <h1>Welcome, {{ customer.name }}!</h1>
  <p>You have {{ customer.orders_count }} orders.</p>
{% endcapture %}

{{ greeting }}
```

#### liquid (multi-statement)

Cleaner syntax for multiple statements:

```liquid
{% liquid
  # Shopify has no on-sale property: compare the two prices
  if product.compare_at_price > product.price
    assign status = 'SALE'
  else
    assign status = 'REGULAR'
  endif

  echo status
%}
```

### Template Inclusion

#### render

Isolated scope (preferred method):

```liquid
{% # Basic usage %}
{% render 'product-card', product: product %}

{% # Multiple parameters %}
{% render 'product-card',
  product: product,
  show_price: true,
  show_vendor: false,
  css_class: 'featured'
%}

{% # Render for each item %}
{% render 'product-card' for collection.products as product %}

{% # Pass arrays %}
{% render 'gallery', images: product.images %}
```

**Inside product-card.liquid:**

```liquid
{% # Only has access to passed parameters %}
<div class="product {% if css_class %}{{ css_class }}{% endif %}">
  <h3>{{ product.title }}</h3>

  {% if show_price %}
    <p>{{ product.price | money }}</p>
  {% endif %}

  {% if show_vendor %}
    <p>{{ product.vendor }}</p>
  {% endif %}
</div>
```

#### include

Shared scope (legacy, avoid in new code):

```liquid
{% include 'product-details' %}

{% # Can access all parent template variables %}
{% # Harder to debug and reason about %}
```

#### section

Load dynamic sections:

```liquid
{% section 'featured-product' %}
{% section 'newsletter-signup' %}
```

### Utility Tags

#### comment

Multi-line comments:

```liquid
{% comment %}
  This entire block is ignored
  by the Liquid renderer.
  Use for documentation.
{% endcomment %}

{% # Single-line comment %}
```

`{# ... #}` is Jinja/Twig syntax, not Liquid: it prints on the page, and any Liquid inside it still runs. Use `{% comment %}` when the text itself contains Liquid tags.

#### echo

Output shorthand (alternative to `{{ }}`):

```liquid
{% echo product.title %}
{% comment %}Equivalent to: {{ product.title }}{% endcomment %}
```

#### raw

Output Liquid code without processing:

```liquid
{% raw %}
  {{ This will be output as-is }}
  {% Liquid tags won't be processed %}
{% endraw %}
```

Useful for documentation or code examples.

## Whitespace Control

Strip whitespace using hyphens:

```liquid
{%- if condition -%}
  Content (whitespace stripped on both sides)
{%- endif -%}

{{ "hello" -}}world
{% # Output: helloworld (no space) %}

{{- product.title }}
{% # Strips whitespace before output %}

{{ product.title -}}
{% # Strips whitespace after output %}
```

**Example:**

```liquid
{% # Without whitespace control: %}
{% for item in array %}
  {{ item }}
{% endfor %}

{% # Output has newlines and indentation %}

{% # With whitespace control: %}
{%- for item in array -%}
  {{ item }}
{%- endfor -%}

{% # Output is compact %}
```

## Operator Precedence

**Order of evaluation (right-to-left):**

```liquid
{% if true or false and false %}
  {% # Evaluates as: true or (false and false) = true %}
{% endif %}
```

**IMPORTANT:** No parentheses support in Liquid. Break complex conditions into variables:

```liquid
{% # ❌ DOESN'T WORK: %}
{% if (x > 5 and y < 10) or z == 0 %}

{% # ✅ WORKS: %}
{% assign condition1 = false %}
{% if x > 5 and y < 10 %}
  {% assign condition1 = true %}
{% endif %}

{% if condition1 or z == 0 %}
  {% # Logic here %}
{% endif %}
```

## Performance

Loop and render cost (caching repeated lookups, fetching less, nested loops, `render` over `include`): see section 5 of [performance.md](performance.md).

## Common Gotchas

1. **No parentheses in conditions** - Use variables instead
2. **Right-to-left evaluation** - Be careful with operator precedence
3. **String concatenation** - Use `append` filter or `capture` tag
4. **Array/object mutation** - Not possible; create new variables
5. **Integer division** - `{{ 5 | divided_by: 2 }}` returns `2`, not `2.5`
6. **Truthy/falsy values:**
   - `false` and `nil` are falsy
   - Everything else (including `0`, `""`, `[]`) is truthy

## LiquidDoc

Document snippet parameters with structured comments (available since 2024):

### Basic usage

```liquid
{% doc %}
  @param {string} title - The product title to display
  @param {number} price - Price in cents
  @param {string} [vendor] - Vendor name, shown when passed (optional)
  @example
    {% render 'product-card', title: product.title, price: product.price %}
{% enddoc %}

<div class="product-card">
  <h3>{{ title }}</h3>
  <p>{{ price | money }}</p>
  {% if vendor %}
    <span>{{ vendor }}</span>
  {% endif %}
</div>
```

### Supported types

Types are lower case; Theme Check rejects `{String}`.

- `{string}` - text values
- `{number}` - numeric values
- `{boolean}` - true/false
- `{object}` - anything that is not a primitive
- `{product}`, `{image}`, `{collection}` and other Liquid object names, unless the object is only available globally
- Any of these with `[]` for an array, such as `{product[]}`

### Optional parameters

Wrap the parameter name in square brackets. There is no syntax for a default value: set it in the snippet.

```liquid
{% doc %}
  @param {string} heading - Section heading
  @param {string} [subheading] - Optional subheading
  @param {number} [max_items] - Items to show (default: 5)
{% enddoc %}

{% assign max_items = max_items | default: 5 %}
<h2>{{ heading }}</h2>
<p>{{ subheading }}</p>
{% for product in collection.products limit: max_items %}
  {{ product.title }}
{% endfor %}
```

### Benefits

- Code editors with Shopify's Liquid support show parameter hints and autocomplete for `render` tags
- Self-documenting code for team collaboration
- Theme Check validates parameter usage

## Debugging

For a blank output, an unknown filter or a variable missing inside a snippet, see [debugging.md](debugging.md).
