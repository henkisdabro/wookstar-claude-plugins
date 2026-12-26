# Local notes - overrides on top of the upstream rules

Everything in this file is a local addition. The files in `rules/` are Vercel's, copied unchanged, so
a resync overwrites them and leaves this file alone. Where a note and a rule disagree, the note wins.

Checked against react.dev, nextjs.org and the other vendor pages named here on 20261224.

## Corrections to the rules

Each rule below has an example or a statement that is wrong, or that holds only under a condition it
leaves out. Follow the rest of the rule. In a review, report the corrected form.

### Lowest React version

| Needs | Feature | Rules |
|---|---|---|
| 19.2 | `<Activity>` | `rendering-activity` |
| 19.2 | `useEffectEvent` | `advanced-use-latest`, `advanced-effect-event-deps`, the alternative in `advanced-event-handler-refs` |
| 19.0 | async function in `startTransition` | `rendering-usetransition-loading` |
| 19.0 | `use()` | the shared promise in `async-suspense-boundaries` |
| 19.0 | `preload`, `preinit` and the other hints from `react-dom` | `rendering-resource-hints` |

On an older version, skip the rule, or the part named. For `useEffectEvent`, use the ref in `advanced-event-handler-refs`.
Before 19.0 an async transition reports `isPending` as `false` during the fetch, so keep the manual
loading state.

### `async-` and `bundle-`

- **`async-api-routes`** - a promise started early and awaited later has no handler in between. If it
  rejects first, a plain Node server or script exits, even inside `try/catch`; Next.js survives and logs
  an unhandled rejection. Add `configPromise.catch(() => {})` where the promise starts: the later
  `await` still throws.
- **`bundle-defer-third-party`, `bundle-dynamic-imports`** - `ssr: false` works only in a Client
  Component. In a layout or page without `'use client'` it fails `next build`. Put the `dynamic()` call
  in a small `'use client'` wrapper and render that from the layout, which stays a Server Component.
- **`bundle-barrel-imports`** - outside Next.js, import single icons from `lucide-react/icons/<name>`
  (typed, in 1.62 and later). The `dist/esm/icons` path in the rule no longer resolves. For Next.js, see
  the last section of this file.

### `server-`

- **`server-hoist-static-io`** - hoisting is right, but both "Correct" image routes fail on request. On
  the Node.js runtime, `fetch` cannot read a `file:` URL and `<img src>` does not take a `Buffer`. On
  any runtime, a `<div>` with more than one child needs `display: 'flex'`. Load the logo once at module
  level as a data URL, and pass `logoSrc` to `<img>`:

  ```tsx
  const logo = await readFile(join(process.cwd(), 'public/images/logo.png'), 'base64')
  const logoSrc = `data:image/png;base64,${logo}`
  ```

- **`server-after-nonblocking`** - `await` the work inside the callback (`await logUserAction(...)`).
  Otherwise a serverless host may stop before it finishes. In a page, layout or `generateMetadata`,
  `headers()` and `cookies()` throw inside `after()`: read them before it and use the values in the
  callback. Route Handlers and Server Actions may read them inside.
- **`server-cache-react`** - `React.cache()` and `fetch` memoisation work only while Server Components
  render, and `fetch` memoisation covers `GET` only. In a Route Handler, call once and pass the result
  on.
- **`server-cache-lru`** - a warm serverless instance keeps its module memory between requests, but
  instances do not share it. An LRU cache there helps within one instance; use Redis or similar to share.

### `client-`

- **`client-swr-dedup`** - both hooks are default exports: `import useSWRMutation from 'swr/mutation'`
  and `import useSWRImmutable from 'swr/immutable'`.
- **`client-event-listeners`** - the `Set` holds one entry per function, so when two components pass the
  same callback and one unmounts, the shortcut stops for both. Register an entry per instance: inside
  the effect, `const entry = () => callback()`, then add and delete `entry`.
- **`client-passive-event-listeners`** - `wheel`, `touchstart` and `touchmove` listeners on `window`,
  `document`, `<html>` and `<body>` are passive by default, so report only listeners on other elements.
  A gesture on one of those four that calls `preventDefault()` must pass `{ passive: false }`.
