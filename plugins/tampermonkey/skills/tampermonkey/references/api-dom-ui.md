# Styles, elements and page objects: pitfalls

Each line is the wrong move, then the right one. **(observed)** marks browser, framework or Tampermonkey behaviour that no vendor page states.

## GM_addStyle and GM_addElement

- Removing or rewriting CSS rules to switch a style off -> `GM_addStyle` returns the `<style>` element. Keep it and call `.remove()`, or set `.disabled`.
- `GM_addStyle` for something inside a shadow root -> it styles the document only. Use `GM_addElement(shadowRoot, 'style', { textContent: css })`.
- `document.createElement('script')` on a site with a CSP -> `GM_addElement('script', { textContent })`, or `{ src }`. Which sandbox gets past what: [sandbox-modes.md](sandbox-modes.md), CSP section.
- Leaving out the parent for a visible element -> it lands in `head` or `body`. Pass the parent first: `GM_addElement(parent, 'img', { src })`.
- `onclick` or `className` among the attributes -> pass HTML attribute names, not element properties; `textContent` is the exception **(observed)**. Use `class`, and add listeners to the element it returns.
- Using the result unchecked -> it is `null` on an error.

## Your own panel or button

- Page CSS changing your panel, or yours changing the page -> put the panel in a shadow root (`host.attachShadow({ mode: 'open' })`) and its styles inside it.
- Building it from an HTML string -> see "Changing the page" in [patterns.md](patterns.md).
- Appending to `document.body` at `document-start` -> wait for the body.
- One panel per iframe -> add `@noframes`.
- A panel as the only way to the settings -> add `GM_registerMenuCommand`, which works when the page hides or breaks the panel.

## Page objects and frameworks

When to use `unsafeWindow`: Pitfall 6 in [common-pitfalls.md](common-pitfalls.md). Use it for the page's own variables and functions; reach elements through `document`.

- Waiting for `unsafeWindow.React` -> bundled sites never set it, so the wait never ends **(observed)**. Work from the DOM.
- Reading framework internals to get data -> they are private and change between versions. Try the page's own requests or embedded JSON first. If nothing else works **(all observed)**:

  | Framework | Property on the element |
  |---|---|
  | React 17 and later | a key starting `__reactFiber$` (`__reactInternalInstance$` before 17) |
  | Vue 3 | `__vue_app__`, only on the element the app is mounted on |
  | Vue 2 | `__vue__` |
  | AngularJS | `unsafeWindow.angular.element(el).scope()`, `undefined` when the site turned debug data off |

- Looking for those keys from an isolated sandbox -> properties the page adds to elements are invisible there. Run in page context: `@sandbox raw` or `@grant none`.
- Writing to that state -> the page may overwrite it or break. Drive the interface instead: click, or fill the field with `fillField` from [patterns.md](patterns.md).

Docs: [GM_addElement](https://www.tampermonkey.net/documentation.php?q=GM_addElement), [GM_addStyle](https://www.tampermonkey.net/documentation.php?q=GM_addStyle), [unsafeWindow](https://www.tampermonkey.net/documentation.php?q=unsafeWindow), [shadow DOM](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_shadow_DOM).
