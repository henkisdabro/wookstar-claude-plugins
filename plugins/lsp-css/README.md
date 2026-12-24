# lsp-css

CSS, SCSS, and Less language server for Claude Code, powered by [vscode-langservers-extracted](https://github.com/hrsh7th/vscode-langservers-extracted).

Provides diagnostics after each edit, hover documentation and symbol lookup for `.css`, `.scss`, and `.less` files.

## Installation

### 1. Install the language server

```bash
npm install -g vscode-langservers-extracted
```

Verify installation:

```bash
command -v vscode-css-language-server
```

### 2. Install the plugin

```bash
/plugin install lsp-css@wookstar-claude-plugins
```

On Claude Code 2.1.275 or later, in one step without adding the marketplace first: `/plugin install lsp-css --marketplace henkisdabro/wookstar-claude-plugins`

## Supported Files

| Extension | Language |
|-----------|----------|
| `.css` | CSS |
| `.scss` | SCSS |
| `.less` | Less |

## Features

- Syntax diagnostics (unknown at-rules are not reported, so Tailwind files stay clean)
- Hover documentation with MDN references
- Go-to-definition, references and symbols within a file

## Notes

`vscode-langservers-extracted` bundles the CSS, HTML, and JSON language servers together in a single package. Installing it once covers `lsp-css`, `lsp-html`, and `lsp-json`.
