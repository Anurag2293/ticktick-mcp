import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";

const TICKTICK_API = "https://api.ticktick.com/open/v1";
const TICKTICK_TOKEN_URL = "https://ticktick.com/oauth/token";

// ─── Token management ────────────────────────────────────────────────────────

async function getValidToken(ctx: any): Promise<string> {
  let tokens = await ctx.runQuery(internal.tokens.get);

  if (!tokens) {
    const accessToken = process.env.TICKTICK_ACCESS_TOKEN;
    const refreshToken = process.env.TICKTICK_REFRESH_TOKEN ?? "";
    const expiresAt = parseInt(process.env.TICKTICK_EXPIRES_AT ?? "0");
    if (!accessToken) {
      throw new Error("Not authenticated — run auth_flow.js and set Convex env vars.");
    }
    await ctx.runMutation(internal.tokens.upsert, { accessToken, refreshToken, expiresAt });
    tokens = { accessToken, refreshToken, expiresAt };
  }

  // Refresh if within 5 min of expiry and we have a refresh token
  if (tokens.refreshToken && Date.now() >= tokens.expiresAt - 5 * 60 * 1000) {
    const clientId = process.env.TICKTICK_CLIENT_ID!;
    const clientSecret = process.env.TICKTICK_CLIENT_SECRET!;
    const creds = btoa(`${clientId}:${clientSecret}`);

    const resp = await fetch(TICKTICK_TOKEN_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${creds}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(tokens.refreshToken)}`,
    });
    if (!resp.ok) throw new Error(`Token refresh failed: ${resp.status}`);
    const t = await resp.json();
    const newExpiry = Date.now() + t.expires_in * 1000;
    await ctx.runMutation(internal.tokens.upsert, {
      accessToken: t.access_token,
      refreshToken: t.refresh_token ?? tokens.refreshToken,
      expiresAt: newExpiry,
    });
    return t.access_token;
  }

  return tokens.accessToken;
}

// ─── TickTick API helpers ─────────────────────────────────────────────────────

async function tt(token: string, method: string, path: string, body?: unknown) {
  const resp = await fetch(`${TICKTICK_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`TickTick ${method} ${path} → ${resp.status}: ${text}`);
  }
  if (resp.status === 204) return null;
  return resp.json();
}

// ─── Tool definitions ─────────────────────────────────────────────────────────

const TOOLS = [
  {
    name: "ticktick_get_projects",
    description:
      "List all TickTick projects/lists. The Inbox is always included as the first item with id 'inbox'. Use these ids with ticktick_get_tasks.",
    inputSchema: { type: "object", properties: {}, required: [] },
  },
  {
    name: "ticktick_get_inbox_tasks",
    description:
      "Get all tasks in the TickTick Inbox. No parameters needed. Use this to see what's in the inbox without having to know a project id.",
    inputSchema: { type: "object", properties: {}, required: [] },
  },
  {
    name: "ticktick_get_tasks",
    description:
      "Get all tasks in a TickTick project. Use projectId from ticktick_get_projects. Pass projectId='inbox' to read the Inbox.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: {
          type: "string",
          description: "Project ID from ticktick_get_projects, or 'inbox' for the Inbox",
        },
      },
      required: ["projectId"],
    },
  },
  {
    name: "ticktick_get_task",
    description:
      "Get details of a specific task by its id. Use projectId='inbox' for inbox tasks.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: {
          type: "string",
          description: "Project ID, or 'inbox' for inbox tasks",
        },
        taskId: { type: "string", description: "Task ID" },
      },
      required: ["projectId", "taskId"],
    },
  },
  {
    name: "ticktick_create_task",
    description:
      "Create a new task in TickTick. Omit projectId (or pass 'inbox') to create in the Inbox.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Task title" },
        projectId: {
          type: "string",
          description: "Project ID to add the task to. Omit or pass 'inbox' for the Inbox.",
        },
        content: { type: "string", description: "Task notes/description" },
        dueDate: {
          type: "string",
          description: "Due date in ISO 8601, e.g. 2024-12-31T10:00:00+0000",
        },
        priority: { type: "number", description: "0=none 1=low 3=medium 5=high" },
      },
      required: ["title"],
    },
  },
  {
    name: "ticktick_update_task",
    description:
      "Update fields on an existing task. Use projectId='inbox' for inbox tasks. Only provided fields are changed.",
    inputSchema: {
      type: "object",
      properties: {
        taskId: { type: "string", description: "Task ID" },
        projectId: {
          type: "string",
          description: "Current project ID of the task, or 'inbox'",
        },
        title: { type: "string" },
        content: { type: "string" },
        dueDate: { type: "string", description: "ISO 8601 datetime string" },
        priority: { type: "number", description: "0=none 1=low 3=medium 5=high" },
      },
      required: ["taskId", "projectId"],
    },
  },
  {
    name: "ticktick_move_task",
    description:
      "Move a task from one project to another. Use 'inbox' as fromProjectId or toProjectId to move to/from the Inbox.",
    inputSchema: {
      type: "object",
      properties: {
        taskId: { type: "string", description: "Task ID to move" },
        fromProjectId: {
          type: "string",
          description: "Current project ID of the task, or 'inbox'",
        },
        toProjectId: {
          type: "string",
          description: "Destination project ID, or 'inbox'",
        },
      },
      required: ["taskId", "fromProjectId", "toProjectId"],
    },
  },
  {
    name: "ticktick_complete_task",
    description:
      "Mark a task as complete. Use projectId='inbox' for inbox tasks.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: {
          type: "string",
          description: "Project ID of the task, or 'inbox'",
        },
        taskId: { type: "string" },
      },
      required: ["projectId", "taskId"],
    },
  },
  {
    name: "ticktick_delete_task",
    description:
      "Delete a task permanently. Use projectId='inbox' for inbox tasks.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: {
          type: "string",
          description: "Project ID of the task, or 'inbox'",
        },
        taskId: { type: "string" },
      },
      required: ["projectId", "taskId"],
    },
  },
];

