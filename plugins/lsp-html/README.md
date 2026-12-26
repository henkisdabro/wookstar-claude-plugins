# lsp-html

HTML language server for Claude Code, powered by [vscode-langservers-extracted](https://github.com/hrsh7th/vscode-langservers-extracted).

Provides diagnostics for embedded CSS and JavaScript, hover documentation and symbol lookup for `.html` and `.htm` files.

## Installation

### 1. Install the language server

```bash
npm install -g vscode-langservers-extracted
```

Verify installation:

```bash
command -v vscode-html-language-server
```

### 2. Install the plugin

```bash
/plugin install lsp-html@wookstar-claude-plugins
```

On Claude Code 2.1.275 or later, in one step without adding the marketplace first: `/plugin install lsp-html --marketplace henkisdabro/wookstar-claude-plugins`

## Supported Files

| Extension | Language |
|-----------|----------|
| `.html` | HTML |
| `.htm` | HTML |

## Features

- Diagnostics for embedded CSS and JavaScript. The server does not check the HTML itself, so an unclosed or misspelt tag is not reported
- Hover documentation for tags and attributes
- Document symbols and outline

## Notes

`vscode-langservers-extracted` bundles the CSS, HTML, and JSON language servers together. Installing it once covers `lsp-css`, `lsp-html`, and `lsp-json`.
