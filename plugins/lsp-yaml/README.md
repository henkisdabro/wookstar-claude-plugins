# lsp-yaml

YAML language server for Claude Code, powered by [yaml-language-server](https://github.com/redhat-developer/yaml-language-server).

Provides schema validation and hover documentation for `.yaml` and `.yml` files.

## Installation

### 1. Install the language server

```bash
npm install -g yaml-language-server
```

Verify installation:

```bash
yaml-language-server --version
```

### 2. Install the plugin

```bash
/plugin install lsp-yaml@wookstar-claude-plugins
```

On Claude Code 2.1.275 or later, in one step without adding the marketplace first: `/plugin install lsp-yaml --marketplace henkisdabro/wookstar-claude-plugins`

## Supported Files

| Extension | Language |
|-----------|----------|
| `.yaml` | YAML |
| `.yml` | YAML |

## Features

- Schema validation. Schemas for GitHub Actions, Docker Compose and other well-known files are found by file name through SchemaStore; Kubernetes manifests are not, so they are checked for syntax only unless they name a schema in a `# yaml-language-server: $schema=<url>` comment
- Syntax errors. The CloudFormation tags (`!Ref`, `!Sub`, `!GetAtt` and the rest) are accepted
- Hover documentation from the schema
- Document symbols and outline
