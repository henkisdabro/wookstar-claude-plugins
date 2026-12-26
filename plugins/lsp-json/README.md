# lsp-json

JSON and JSONC language server for Claude Code, powered by [vscode-langservers-extracted](https://github.com/hrsh7th/vscode-langservers-extracted).

Provides schema-based validation and hover documentation for `.json` and `.jsonc` files.

## Installation

### 1. Install the language server

```bash
npm install -g vscode-langservers-extracted
```

Verify installation:

```bash
command -v vscode-json-language-server
```

### 2. Install the plugin

```bash
/plugin install lsp-json@wookstar-claude-plugins
```

On Claude Code 2.1.275 or later, in one step without adding the marketplace first: `/plugin install lsp-json --marketplace henkisdabro/wookstar-claude-plugins`

## Supported Files

| Extension | Language |
|-----------|----------|
| `.json` | JSON |
| `.jsonc` | JSON with Comments |

## Features

- JSON Schema validation for `package.json`, `tsconfig.json` and Wrangler config, and for any file that names its own `$schema`. The server downloads the schemas from the internet; offline, it adds a warning that it could not load one
- Syntax errors. Comments and trailing commas are accepted in `.jsonc` files, `tsconfig.json`, `jsconfig.json`, `devcontainer.json` and `.vscode/*.json`
- Hover documentation from the schema
- Document symbols and outline

## Notes

`vscode-langservers-extracted` bundles the CSS, HTML, and JSON language servers together. Installing it once covers `lsp-css`, `lsp-html`, and `lsp-json`.
