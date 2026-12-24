# TypeScript Userscript Development

Writing Tampermonkey userscripts in TypeScript with full type safety.

---

## Setup

### Install Type Definitions

```bash
npm install --save-dev @types/tampermonkey
# or
pnpm add -D @types/tampermonkey
```

Maintained on DefinitelyTyped; `5.5.0` (August 2026) was the latest when this was checked in November 2026. `npm view @types/tampermonkey version` prints the current one.

### tsconfig.json

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "lib": ["ES2020", "DOM"],
    "strict": true,
    "types": ["tampermonkey"],
    "outDir": "./dist"
  },
  "include": ["src/**/*.ts"]
}
```

---

## Bundler Setup

Tampermonkey requires a single `.user.js` file. Use a bundler to compile TypeScript into one output.

### esbuild (recommended - fastest)

```bash
pnpm add -D esbuild
```

esbuild drops ordinary comments, so a `==UserScript==` block in the TypeScript source does not reach the output. Keep the header in its own file and add it as a banner:

```javascript
// build.mjs
import { readFileSync } from 'node:fs';
import * as esbuild from 'esbuild';

const options = {
  entryPoints: ['src/index.ts'],
  bundle: true,
  outfile: 'dist/script.user.js',
  banner: { js: readFileSync('src/header.txt', 'utf8') },
};

if (process.argv.includes('--watch')) {
  const context = await esbuild.context(options);
  await context.watch();
} else {
  await esbuild.build(options);
}
```

```json
{
  "scripts": {
    "build": "node build.mjs",
    "watch": "node build.mjs --watch"
  }
}
```

### Vite with vite-plugin-monkey

```bash
pnpm add -D vite vite-plugin-monkey
```

```typescript
// vite.config.ts
import { defineConfig } from 'vite';
import monkey from 'vite-plugin-monkey';

export default defineConfig({
  plugins: [
    monkey({
      entry: 'src/main.ts',
      userscript: {
        name: 'My Script',
        namespace: 'https://example.com/',
        match: ['https://example.com/*'],
        grant: ['GM.getValue', 'GM.setValue'],
      },
    }),
  ],
});
```

---

## Writing TypeScript Userscripts

### Full Template

`src/header.txt`:

```javascript
// ==UserScript==
// @name         My TypeScript Script
// @namespace    https://example.com/scripts/
// @version      1.0.0
// @description  Brief description
// @author       Your Name
// @match        https://example.com/*
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.xmlHttpRequest
// @connect      api.example.com
// @run-at       document-idle
// ==/UserScript==
```

`src/index.ts`:

```typescript
(async () => {
    'use strict';

    // GM_info is always available, no @grant needed
    const info: Tampermonkey.ScriptInfo = GM_info;
    console.log('Script version:', info.script.version);

    // Type-safe storage
    const theme = await GM.getValue<string>('theme', 'dark');
    await GM.setValue('lastRun', Date.now());

    // Type-safe HTTP request
    const response = await GM.xmlHttpRequest({
        method: 'GET',
        url: 'https://api.example.com/data',
    });
    const data: ApiResponse = JSON.parse(response.responseText);
})();

interface ApiResponse {
    items: string[];
    total: number;
}
```

---

## Handling the Userscript Header in TypeScript

The `// ==UserScript==` block must be at the top of the compiled output. esbuild and a plain Vite build both strip it from the source, so check the built file for it.

- **esbuild:** the banner in `build.mjs` above.
- **`vite-plugin-monkey` or `webpack-userscript`:** the header comes from the configuration. With `vite-plugin-monkey`, leave out the async wrapper of the template and use top-level `await`: an entry file that starts with `(` builds to a script that throws `"use strict" is not a function` (seen with Vite 8.4.5 and plugin 8.1.1).

---

## Common TypeScript Patterns

With esbuild, put the lines that use `await` inside the async wrapper of the template: its default output for browsers does not support top-level `await`.

### Type-Safe Settings Object

```typescript
interface Settings {
    theme: 'light' | 'dark';
    fontSize: number;
    enabled: boolean;
}

const defaultSettings: Settings = {
    theme: 'dark',
    fontSize: 14,
    enabled: true,
};

// Load all settings at once (v5.3+)
// @grant GM_getValues
const settings: Settings = GM_getValues({ ...defaultSettings });
```

### Type-Safe Cross-Origin Fetch

```typescript
async function fetchJson<T>(url: string): Promise<T> {
    const response = await GM.xmlHttpRequest({
        method: 'GET',
        url,
        responseType: 'json',
    });
    return response.response as T;
}

interface User {
    id: number;
    name: string;
}

const user = await fetchJson<User>('https://api.example.com/user/1');
console.log(user.name);
```

### DOM Utilities with Types

```typescript
function waitForElement<T extends Element>(selector: string, timeout = 10000): Promise<T> {
    return new Promise((resolve, reject) => {
        const el = document.querySelector<T>(selector);
        if (el) return resolve(el);

        const observer = new MutationObserver((_, obs) => {
            const found = document.querySelector<T>(selector);
            if (found) {
                obs.disconnect();
                resolve(found);
            }
        });

        observer.observe(document.documentElement, { childList: true, subtree: true });
        setTimeout(() => {
            observer.disconnect();
            reject(new Error(`Timeout: ${selector}`));
        }, timeout);
    });
}

// Usage with type inference
const button = await waitForElement<HTMLButtonElement>('#submit-btn');
button.click();
```

---

## Notes

- The `@types/tampermonkey` package covers the GM_* APIs and most of GM.*; `GM.getValues`, `GM.setValues`, `GM.cookie` and `GM.audio` are missing in 5.5.0, so use the `GM_*` form or a cast
- `GM_info` is typed as `Tampermonkey.ScriptInfo` and available without `@grant`
- For `unsafeWindow`, cast carefully: `(unsafeWindow as Window & { myLib: MyLib }).myLib`
- When using `@grant none`, the sandbox is disabled and `GM_*` functions are unavailable - TypeScript won't catch this at compile time