- **`client-localstorage-schema`** - `saveConfig` hides a failed write, so `migrate()` can delete v1 when
  v2 was never saved. Remove v1 only once `loadConfig()` returns the new value.

### `rerender-`

- **`rerender-lazy-state-init`** - reading `localStorage` or the DOM in a `useState` initialiser is for
  client-only apps: the initialiser also runs during server rendering, where it throws, and a
  `typeof window` guard turns the error into a hydration mismatch. In a server-rendered app, use
  `useSyncExternalStore` with a server snapshot (return the raw string and parse it afterwards: a new
  object each time loops). For a value that must be right at first paint, see
  `rendering-hydration-no-flicker` below. An effect will do where a brief default is acceptable.
- **`rerender-memo-with-default-value`** - leaving out an optional prop does not break `memo()`, which
  compares the props as passed, before defaults apply. Report the inline default only where it feeds a
  dependency array or a memoised child inside the component.
- **`rerender-use-deferred-value`** - when rendering is the slow part, wrap the component that receives
  the deferred value in `memo` (`ResultsList` in the example), unless React Compiler is on. Without it
  the list renders twice per keystroke and still blocks the input.

### `rendering-`

- **`rendering-usetransition-loading`** - a transition neither cancels nor orders requests, so a slow
  old response can replace a newer one, and an error in it goes to the nearest error boundary, or
  unmounts the app if there is none. Use a data library, or do both by hand, with a `failed` state that shows
  a message:

  ```tsx
  const latest = useRef(0)

  const handleSearch = (value: string) => {
    const id = ++latest.current
    setQuery(value)
    setFailed(false)
    startTransition(async () => {
      try {
        const data = await fetchResults(value)
        // An update after an await needs its own startTransition
        if (id === latest.current) startTransition(() => setResults(data))
      } catch {
        if (id === latest.current) startTransition(() => setFailed(true))
      }
    })
  }
  ```

- **`rendering-hydration-no-flicker`** - the script runs only on a full page load, so a wrapper mounted
  by a `<Link>` navigation loses the saved theme, and the changed class logs a hydration error in
  development. For a theme, put the script in the root layout's `<head>`, set an attribute on `<html>`
  (it survives navigation), and add `suppressHydrationWarning` to `<html>`:
  https://nextjs.org/docs/app/guides/preventing-flash-before-hydration
- **`rendering-hydration-suppress-warning`** - React keeps the server's text, so visitors see the
  server's time zone and locale with no warning. Where those matter, pass an explicit `timeZone` and
  locale on both sides, or render the local value after mount.
- **`rendering-script-defer-async`** - `strategy="beforeInteractive"` belongs in the root layout, for
  scripts the whole site needs: in a page it does not run after a `<Link>` navigation. A script for one
  page takes `afterInteractive`. On a `<script>` in server-rendered React, use `async`: React advises
  against `defer`, which does not work with streaming.

### `js-`

- **`js-cache-storage`** - the cookie cache cuts values at the second `=` (`YWJjZA==` loses its padding)
  and is never cleared. Split at the first one only with `c.split(/=(.*)/)`, and set
  `cookieCache = null` in the `visibilitychange` handler. In the `storage` handler, clear the whole
  cache when `e.key` is null, which is what `localStorage.clear()` sends.
- **`js-flatmap-filter`** - `.filter(Boolean)` also drops empty and missing values, and the rewrite does
  not. Keep the value test: `r.success && r.data.email ? [r.data.email] : []`.
- **`js-request-idle-callback`** - released versions of Safari lack `requestIdleCallback`, so every
  example needs a fallback. The rule's own throws when its module loads on the server, and passes no
  deadline to the chunking example. Call this from handlers and effects instead:

  ```typescript
  function scheduleIdle(cb: IdleRequestCallback, options?: IdleRequestOptions) {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(cb, options)
      return
    }
    setTimeout(() => {
      const end = performance.now() + 50
      cb({ didTimeout: false, timeRemaining: () => Math.max(0, end - performance.now()) })
    }, 1)
  }
  ```

### `advanced-`

