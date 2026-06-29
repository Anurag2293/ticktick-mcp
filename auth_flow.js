#!/usr/bin/env node
// Run once to authenticate with TickTick and get tokens for Convex env vars.
// Usage: node auth_flow.js

const http = require("http");
const https = require("https");
const { URL } = require("url");
const crypto = require("crypto");
const { execSync } = require("child_process");

const CLIENT_ID = "CLIENT_ID";
const CLIENT_SECRET = "CLIENT_SECRET";
const REDIRECT_URI = "http://localhost:8088/callback";
const state = crypto.randomBytes(16).toString("hex");

function exchangeCode(code) {
  return new Promise((resolve, reject) => {
    const credentials = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64");
    const body = `grant_type=authorization_code&code=${encodeURIComponent(code)}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}`;

    const req = https.request(
      {
        hostname: "ticktick.com",
        path: "/oauth/token",
        method: "POST",
        headers: {
          Authorization: `Basic ${credentials}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(new Error(`Bad response: ${data}`));
          }
        });
      }
    );
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost:8088");
  if (u.pathname !== "/callback") return;

  const code = u.searchParams.get("code");
  const returnedState = u.searchParams.get("state");

  if (returnedState !== state) {
    res.writeHead(400);
    res.end("State mismatch");
    return;
  }

  try {
    const tokens = await exchangeCode(code);
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<h1>Auth successful! You can close this tab.</h1>");

    const expiresAt = Date.now() + tokens.expires_in * 1000;
    const mcpToken = crypto.randomBytes(32).toString("hex");

    console.log("\n✅  Authentication successful!\n");
    console.log("Run these commands from the ticktick-mcp directory to configure Convex:\n");
    console.log(`npx convex env set TICKTICK_CLIENT_ID "${CLIENT_ID}"`);
    console.log(`npx convex env set TICKTICK_CLIENT_SECRET "${CLIENT_SECRET}"`);
    console.log(`npx convex env set TICKTICK_ACCESS_TOKEN "${tokens.access_token}"`);
    if (tokens.refresh_token) {
      console.log(`npx convex env set TICKTICK_REFRESH_TOKEN "${tokens.refresh_token}"`);
    } else {
      console.log(`# TickTick did not return a refresh_token — skipping (access token lasts ~1 year)`);
    }
    console.log(`npx convex env set TICKTICK_EXPIRES_AT "${expiresAt}"`);
    console.log(`npx convex env set MCP_AUTH_TOKEN "${mcpToken}"`);
    console.log(`\n🔑  Save your MCP_AUTH_TOKEN — you'll need it to register the server:\n   ${mcpToken}\n`);

    server.close();
  } catch (e) {
    res.writeHead(500);
    res.end(`Error: ${e.message}`);
    console.error("Token exchange failed:", e.message);
    server.close();
  }
});

server.listen(8088, () => {
  const authUrl =
    `https://ticktick.com/oauth/authorize?` +
    `client_id=${CLIENT_ID}&response_type=code` +
    `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
    `&state=${state}&scope=tasks:read%20tasks:write`;

  console.log("Opening TickTick auth page in your browser...");
  console.log(`\nIf it doesn't open, visit:\n${authUrl}\n`);

  try {
    execSync(`open "${authUrl}"`, { stdio: "ignore" });
  } catch {
    try {
      execSync(`xdg-open "${authUrl}"`, { stdio: "ignore" });
    } catch {
      // user will open manually
    }
  }
});
