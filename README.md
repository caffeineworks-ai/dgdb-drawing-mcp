# dgdb-drawing-mcp

DGDB-260613 오디오 앰프 도면을 Claude Desktop(MCP)으로 실시간 원격 조작하는 프로토타입.

Cloudflare Workers + KV 기반. 새로고침 없이 브라우저 도면이 2초 안에 반영됩니다.

---

## 파일 구성

```
dgdb-drawing-mcp/
├── worker.js          ← Cloudflare Workers (MCP 서버 + KV 읽기/쓰기)
└── dgdb-260613.html   ← 도면 페이지 (KV polling 포함)
```

---

## 조작 가능한 파라미터

| 파라미터 | 설명 | 범위 |
|----------|------|------|
| `top_rx` | 탑뷰 모서리 R값 | 2 ~ 20 |
| `front_chamfer_d` | 프론트뷰 챔퍼 d값 | 1 ~ 8 |
| `hole_shape` | 타공 형태 | circle / rect / diamond |
| `hole_r` | 타공 크기 | 1 ~ 3.5 |
| `hole_cols` | 타공 열 수 | 3 ~ 12 |
| `hole_rows` | 타공 행 수 | 1 ~ 4 |

---

## 배포 순서

### 1. Cloudflare KV 네임스페이스 생성

Cloudflare 대시보드 → **Workers & Pages** → **KV**
→ Create namespace → 이름: `dgdb-drawing-state`

### 2. Worker 배포

Cloudflare 대시보드 → **Workers & Pages** → **Create**
→ `worker.js` 내용 전체 붙여넣기 → 배포

배포 후 Worker URL 메모:
```
https://dgdb-drawing-mcp.YOUR-SUBDOMAIN.workers.dev
```

### 3. KV 바인딩 연결

Worker 상세 페이지 → **Settings** → **Variables** → **KV Namespace Bindings**
→ Add binding
- 변수명: `DRAWING_STATE`
- 네임스페이스: `dgdb-drawing-state`

### 4. HTML URL 교체

`dgdb-260613.html` 파일 내 아래 줄을 실제 Worker URL로 교체:

```js
const MCP_STATE_URL = "https://dgdb-drawing-mcp.YOUR-SUBDOMAIN.workers.dev/state";
```

교체 후 파일을 브라우저에서 직접 열면 됩니다. (서버 불필요)

### 5. Claude Desktop 연결

`claude_desktop_config.json`에 추가:

```json
{
  "mcpServers": {
    "dgdb-drawing": {
      "command": "npx",
      "args": [
        "-y",
        "@anthropic-ai/mcp-remote",
        "https://dgdb-drawing-mcp.YOUR-SUBDOMAIN.workers.dev/mcp"
      ]
    }
  }
}
```

Claude Desktop 재시작 후 연결 확인.

---

## 사용 예시

Claude Desktop 채팅창에서:

```
타공을 마름모로 바꿔줘
탑뷰 R값 12로 설정해
타공 열을 6개로 줄여줘
도면 초기화해줘
```

브라우저에 열린 `dgdb-260613.html`이 2초 안에 반영됩니다.

---

## 작동 원리

```
Claude Desktop
    ↓ 자연어 명령
MCP 툴: update_drawing({...})
    ↓
Cloudflare Workers → KV 저장
    ↑ 2초마다 polling
dgdb-260613.html (브라우저)
    → SVG 즉시 업데이트 + 로그 기록
```

---

## 개발 환경

- Cloudflare Workers (무료 플랜 가능)
- Cloudflare KV (무료 플랜 가능)
- Claude Desktop + mcp-remote
