# MCP Excalidraw

Hand-drawn diagrams that appear in the chat, with draw-on animations, fullscreen editing and export to excalidraw.com.

**Diagrams do not appear in Claude Code.** The server draws in an interactive page ([MCP Apps](https://modelcontextprotocol.io/docs/extensions/apps)), which claude.ai and the Claude desktop app show. Claude Code can call the tools, but you see no picture and get no link. To use it in claude.ai or the desktop app, add Excalidraw's own remote server, `https://mcp.excalidraw.com`, as a custom connector (see the [upstream README](https://github.com/excalidraw/excalidraw-mcp#install)).

## Installation

```bash
/plugin install mcp-excalidraw@wookstar-claude-plugins
```

On Claude Code 2.1.275 or later, in one step without adding the marketplace first: `/plugin install mcp-excalidraw --marketplace henkisdabro/wookstar-claude-plugins`

## Configuration

This MCP server uses HTTP transport via a remote Vercel endpoint. No API key or environment variables required.

## Available Tools

| Tool | Description |
|------|-------------|
| `read_me` | Returns the Excalidraw element format reference with colour palettes, examples, and tips. Call before using `create_view` for the first time. |
| `create_view` | Renders a hand-drawn diagram using Excalidraw elements with draw-on animations. |

Exporting, and saving and restoring a diagram, are done with the buttons in the diagram itself. Claude cannot call them.

## Usage Examples

- Architecture diagrams
- Flowcharts and process diagrams
- Sequence diagrams
- Mind maps and brainstorming visuals
- UI wireframes and mockups

## Credits

Based on [excalidraw-mcp](https://github.com/excalidraw/excalidraw-mcp), created by [Anton Pidkuiko](https://github.com/antonpk1) and now maintained by the [Excalidraw](https://github.com/excalidraw) organisation. Licensed under MIT.

This plugin is a thin wrapper: it ships a `.mcp.json` pointing at the upstream hosted endpoint and this README. No upstream code is vendored here.
