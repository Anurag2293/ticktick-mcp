# TickTick MCP Server (Convex)

A self-hosted [MCP](https://modelcontextprotocol.io) server that gives Claude access to your TickTick tasks, deployable to [Convex](https://convex.dev) in minutes.

Once set up, you can ask Claude things like:
- *"What tasks do I have due this week?"*
- *"Add 'call dentist' to my Personal list"*
- *"Mark the deploy task as complete"*

## Tools

| Tool | Description |
|---|---|
| `ticktick_get_projects` | List all projects/lists (Inbox always included as first item) |
| `ticktick_get_inbox_tasks` | Get all Inbox tasks — no parameters needed |
| `ticktick_get_tasks` | Get tasks from any project; pass `projectId='inbox'` for Inbox |
| `ticktick_get_task` | Get a specific task; use `projectId='inbox'` for inbox tasks |
| `ticktick_create_task` | Create a task; omit `projectId` or pass `projectId='inbox'` to create in the Inbox |
| `ticktick_update_task` | Update a task; use `projectId='inbox'` for inbox tasks |
| `ticktick_move_task` | Move a task between projects; use `'inbox'` as `fromProjectId` or `toProjectId` |
| `ticktick_complete_task` | Mark a task complete; use `projectId='inbox'` for inbox tasks |
| `ticktick_delete_task` | Delete a task; use `projectId='inbox'` for inbox tasks |

### Inbox access

The TickTick Inbox is not returned by the `/project` API endpoint, so earlier versions required knowing the magic `inbox` project id. This is now handled automatically:

- `ticktick_get_projects` always prepends an `{ id: "inbox", name: "Inbox" }` entry to the list.
- `ticktick_get_inbox_tasks` reads inbox tasks with no arguments at all.
- `ticktick_create_task` accepts `projectId: "inbox"` (or an omitted `projectId`) for Inbox creation.
- `ticktick_move_task` accepts `fromProjectId: "inbox"` / `toProjectId: "inbox"` for Inbox moves.
- Other task tools (`get_task`, `update_task`, `complete_task`, `delete_task`) accept `projectId: "inbox"` to target inbox tasks directly.

## Prerequisites

- [Node.js](https://nodejs.org) 18+
- A [Convex](https://convex.dev) account (free)
- A TickTick account

## Setup

### 1. Create a TickTick developer app

1. Go to [developer.ticktick.com](https://developer.ticktick.com)
2. Create a new app
3. Add `http://localhost:8088/callback` as an OAuth redirect URI
4. Note your **Client ID** and **Client Secret**

### 2. Clone and install

```bash
git clone <this-repo>
cd ticktick-mcp
npm install
```

### 3. Initialize Convex

```bash
npx convex dev
```

This opens a browser to create/log in to your Convex account and creates a new project. Leave it running.

### 4. Authenticate with TickTick

Open `auth_flow.js` and replace the placeholders:

```js
const CLIENT_ID = "your-client-id";
const CLIENT_SECRET = "your-client-secret";
```

Then in a new terminal:

```bash
node auth_flow.js
```

This opens your browser for the TickTick OAuth flow, then prints the `npx convex env set` commands you need to run.

### 5. Set environment variables

Run the commands printed by `auth_flow.js`. They look like:

```bash
npx convex env set TICKTICK_CLIENT_ID "..."
npx convex env set TICKTICK_CLIENT_SECRET "..."
npx convex env set TICKTICK_ACCESS_TOKEN "..."
npx convex env set TICKTICK_EXPIRES_AT "..."
npx convex env set MCP_AUTH_TOKEN "..."
```

> **Save the `MCP_AUTH_TOKEN`** — you'll need it to register the server with Claude Code.

### 6. Deploy to production

```bash
npx convex deploy
```

Then set the same env vars on your prod deployment:

```bash
npx convex env set --prod TICKTICK_CLIENT_ID "..."
npx convex env set --prod TICKTICK_CLIENT_SECRET "..."
npx convex env set --prod TICKTICK_ACCESS_TOKEN "..."
npx convex env set --prod TICKTICK_EXPIRES_AT "..."
npx convex env set --prod MCP_AUTH_TOKEN "..."
```

Your deployment URL is printed by `npx convex deploy` — it looks like `https://<name>.convex.cloud`. HTTP actions are served at the same name under `.convex.site`.

### 7. Register with Claude Code

```bash
claude mcp add --scope user --transport http ticktick \
  https://<your-deployment-name>.convex.site/mcp \
  --header "Authorization: Bearer <your-mcp-auth-token>"
```

Start a new Claude Code session and you're done.

## Token expiry

TickTick access tokens last approximately one year. When your token expires, re-run `node auth_flow.js` and update the prod env vars:

```bash
npx convex env set --prod TICKTICK_ACCESS_TOKEN "<new-token>"
npx convex env set --prod TICKTICK_EXPIRES_AT "<new-expiry>"
```

If TickTick returns a refresh token (some account types do), the server handles renewal automatically.

## Project structure

```
convex/
  http.ts       MCP server — handles protocol + TickTick API calls
  tokens.ts     Internal query/mutation for token storage
  schema.ts     Database schema (tokens table)
auth_flow.js    One-time OAuth setup script
```