// ─── Tool execution ───────────────────────────────────────────────────────────

const INBOX_ENTRY = { id: "inbox", name: "Inbox", kind: "INBOX", closed: false };

async function callTool(ctx: any, name: string, args: Record<string, any>): Promise<unknown> {
  const token = await getValidToken(ctx);

  switch (name) {
    case "ticktick_get_projects": {
      const projects = await tt(token, "GET", "/project");
      return [INBOX_ENTRY, ...(Array.isArray(projects) ? projects : [])];
    }

    case "ticktick_get_inbox_tasks":
      return tt(token, "GET", "/project/inbox/data");

    case "ticktick_get_tasks":
      return tt(token, "GET", `/project/${args.projectId}/data`);

    case "ticktick_get_task":
      return tt(token, "GET", `/project/${args.projectId}/task/${args.taskId}`);

    case "ticktick_create_task": {
      const { title, projectId, content, dueDate, priority } = args;
      const body: Record<string, unknown> = { title };
      if (projectId && projectId !== "inbox") body.projectId = projectId;
      if (content) body.content = content;
      if (dueDate) body.dueDate = dueDate;
      if (priority !== undefined) body.priority = priority;
      return tt(token, "POST", "/task", body);
    }

    case "ticktick_update_task": {
      const { taskId, projectId, ...rest } = args;
      return tt(token, "POST", `/task/${taskId}`, { id: taskId, projectId, ...rest });
    }

    case "ticktick_move_task": {
      const { taskId, fromProjectId, toProjectId } = args;
      // Fetch the current task first to carry over its fields
      const task: any = await tt(token, "GET", `/project/${fromProjectId}/task/${taskId}`);
      const body: Record<string, unknown> = {
        ...task,
        id: taskId,
        projectId: toProjectId === "inbox" ? undefined : toProjectId,
      };
      if (toProjectId === "inbox") delete body.projectId;
      return tt(token, "POST", `/task/${taskId}`, body);
    }

    case "ticktick_complete_task":
      return tt(token, "POST", `/project/${args.projectId}/task/${args.taskId}/complete`);

    case "ticktick_delete_task":
      return tt(token, "DELETE", `/project/${args.projectId}/task/${args.taskId}`);

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// ─── MCP protocol handler ─────────────────────────────────────────────────────

async function handleMessage(ctx: any, msg: any): Promise<any> {
  const { id, method, params } = msg;

  try {
    switch (method) {
      case "initialize":
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2024-11-05",
            capabilities: { tools: {} },
            serverInfo: { name: "ticktick-mcp", version: "1.1.0" },
          },
        };

      case "tools/list":
        return { jsonrpc: "2.0", id, result: { tools: TOOLS } };

      case "tools/call": {
        const result = await callTool(ctx, params.name, params.arguments ?? {});
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: typeof result === "string" ? result : JSON.stringify(result, null, 2),
              },
            ],
          },
        };
      }

      case "ping":
        return { jsonrpc: "2.0", id, result: {} };

      default:
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Method not found: ${method}` },
        };
    }
  } catch (err: any) {
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32000, message: err?.message ?? "Internal error" },
    };
  }
}

// ─── HTTP router ──────────────────────────────────────────────────────────────

const http = httpRouter();

http.route({
  path: "/mcp",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    // Auth
    const expectedToken = process.env.MCP_AUTH_TOKEN;
    if (expectedToken) {
      const auth = request.headers.get("Authorization");
      if (auth !== `Bearer ${expectedToken}`) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const messages: any[] = Array.isArray(body) ? body : [body];
    const responses: any[] = [];

    for (const msg of messages) {
      if (!("id" in msg)) continue; // notification — no response
      const r = await handleMessage(ctx, msg);
      if (r !== null) responses.push(r);
    }

    if (responses.length === 0) return new Response(null, { status: 204 });
    const out = responses.length === 1 ? responses[0] : responses;
    return new Response(JSON.stringify(out), {
      headers: { "Content-Type": "application/json" },
    });
  }),
});

export default http;