- **`advanced-event-handler-refs`** - a `useEffectEvent` function is not a stable reference, whatever
  this rule and the title of `advanced-use-latest` say: it changes on every render. Call it only from
  effects in the same component, and never list it as a dependency or pass it on.
  `advanced-effect-event-deps` has it right.

## React Compiler

When the compiler is on for the file in front of you (step 1 of `SKILL.md` says how to tell):

- **Write new code without manual memoisation.** The compiler memoises components, values and
  callbacks at least as precisely as hand-written `memo`/`useMemo`/`useCallback`. Treat these rules as
  satisfied by the compiler: `rerender-memo`, `rerender-memo-with-default-value`,
  `rerender-simple-expression-in-memo`, `rendering-hoist-jsx`, and the dependency-juggling parts of
  `rerender-split-combined-hooks`. Reach for `useMemo`/`useCallback` only where you need precise
  control, such as a value that must stay referentially stable for an effect.
- **Leave existing memoisation in place.** React's guidance is that removing it can change the
  compiled output; remove it only with tests covering the component.
- **Apply every other rule.** Where its example uses `memo`, `useMemo` or `useCallback`, leave that
  part out.

When the compiler is off, the memoisation rules apply as written.

Sources: https://react.dev/learn/react-compiler/introduction,
https://nextjs.org/docs/app/api-reference/config/next-config-js/reactCompiler

## Next.js 16 caching

Next.js 16 has two caching models. Check `next.config.*` for `cacheComponents: true` before applying
any server-side caching rule.

**Cache Components on (`cacheComponents: true`):**

- Cache with the `'use cache'` directive at the top of an async function (data-level) or a component,
  layout or page (UI-level), and pair it with `cacheLife(...)`; tag it with `cacheTag(...)` for
  on-demand revalidation. `cacheLife` and `cacheTag` are imported from `next/cache`; the directive is not.
- Uncached async work and runtime APIs (`cookies()`, `headers()`, `searchParams`, dynamic `params`)
  belong inside a `<Suspense>` boundary; the dev overlay flags a **blocking-route** insight when they
  are not. This makes `async-suspense-boundaries` a requirement here rather than an optimisation.
  Push the `await` as deep in the tree as possible so more of the page joins the static shell.
- `Math.random()`, `Date.now()` and `crypto.randomUUID()` need either `await connection()` (from
  `next/server`) plus `<Suspense>`, or `'use cache'` to share one value.
- `'use cache'` results default to a per-instance in-memory store. Before hand-rolling the
  `server-cache-lru` pattern, consider `'use cache: remote'` for a durable shared cache.
- For data that depends on cookies or headers, read them outside the cached function and pass the value
  in as an argument. Per-user entries are rarely reused, so most user data is better fetched from its
  source than put in a remote cache. `'use cache: private'` is a last resort: in production nothing it
  returns is kept on the server between requests.
- `React.cache()` (`server-cache-react`) still deduplicates within a request, but has its own scope
  inside `'use cache'`: values cached outside are not visible there, so pass them as arguments.

**Previous model (no `cacheComponents`):** `fetch` is not cached by default; opt in per request with
`cache: 'force-cache'` or `next: { revalidate: n }`, and use `unstable_cache` for non-`fetch` work.
`revalidateTag` takes a cache-life profile as its second argument, e.g. `revalidateTag('user', 'max')`.

Sources: https://nextjs.org/docs/app/getting-started/caching,
https://nextjs.org/docs/app/guides/caching-without-cache-components

## Next.js barrel imports (overrides the version header in `bundle-barrel-imports`)

The rule labels `optimizePackageImports` as "Next.js 13.5+". On current Next.js:

- The option lives under `experimental` and the docs still mark it experimental.
- A built-in list is optimised with no config at all, including `lucide-react`, `date-fns`,
  `lodash-es`, `@mui/material`, `@mui/icons-material`, `@headlessui/react`, `@tabler/icons-react`,
  `react-icons/*`, `recharts` and `rxjs`. Add a package to `optimizePackageImports` only when it is
  missing from that list.

Source: https://nextjs.org/docs/app/api-reference/config/next-config-js/optimizePackageImports
