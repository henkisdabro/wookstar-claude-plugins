# MCP Google Workspace

Gmail, Drive and Calendar via [workspace-mcp](https://github.com/taylorwilsdon/google_workspace_mcp).

## What it can do

Thirty-eight tools for Gmail, Drive and Calendar. Many **act as you**: sending and drafting mail, changing labels and filters, creating, sharing and updating Drive files, and creating or changing calendar events, out-of-office and focus time.

Review any call that sends mail, shares a file or changes an event before approving it.

Try: *"Find last week's emails from the accountant and summarise what they need from me."* or *"Create a calendar event for Friday 10am and draft the invite email."*

The upstream server also covers Docs, Sheets, Slides, Forms, Tasks, Chat, Contacts and Apps Script - about 120 tools in all. This plugin loads only Gmail, Drive and Calendar to keep the tool list small; before 3.0.0 it loaded everything. To use the other services, uninstall this plugin so its tools do not load twice, then add the server yourself with the services you want:

```bash
claude mcp add google-workspace --scope user \
  -e 'GOOGLE_OAUTH_CLIENT_ID=${GOOGLE_OAUTH_CLIENT_ID}' \
  -e 'GOOGLE_OAUTH_CLIENT_SECRET=${GOOGLE_OAUTH_CLIENT_SECRET}' \
  -e OAUTHLIB_INSECURE_TRANSPORT=1 \
  -- uvx workspace-mcp@2.10.2 --tools gmail drive calendar docs sheets
```

A server you add yourself does not get the values you entered for the plugin. Keep the single quotes and set both `GOOGLE_OAUTH_` variables in the shell you start Claude Code from: the command then saves only their names, and the secret stays out of your shell history. The [upstream README](https://github.com/taylorwilsdon/google_workspace_mcp) lists the server's options.

If you only need to read Gmail, Calendar or Drive, Claude's built-in Google connectors need no OAuth client.

## Installation

```bash
/plugin install mcp-google-workspace@wookstar-claude-plugins
```

On Claude Code 2.1.275 or later, in one step without adding the marketplace first: `/plugin install mcp-google-workspace --marketplace henkisdabro/wookstar-claude-plugins`

Claude Code prompts for your Google OAuth client ID and secret when you enable the plugin; the secret goes to Claude Code's credential store. Create a Desktop-app OAuth client in Google Cloud Console and enable the APIs you need.

Since 2.0.0 the `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` shell variables are no longer read by the plugin - enter them at the prompt instead.

`OAUTHLIB_INSECURE_TRANSPORT=1` is set because the server's OAuth callback listens on plain-HTTP `localhost`, as the upstream docs specify. Traffic to Google itself stays on HTTPS.
