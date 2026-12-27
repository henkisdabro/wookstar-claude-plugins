# GM_cookie: pitfalls

Each line is the wrong move, then the right one. `GM_cookie.list`, `.set` and `.delete` take a callback; `GM.cookie.list`, `.set` and `.delete` return a promise. Grant the form you call. Tampermonkey's cookie page shows no `@grant` line; its `GM_audio` page grants the two forms separately. Every parameter is on [Tampermonkey's page](https://www.tampermonkey.net/documentation.php?q=GM_cookie).

- `GM_cookie` for a cookie the page's own script can read -> `document.cookie` is enough and needs no grant.
- Counting on `httpOnly` cookies, which most session cookies are -> only the BETA versions of Tampermonkey support them. Tell the user.
- A `url` the script does not match -> refused. It must be covered by `@match` or `@include`, and defaults to the current page.
- `(error, cookies) =>` in a `list` callback -> the order is `(cookies, error)`. `set` and `delete` pass only `error`.
- `sameSite: 'none'` -> the browser's value is `'no_restriction'`, and it needs `secure: true`. The others are `'lax'`, `'strict'` and `'unspecified'`. TypeScript needs a cast to pass `sameSite` to `set`.
- `expirationDate` in milliseconds, or as a `Date` -> seconds since 1970: `Math.floor(Date.now() / 1000) + 86400`.
- Leaving out `expirationDate` for a lasting cookie -> [Chrome](https://developer.chrome.com/docs/extensions/reference/api/cookies) makes it a session cookie, although Tampermonkey's page says it never expires. Always set a date.
- Passing `domain` for a host-only cookie -> it creates a second cookie beside the first **(observed)**. Leave `domain` out when `hostOnly` is true.
- `delete({ name, domain })` -> `delete` takes no `domain`. Pass the `url` the cookie belongs to. For a listed cookie that is `` `https://${cookie.domain.replace(/^\./, '')}${cookie.path}` ``: a domain can start with a dot.
- Missing partitioned cookies in `list` -> pass `partitionKey: {}` to get all of them. `delete` without a `partitionKey` removes the cookie from every partition.
- Changing a cookie by setting only its name and value -> the other attributes are lost. Copy them:

```javascript
// @grant GM.cookie

async function updateCookie(name, change, url = location.href) {
    // Several cookies can share a name on different paths or domains: narrow the filter if so
    const [cookie] = await GM.cookie.list({ url, name });
    if (!cookie) return;
    const { path, secure, httpOnly, sameSite, expirationDate, partitionKey, firstPartyDomain } = cookie;
    await GM.cookie.set({
        url, name, value: change(cookie.value), path, secure, httpOnly, sameSite, expirationDate,
        ...(cookie.hostOnly ? {} : { domain: cookie.domain }),
        ...(partitionKey ? { partitionKey } : {}),
        ...(firstPartyDomain ? { firstPartyDomain } : {}),
    });
}
```

A script that reads or stores cookies also goes through [security-checklist.md](security-checklist.md).
