# Working with the page: pitfalls

Each line is the wrong move, then the right one. Copy the three code blocks as they stand. **(observed)** marks browser, framework or Tampermonkey behaviour that no vendor page states.

## Waiting for elements

- `setTimeout` or a polling loop until the element is there -> `waitForElement` below: it checks first, then watches, and gives up after the timeout.
- Observing `document.body` at `@run-at document-start` -> it can still be `null`. Observe `document.documentElement`.
- Waiting only for `DOMContentLoaded` on a page that builds itself with JavaScript -> the element arrives later. Wait for the element.
- A selector for a class or attribute that is set later (`.loaded`) -> the function sees added elements only. Add `attributes: true` to its `observe` options.
- No handler for the timeout -> `catch` it, so one missing element does not stop the rest of the script.

```javascript
function waitForElement(selector, timeout = 10000) {
    return new Promise((resolve, reject) => {
        const existing = document.querySelector(selector);
        if (existing) return resolve(existing);

        const observer = new MutationObserver(() => {
            const element = document.querySelector(selector);
            if (!element) return;
            observer.disconnect();
            clearTimeout(timer);
            resolve(element);
        });
        const timer = setTimeout(() => {
            observer.disconnect();
            reject(new Error(`Timeout waiting for ${selector}`));
        }, timeout);
        observer.observe(document.documentElement, { childList: true, subtree: true });
    });
}
```

## URL changes in single-page apps

- Relying on `@match` for a route inside the app -> the script is injected on page load only. Match the whole site and check the path in the handler.
- `popstate` alone -> it misses `history.pushState`, which is how these apps navigate.
- Patching `history.pushState` -> from a sandbox that is isolated from the page, the patch changes the script's own copy and never fires **(observed)**. Use `urlchange`, and compare the address on a timer where that is missing.
- Acting as soon as the address changes -> the old route's elements can still be there, so `waitForElement` may return one of them **(observed)**. Wait for something only the new route has.
- Adding the same panel or listener on every route -> look for your own element's `id` first.

```javascript
// @grant window.onurlchange

let currentUrl = '';
function handleUrl(url) {
    if (url === currentUrl) return;
    currentUrl = url;
    onPageChange(new URL(url)); // your code: check url.pathname here
}

handleUrl(location.href); // the first page
if (window.onurlchange === null) { // null means supported and granted
    window.addEventListener('urlchange', (info) => handleUrl(info.url));
} else {
    setInterval(() => handleUrl(location.href), 500);
}
```

## Watching for new content

- Testing only the added nodes against a selector -> matches often arrive inside a wrapper. Test the node and `node.querySelectorAll(...)`, and skip text nodes (`nodeType !== Node.ELEMENT_NODE`).
- Handling an element twice when it is moved or added again -> keep a `WeakSet` of the ones done.
- Observing all of `document.body` with `subtree` when one container will do -> observe the container. Disconnecting and debouncing: Pitfalls 7 and 8 in [common-pitfalls.md](common-pitfalls.md).

## Changing the page

- `innerHTML` or `insertAdjacentHTML` with a string -> refused where the site enforces Trusted Types, such as YouTube **(observed)**. Build nodes with `createElement` and `textContent` ([debugging.md](debugging.md), "TrustedHTML").
- Replacing text through `body.innerHTML` -> it destroys the page's listeners. Walk the text nodes with `document.createTreeWalker(root, NodeFilter.SHOW_TEXT)`, collect them first, then change `nodeValue`.
- `replace(new RegExp(find, 'g'), text)` with plain text -> characters such as `.` and `$` get a special meaning. Use `replaceAll(find, () => text)`.
- Removing elements a framework manages -> it may put them back or throw. Hide them with CSS and `!important`.

## Filling forms

- `field.value = x` on a React form -> React ignores it **(observed)**. Call the prototype's setter, then send the events, as below.
- The same for a checkbox or radio button -> call `field.click()` when its `checked` state differs.
- Setting `value` on a rich text editor (`contenteditable`) -> it has none. Focus it and send the text as the editor expects; test on the real site.

```javascript
function fillField(field, value) {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')?.set;
    if (setter) setter.call(field, value);
    else field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
}
```

## Keyboard shortcuts

- `e.key === 'd'` with Alt -> on a Mac, Option+D gives `∂`. Compare `e.code === 'KeyD'`. `code` is the key's position, so for shortcuts without Alt use `e.key`, which follows the user's layout.
- `e.key === 's'` with Shift held -> it is `'S'`. Lower-case it first.
- Firing while the user types -> take `const el = e.composedPath()[0]`, which also sees into open shadow roots, and return early if `el.closest?.('input, textarea, select') || el.isContentEditable`.
- A shortcut the page also uses -> listen with `{ capture: true }`, then `preventDefault()` and `stopPropagation()`.

## Reading data

- `querySelectorAll('th')` as a table's headings -> it also picks up row headings. Use `table.tHead?.rows[0]`, or a first row made only of `th`, leave that row out of the data, and read cells through `row.cells`.
- `!link.href.includes(location.hostname)` for external links -> it also matches the name inside a path. Compare `link.hostname !== location.hostname`.

Docs: [urlchange](https://www.tampermonkey.net/documentation.php?q=window), [@run-at](https://www.tampermonkey.net/documentation.php?q=run_at), [MutationObserver](https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver), [KeyboardEvent.code](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code).
