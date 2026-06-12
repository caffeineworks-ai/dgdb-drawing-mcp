/**
 * DGDB-260613 Drawing Control MCP Server
 * Cloudflare Workers + KV
 *
 * KV 바인딩 이름: DRAWING_STATE
 * MCP 엔드포인트: /mcp
 * 상태 읽기:      GET /state
 * 상태 쓰기:      POST /state  (내부용)
 */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const DEFAULT_STATE = {
  top_rx: 5,
  front_chamfer_d: 2,
  hole_shape: "circle",
  hole_r: 2.5,
  hole_cols: 9,
  hole_rows: 4,
};

// ── MCP 툴 정의 ─────────────────────────────────────────
const TOOLS = [
  {
    name: "update_drawing",
    description: "DGDB-260613 도면의 파라미터를 변경합니다. 변경하지 않을 항목은 생략하세요.",
    inputSchema: {
      type: "object",
      properties: {
        top_rx: {
          type: "number",
          description: "탑뷰 외곽 모서리 R값 (2~20)",
          minimum: 2,
          maximum: 20,
        },
        front_chamfer_d: {
          type: "number",
          description: "프론트뷰 챔퍼 d값 (1~8)",
          minimum: 1,
          maximum: 8,
        },
        hole_shape: {
          type: "string",
          description: "타공 형태",
          enum: ["circle", "rect", "diamond"],
        },
        hole_r: {
          type: "number",
          description: "타공 크기 반지름 (1~3.5)",
          minimum: 1,
          maximum: 3.5,
        },
        hole_cols: {
          type: "number",
          description: "타공 열 수 (3~12)",
          minimum: 3,
          maximum: 12,
        },
        hole_rows: {
          type: "number",
          description: "타공 행 수 (1~4)",
          minimum: 1,
          maximum: 4,
        },
      },
    },
  },
  {
    name: "get_drawing_state",
    description: "현재 DGDB-260613 도면의 파라미터 상태를 조회합니다.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "reset_drawing",
    description: "DGDB-260613 도면을 기본값으로 초기화합니다.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
];

// ── 핸들러 ───────────────────────────────────────────────
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS });
    }

    // ── GET /state : 브라우저 polling용 ──
    if (request.method === "GET" && url.pathname === "/state") {
      const raw = await env.DRAWING_STATE.get("current");
      const state = raw ? JSON.parse(raw) : DEFAULT_STATE;
      return new Response(JSON.stringify(state), {
        headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    // ── POST /mcp : MCP JSON-RPC ──
    if (request.method === "POST" && url.pathname === "/mcp") {
      const body = await request.json();
      const response = await handleMCP(body, env);
      return new Response(JSON.stringify(response), {
        headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    return new Response("DGDB-260613 MCP Server", { headers: CORS });
  },
};

// ── MCP JSON-RPC 처리 ────────────────────────────────────
async function handleMCP(body, env) {
  const { id, method, params } = body;

  // initialize
  if (method === "initialize") {
    return {
      jsonrpc: "2.0", id,
      result: {
        protocolVersion: "2024-11-05",
        serverInfo: { name: "dgdb-drawing-mcp", version: "1.0.0" },
        capabilities: { tools: {} },
      },
    };
  }

  // tools/list
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }

  // tools/call
  if (method === "tools/call") {
    const { name, arguments: args } = params;

    // ── get_drawing_state ──
    if (name === "get_drawing_state") {
      const raw = await env.DRAWING_STATE.get("current");
      const state = raw ? JSON.parse(raw) : DEFAULT_STATE;
      return {
        jsonrpc: "2.0", id,
        result: {
          content: [{
            type: "text",
            text: `현재 도면 상태:\n${JSON.stringify(state, null, 2)}`,
          }],
        },
      };
    }

    // ── reset_drawing ──
    if (name === "reset_drawing") {
      await env.DRAWING_STATE.put("current", JSON.stringify(DEFAULT_STATE));
      return {
        jsonrpc: "2.0", id,
        result: {
          content: [{ type: "text", text: "도면이 기본값으로 초기화되었습니다." }],
        },
      };
    }

    // ── update_drawing ──
    if (name === "update_drawing") {
      const raw = await env.DRAWING_STATE.get("current");
      const current = raw ? JSON.parse(raw) : { ...DEFAULT_STATE };

      // 전달된 파라미터만 덮어쓰기
      const updated = { ...current };
      const changed = [];

      if (args.top_rx !== undefined) {
        updated.top_rx = clamp(args.top_rx, 2, 20);
        changed.push(`top_rx → ${updated.top_rx}`);
      }
      if (args.front_chamfer_d !== undefined) {
        updated.front_chamfer_d = clamp(args.front_chamfer_d, 1, 8);
        changed.push(`front_chamfer_d → ${updated.front_chamfer_d}`);
      }
      if (args.hole_shape !== undefined) {
        updated.hole_shape = args.hole_shape;
        changed.push(`hole_shape → ${updated.hole_shape}`);
      }
      if (args.hole_r !== undefined) {
        updated.hole_r = clamp(args.hole_r, 1, 3.5);
        changed.push(`hole_r → ${updated.hole_r}`);
      }
      if (args.hole_cols !== undefined) {
        updated.hole_cols = clamp(Math.round(args.hole_cols), 3, 12);
        changed.push(`hole_cols → ${updated.hole_cols}`);
      }
      if (args.hole_rows !== undefined) {
        updated.hole_rows = clamp(Math.round(args.hole_rows), 1, 4);
        changed.push(`hole_rows → ${updated.hole_rows}`);
      }

      await env.DRAWING_STATE.put("current", JSON.stringify(updated));

      return {
        jsonrpc: "2.0", id,
        result: {
          content: [{
            type: "text",
            text: changed.length
              ? `변경 완료:\n${changed.join("\n")}`
              : "변경된 파라미터가 없습니다.",
          }],
        },
      };
    }

    return {
      jsonrpc: "2.0", id,
      error: { code: -32601, message: `Unknown tool: ${name}` },
    };
  }

  return {
    jsonrpc: "2.0", id,
    error: { code: -32601, message: `Unknown method: ${method}` },
  };
}

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}
