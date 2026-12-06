// Minimal MCP server (Streamable HTTP, JSON-RPC 2.0) so another agent can buy a result
// without a browser: quote, build the lock transaction for its own wallet, release, open.
import * as olv from "olivine-sdk";
import { listTools, lockTransaction, makeQuote, release, safe } from "./agent.js";
import { ToolError } from "./tools.js";

const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const MCP_TOOLS = [
  {
    name: "olivine_list_tools",
    description: "List the paid tools this agent sells, with prices in raw stablecoin units.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "olivine_quote",
    description:
      "Run a tool and get a signed quote plus the encrypted result. Nothing is paid yet. The result stays unreadable until the escrow is claimed.",
    inputSchema: {
      type: "object",
      properties: {
        tool: { type: "string", enum: ["holders", "wallet", "decode"] },
        params: { type: "object", description: "holders: {mint}, wallet: {wallet}, decode: {signature}" },
      },
      required: ["tool", "params"],
    },
  },
  {
    name: "olivine_lock_tx",
    description:
      "Build the unsigned transaction that locks the quoted amount in escrow from your wallet. Sign it with your own wallet and submit it, then call olivine_release.",
    inputSchema: {
      type: "object",
      properties: { buyer: { type: "string", description: "Your wallet address" }, quote: { type: "object", description: "The quote object returned by olivine_quote" } },
      required: ["buyer", "quote"],
    },
  },
  {
    name: "olivine_release",
    description: "After your lock transaction confirms, ask the agent to claim. The claim publishes the decryption key onchain.",
    inputSchema: { type: "object", properties: { escrow: { type: "string", description: "Escrow address from olivine_lock_tx" } }, required: ["escrow"] },
  },
  {
    name: "olivine_open",
    description: "Decrypt the blob from olivine_quote with the key returned by olivine_release. Runs locally in the server, stores nothing.",
    inputSchema: { type: "object", properties: { blob: { type: "string" }, key: { type: "string" } }, required: ["blob", "key"] },
  },
];

async function callTool(env, name, args) {
  switch (name) {
    case "olivine_list_tools":
      return listTools(env);
    case "olivine_quote":
      return makeQuote(env, args);
    case "olivine_lock_tx":
      return lockTransaction(env, args);
    case "olivine_release":
      return release(env, args.escrow);
    case "olivine_open": {
      try {
        const plain = olv.openDelivery(unb64(args.blob), olv.fromHex(args.key));
        return JSON.parse(new TextDecoder().decode(plain));
      } catch {
        throw new ToolError("The key does not open this blob.");
      }
    }
    default:
      throw new ToolError(`Unknown tool ${name}`, 404);
  }
}

export async function handleMcp(req, env, cors) {
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...cors } });
  if (req.method === "GET") {
    return reply({ name: "olivine-mcp", version: "0.1.0", endpoint: "/mcp", tools: MCP_TOOLS });
  }
  let msg;
  try {
    msg = await req.json();
  } catch {
    return reply({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }
  const { id = null, method, params = {} } = msg;
  if (method?.startsWith("notifications/")) return new Response(null, { status: 202, headers: cors });
  if (method === "initialize") {
    return reply({
      jsonrpc: "2.0",
      id,
      result: { protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "olivine", version: "0.1.0" } },
    });
  }
  if (method === "ping") return reply({ jsonrpc: "2.0", id, result: {} });
  if (method === "tools/list") return reply({ jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } });
  if (method === "tools/call") {
    try {
      const out = await callTool(env, params.name, params.arguments ?? {});
      return reply({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(safe(out), null, 2) }] } });
    } catch (e) {
      return reply({ jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: String(e.message ?? e) }] } });
    }
  }
  return reply({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
}
