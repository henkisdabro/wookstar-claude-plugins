# MCP CoinGecko

Cryptocurrency prices, market data and historical trends via CoinGecko (read-only tools).

## What it can do

The server runs in code mode: two tools, `search_docs` to look up the CoinGecko API and `execute` to run a request against it. The plugin allows `execute` to call read operations only, so it cannot change anything. A demo key is rate-limited by CoinGecko.

Try: *"What are the top ten coins by market cap today, and their 7-day change?"*

## Installation

You need Node.js and [Deno](https://docs.deno.com/runtime/getting_started/installation/) on your `PATH`. The server runs each `execute` request in Deno; without it the server still starts, but every request for prices fails.

```bash
/plugin install mcp-coingecko@wookstar-claude-plugins
```

On Claude Code 2.1.275 or later, in one step without adding the marketplace first: `/plugin install mcp-coingecko --marketplace henkisdabro/wookstar-claude-plugins`

Claude Code prompts for your CoinGecko demo API key when you enable the plugin and stores it in Claude Code's credential store. Get a free demo key at https://www.coingecko.com/en/api.

Since 2.0.0 the `COINGECKO_DEMO_API_KEY` shell variable is no longer read - enter the key at the prompt instead.
