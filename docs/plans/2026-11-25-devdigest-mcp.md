# Development Plan: `devdigest-mcp`, локальний MCP-сервер DevDigest (L04)

**Status:** draft, чекає затвердження (2026-11-25). Q1 блокує лише крок caller'а C1, а не кроки коду.
**Source:** brief + [`2026-11-25-devdigest-mcp-research.md`](2026-11-25-devdigest-mcp-research.md) + слайди курсу L04 («5 інструментів», «4 принципи дизайну»)    **Branch:** `module/L04` (HEAD `94d63e2`)    **Packages:** новий `mcp/` (npm), корінь (`.mcp.json`, `.github/`)
**Goal:** stdio MCP-сервер `devdigest` із п'ятьма tools. Це тонкий HTTP-клієнт до наявного API :3001. Через нього Claude Code запускає рев'ю PR, читає findings і конвенції, а токенів на старті майже не витрачає.
**Done when:** `cd mcp && npm test && npm run typecheck` зелені. У Claude Code `/mcp` показує `devdigest` connected, а `/context` — 5 tools з позначкою deferred. `run_agent_on_pr("<owner/name>", <pr>, "General")` повертає `{"status":"done",…,"findings":[…]}`, і цей run видно в UI на сторінці PR.

Рішення користувача, з якими складено план (U1–U7):
- **U1** — тільки локальний stdio.
- **U2** — окремий пакет `mcp/` на npm.
- **U3** — тонкий HTTP-клієнт без доступу до БД і власні Zod 4 схеми.
- **U4** — без змін у `server/`, `client/`, `reviewer-core/`, `e2e/` і в контрактах.
- **U5** — `agent` обов'язковий.
- **U6** — `get_findings` адресується через `repo` + `pr` + `run_id?`.
- **U7** — `get_conventions` повертає прийняті кандидати й назву skill `<repo>-conventions`.

## 1. Context read
- Rules: `CLAUDE.md:21-24` — package manager за lockfile; `npm` у `mcp/`. `CLAUDE.md:74-77` (Do not touch) — lockfile генерує тільки `npm install`. `server/CLAUDE.md:38` — envelope `{ error: { code, message, details } }`. `server/CLAUDE.md:49` — на boot усі `running` runs позначаються `failed`, тому окремого процесу з доступом до БД не робимо (U3).
- Code facts:
  - `POST /pulls/:id/review`: 10/хв (`server/src/modules/reviews/routes.ts:39-58`). Відповідь 200 `{pr_id, runs[], reviews: []}`. Агент не знайдений → 404. Run цього агента вже йде → 409 `run_in_progress` (`server/src/modules/reviews/service.ts:120-126`). `resolveTargets` **не перевіряє `enabled`** (`service.ts:46-49`).
  - `GET /pulls/:id/runs` має `rateLimit:false`, newest first, page 500 (`routes.ts:165-175`, `reviews/constants.ts:29`). Маршруту «статус одного run» немає.
  - `GET /pulls/:id/reviews` має `ReviewRecord.run_id`, newest first (`review.repo.ts:80`). Глобальний ліміт 120/хв (`server/src/app.ts:172-180`).
  - 403 `forbidden_host`, якщо Host не loopback (`app.ts:161-167`). 429 приходить як `rate_limited` (`app.ts:25-35`).
  - Немає ключа OpenRouter → run `failed` з error `OPENROUTER_API_KEY is not configured` (`server/src/platform/container.ts:309`, `run-executor.ts:335-361`). Тобто це не 5xx на POST.
  - Назва skill рахується з `repo.name` (`conventions/service.ts:152`) через `skillNameFor` (`conventions/domain.ts:436-452`: slug ≤ 64 − `-conventions`, fallback `repo`).
  - OpenRouter: 90 с на спробу, `maxRetries` 2 (`reviewer-core/src/llm/openrouter.ts:57-63`).
- INSIGHTS applied (`mcp/` свого файлу ще не має):
  - `INSIGHTS.md` · 2026-11-25 — "The MCP TypeScript SDK v2 … depends on `zod ^4.2.0`" → у `mcp/` свій Zod 4. Жодного імпорту з `@devdigest/shared`, навіть `import type` (U3).
  - `INSIGHTS.md` · 2026-09-23 — "Severity has 3 levels in the contract" → `min_severity` ∈ `CRITICAL|WARNING|SUGGESTION`, без `INFO`.
  - `INSIGHTS.md` · 2026-10-03 — "A skill's prompt block … is rendered twice" → `skillNameFor` копіюємо в `mcp/` і закріплюємо golden-тестом на рядки з сервера. Міняти обидві копії разом (D6).
  - `INSIGHTS.md` · 2026-10-04 — "`deepseek/deepseek-v4-flash` … reasons before it answers" (+ sub-bullet про 84 с) → межа очікування `RUN_WAIT_MS` (D3).
  - `INSIGHTS.md` · 2026-09-23 — "Every CLAUDE.md must stay under 100 lines" (+ sub-bullet 2026-10-08) → кореневий `CLAUDE.md` уже на 99 рядках, звідси Q1.
  - `INSIGHTS.md` · 2026-10-10 — "A length cap given only in the brief is not enforced" → план ≤ 270 рядків.
  - `INSIGHTS.md` · 2026-10-08 — "Plans for the agent harness … are kept in `docs/plans/`".
- Specs / docs: специфікації немає; research-дайджест прочитано повністю. `TESTING.md` (Conventions: CI-фільтр за шляхами, SHA-pin, `timeout-minutes`).
- Skills read: `security` → A01, A03, A05, A06, Agentic AI; `mermaid-diagram` → Decision Guide, Sequence Diagrams, Best Practices, Validation. `postgresql-table-design` не потрібен (схема БД не змінюється).

Onion check — `mcp/` (аналогія; `pnpm arch` цей пакет не перевіряє)
  domain: `src/domain/*` — схеми відповідей API, резолв repo/pr/agent, форматування, тексти помилок, константи; чисті функції, без I/O
  ports: `src/ports.ts` → `DevDigestApi` (7 read/start-методів, **без cancel**)
  application: `src/wait-for-run.ts`, `src/tools/*.ts` — load (port) → decide (domain) → result
  edges: `src/adapters/http-api.ts` (fetch); `src/server.ts` (реєстрація MCP)
  wiring: `src/main.ts` — env → адаптер → `serveStdio(() => createServer(deps))`

## 2. Decisions
- **D1 Шари `mcp/`.** `domain/` ← `ports.ts` ← `wait-for-run.ts`, `tools/` ← `adapters/`, `server.ts` ← `main.ts`. Domain імпортує лише `zod`. Адаптер імпортує domain (схеми, клас помилки) і port. Rejected: один файл `index.ts`, бо тоді тести не обходяться без мережі.
- **D2 Помилки.** Адаптер кидає `DevDigestApiError { kind: 'unreachable'|'http'|'contract', route, status?, code?, message }`. Домен кидає `ToolError(text)`. `tools/result.ts` перетворює обидва на `{ isError: true, content: [text] }`. Решта помилок теж стає `isError` з текстом `Unexpected error: <message>`, без stack trace. JSON-RPC error не використовуємо.
- **D3 Очікування run.** `RUN_WAIT_MS = 100_000`, `POLL_INTERVAL_MS = 3_000`. Чому так: Claude Code переносить виклик довший за 120 с у фон. Ще ~5–10 с ідуть на резолв і фінальний `GET /reviews`. Типове рев'ю триває десятки секунд, але одна спроба OpenRouter може зайняти 90 с, а з ретраями — більше. Такий хвіст покриває відповідь `status:"running"`. Опитуємо `GET /pulls/:id/runs` (`rateLimit:false`; UI питає раз на 4 с): ~33 запити, і в ліміт 120/хв вони не рахуються. `sleep(ms, signal)` і `now()` передаються як deps, щоб тести йшли без реальних таймерів і без `vi.useFakeTimers` поверх SDK-транспорту.
- **D4 Abort.** `ctx.mcpReq.signal` зупиняє `sleep` і цикл, і повертається `{status:"running", run_id, next}`. Run не скасовуємо. Це гарантує сама будова: у порту `DevDigestApi` немає методу cancel. Ще одна межа: кожен fetch обмежений `REQUEST_TIMEOUT_MS = 10_000`.
- **D5 409 `run_in_progress`.** Новий run не запускаємо. Беремо з `GET /pulls/:id/runs` найновіший `running` run того самого `agent_id` і чекаємо на нього; у відповіді буде `reused: true`. Так виконується принцип «результат, а не операція» без другого платного запуску. Якщо такого run не знайшлося, повертаємо помилку з таблиці. Rejected: просто віддати 409 моделі, бо це марний хід.
- **D6 Назва skill конвенцій** рахується локально: `skillNameFor(repo.name)` — порт `conventions/domain.ts:441-452` з тими самими константами (64, `-conventions`, `repo`). Rejected: `GET /skills` — тіла skills до 40K символів, а самого skill може ще не бути.
- **D7 Тексти для моделі англійською** (`instructions`, описи, помилки, `next`), бо кирилиця коштує в ~2–3 рази більше токенів (головна вимога). Rejected: українська (див. Q2).
- **D8 Мінімум метаданих.** Без `title`, `outputSchema`, `alwaysLoad`, `_meta`, resources і prompts. `capabilities` — лише tools (дефолт SDK). Відповідь — один text-блок `JSON.stringify(x)` без відступів.
- **D9 Обрізання тексту.** `MAX_FINDINGS = 20` на один review: сортування за severity, потім `file`, потім `line`. Решту описує поле `more: "+N more — narrow with min_severity"`. При `detail: true` `rationale`/`suggestion` обрізаються до `MAX_TEXT_CHARS = 600` з `…`. Так навіть 3 агенти × 20 findings лишаються далеко під порогом 10K токенів.
- **D10 Резолв.** `repo` порівнюється з `full_name` без урахування регістру; формат `owner/name` перевіряє domain з людським текстом, без `pattern` у схемі. `pr` — `number` серед імпортованих PR. `agent`: спершу точний `id`, потім `name` без урахування регістру і пробілів по краях; кілька збігів → помилка з переліком `id (name)`. Вимкнений агент для `run_agent_on_pr` — помилка.
- **D11 Анотації.** `run_agent_on_pr`: `readOnlyHint:false, destructiveHint:false, idempotentHint:false, openWorldHint:true`. Решта: `readOnlyHint:true, destructiveHint:false, idempotentHint:true, openWorldHint:false` (локальний API).
- **D12 Тести пише implementer.** `test-writer-backend` може писати лише в `server/test`, `reviewer-core/test` (`.claude/agents/test-writer-backend.md:24`). Тому кожен крок має `Test mode: implementer` (Q4).

## 3. Contracts & data
Flow:
```mermaid
sequenceDiagram
    participant CC as Claude Code
    participant Srv as createServer · S5
    participant Tool as run-agent-on-pr.ts · S5
    participant Wait as waitForRun · S4
    participant Http as HttpDevDigestApi · S3
    participant API as Fastify API :3001
    CC->>Srv: tools/call run_agent_on_pr(repo, pr, agent)
    Srv->>Tool: args, ctx
    Tool->>Http: listRepos, listPulls(repoId), listAgents
    Http->>API: GET /repos, GET /repos/:id/pulls, GET /agents
    API-->>Http: 200 Repo[], PrMeta[], Agent[]
    Note over Tool: resolveRepo, resolvePull, resolveAgent (domain · S2)
    Tool->>Http: startReview(prId, agentId)
    Http->>API: POST /pulls/:id/review agentId
    alt 409 run_in_progress
        API-->>Http: 409
        Tool->>Http: listRuns(prId) - running run of this agent
    else 200
        API-->>Http: 200 runs[0].run_id
    end
    Tool->>Wait: waitForRun(prId, runId, signal, onProgress)
    loop every 3 s until done, 100 s or abort
        Wait->>Http: listRuns(prId)
        Http->>API: GET /pulls/:id/runs
        API-->>Http: 200 RunSummary[]
        Wait-->>CC: notifications/progress (only with progressToken)
    end
    alt done
        Tool->>Http: listReviews(prId)
        Http->>API: GET /pulls/:id/reviews
        API-->>Http: 200 ReviewRecord[]
        Tool-->>CC: status done, verdict, score, findings
    else failed or cancelled
        Tool-->>CC: isError, run error and next step
    else wait cap or abort
        Tool-->>CC: status running, run_id, next get_findings
    end
```

API — **лише наявні маршрути** (U4). Вузькі схеми Zod 4 у `mcp/src/domain/api-types.ts`; зайві поля відкидаються, і `system_prompt` не парситься:
| Port method → route | Поля, які парсимо |
|---|---|
| `listRepos()` → `GET /repos` | `id, name, full_name` |
| `listPulls(repoId)` → `GET /repos/:id/pulls` | `id: string\|null\|undefined` (без id — пропускаємо), `number: int`, `title` |
| `listAgents()` → `GET /agents` | `id, name, description, model, enabled: boolean, skill_count?: int\|null` |
| `startReview(prId, agentId)` → `POST /pulls/:id/review` `{agentId}` | `runs: [{run_id, agent_id, agent_name}]` |
| `listRuns(prId)` → `GET /pulls/:id/runs` | `run_id, agent_id\|null, agent_name\|null, status: string\|null, error\|null` |
| `listReviews(prId)` → `GET /pulls/:id/reviews` | `run_id\|null, agent_id\|null, agent_name?, verdict\|null, score\|null, created_at, findings: [{id, severity, category, title, file, start_line, rationale, suggestion?: string\|null}]` |
| `getConventions(repoId)` → `GET /repos/:id/conventions` | `scan: {id}\|null`, `latest_scan: {status, error?}\|null`, `candidates: [{category, rule, evidence_path, evidence_start_line, status}]` |
| будь-який non-2xx | envelope `{error: {code, message, details?}}`; якщо не парситься → `code: 'unknown'` |

Run status: `done` | `failed` | `cancelled` — термінальні; будь-який інший рядок або `null` вважаємо `running`. ID у шляху беруться лише з відповідей API і проходять `encodeURIComponent`. Ввід моделі в URL не потрапляє (`run_id` тільки порівнюється).

MCP tools — реєструються в цьому порядку; аргументи — лише примітиви:
| Tool | Args | Result (компактний JSON) |
|---|---|---|
| `list_agents` | — | `{agents:[{id,name,description(1 рядок ≤120),model,enabled,skill_count}]}` |
| `run_agent_on_pr` | `repo: string`, `pr: int>0`, `agent: string` | `{status:"done",run_id,agent,verdict,score,findings[],more?,reused?}` або `{status:"running",run_id,agent,next}` |
| `get_findings` | `repo`, `pr`, `run_id?: string`, `min_severity?: enum` (дефолт `SUGGESTION`), `detail?: boolean` (false) | без `run_id`: `{pr,reviews:[{run_id,agent,verdict,score,created_at,findings[],more?}],running:[{run_id,agent}],next?}` (останній review кожного агента); з `run_id`: `{status:"done",…}` або `{status:"running",run_id,next}` |
| `get_conventions` | `repo` | `{repo,skill:"<slug>-conventions",conventions:[{category,rule,file,line}],note?}` (лише `accepted`) |
| `get_blast_radius` | `repo`, `pr` | завжди `isError` (заглушка) |

Finding: `{id,severity,category,file,line,title}`; при `detail` ще `rationale,suggestion`.

Помилки (усі як `isError: true`; `<…>` — підстановки):
| Ситуація | Текст для моделі |
|---|---|
| fetch відхилено або спрацював timeout | `DevDigest API is not reachable at <url>. Start it with ./scripts/dev.sh (or set DEVDIGEST_API_URL), then retry.` |
| 403 `forbidden_host` | `DevDigest API rejected host <host>. Use http://localhost:3001 in DEVDIGEST_API_URL.` |
| `repo` не у форматі `owner/name` | `repo must be "owner/name", got "<x>".` |
| repo не додано | `Repo "<x>" is not in DevDigest. Known: <full_name ×≤10>[, +N more]. Add it in the DevDigest UI.` (нуль repo → `No repos in DevDigest yet — add one in the UI.`) |
| PR не імпортовано | `PR <n> is not imported for <repo>. Latest imported: <#numbers ×≤5>. Import or refresh it in the DevDigest UI.` |
| агента не знайдено | `Agent "<x>" not found. Call list_agents for valid ids.` |
| кілька агентів з такою назвою | `Agent name "<x>" matches several agents: <id (name)>… Pass the id.` |
| агент вимкнений | `Agent "<name>" is disabled. Enable it in DevDigest or pick an enabled agent from list_agents.` |
| 409, а running run не знайдено | `A review by this agent is already running on PR <n>. Call get_findings(repo, pr) in ~30 s.` |
| 429 | `DevDigest rate limit (<API message>). Reviews: 10/min. Retry in ~60 s.` |
| 500 `config_error` або run error `… is not configured` | `DevDigest has no <KEY> configured. Add it in DevDigest Settings, then retry.` |
| run `failed` | `Run <id> failed: <error ≤300>. Retry run_agent_on_pr if transient, or check the run in DevDigest.` |
| run `cancelled` | `Run <id> was cancelled in DevDigest. Call run_agent_on_pr to start a new one.` |
| run `done`, але review немає | `Run <id> finished but its review is not stored yet. Call get_findings with run_id in ~10 s.` |
| `run_id` немає на цьому PR | `Run <id> not found on PR <n> of <repo>. Call get_findings without run_id.` |
| ще жодного скану конвенцій | `No convention scan for <repo> yet. Scan it in DevDigest (repo → Conventions), accept rules, retry.` |
| скан `queued`/`running`, accepted ще немає | `A convention scan for <repo> is running. Retry in 1–2 min.` (якщо accepted уже є → їх і віддаємо, з `note`) |
| останній скан `failed`, accepted немає | `The last convention scan for <repo> failed: <error ≤300>. Re-run it in DevDigest.` |
| кандидати є, але жоден не accepted | `<repo> has <N> convention candidates, none accepted. Accept them in DevDigest (Conventions), then retry.` |
| відповідь не пройшла схему (`contract`) | `DevDigest API returned an unexpected <route> response (mcp/ and API out of sync): <first issue path>.` |
| інший 4xx/5xx | `DevDigest API error <status> <code>: <message ≤300>.` |
| `get_blast_radius` | `get_blast_radius is not implemented yet (L04 homework). Use get_findings or get_conventions instead.` |

Відсутність review для PR — не помилка: `{reviews:[],running:[],next:"No reviews yet — call run_agent_on_pr"}`.

Токен-бюджет (закріплено в `test/budget.test.ts`):
- `instructions` ≤ 400 символів. Чернетка: `DevDigest: local AI pull-request review — agents, findings, verdicts, repo conventions. Use these tools when asked to review a PR, read review findings or follow a repo's coding conventions. Address PRs as repo "owner/name" + pr number. Start with list_agents; run_agent_on_pr runs a paid review and waits for the findings.`
- Опис tool ≤ 300, ключові слова на початку. Опис `run_agent_on_pr` згадує «paid LLM call, new run each time» і «>100 s → status running, then get_findings with run_id». Опис `get_blast_radius` починається з `STUB, not implemented`.
- `.describe()` кожного аргументу ≤ 80 символів. Назва властивості відповідає `^[A-Za-z0-9_.-]{1,64}$`. Корінь — `type: object` без `anyOf/oneOf/allOf`. Тип кожної властивості — `string|integer|boolean` або string-enum: без `object`/`array`.
- Data model: none. Migration: none.

## 4. Steps
### S1 — Каркас пакета і залежності · `mcp` · depends on: —
- Files: create `mcp/package.json` (`"type":"module"`, `"private":true`, `engines.node ">=22"`, scripts `start: tsx src/main.ts`, `test: vitest run`, `typecheck: tsc -p tsconfig.json`), `mcp/tsconfig.json` (опції як у `reviewer-core/tsconfig.json`, **без** `paths`; `include: ["src/**/*.ts","test/**/*.ts"]`), `mcp/src/domain/constants.ts` (D3, D9, `DEFAULT_API_URL = 'http://localhost:3001'`). `mcp/package-lock.json` генерують команди: `cd mcp && npm install @modelcontextprotocol/server@^2.4.0 zod@^4.2` і `npm install -D @modelcontextprotocol/client@^2.4.0 typescript@^5.7 tsx vitest@^2 @types/node@^22`.
- Change: лише конфіг і константи; лок руками не правити.
- Skills: `typescript-expert` (tsconfig); `security` → A03 (lockfile комітиться, pinned ranges)
- Hard rules: — (каталог `severity.md` покриває `server/`, `reviewer-core/`, `client/`, а не `mcp/`)
- Insights: 2026-11-25 Zod 4
- Tests: — · Test mode: — — тільки конфіг
- Verify: `cd mcp && npm run typecheck && npm ls @modelcontextprotocol/server zod`

### S2 — Domain: схеми, резолв, форматування, тексти помилок · `mcp` · depends on: S1
- Files: create `mcp/src/domain/api-types.ts` (схеми з таблиці §3 + типи), `mcp/src/domain/errors.ts` (`DevDigestApiError`, `ToolError`, `apiErrorText(err, apiUrl)`, будівники текстів з таблиці помилок), `mcp/src/domain/resolve.ts` (`resolveRepo(repos, input)`, `resolvePull(pulls, n, repo)`, `resolveAgent(agents, input)`), `mcp/src/domain/format.ts` (`formatAgents`, `formatReview(review, {minSeverity, detail})`, `latestPerAgent(reviews)`, `formatConventions(state, repo)`, `skillNameFor(repoName)`, `runOutcome(run)`)
- Change: лише чисті функції; на невдачі — `ToolError` з текстом таблиці
- Skills: `onion-architecture` → Domain (за аналогією); для implementer також `zod`, `typescript-expert`
- Hard rules: — · Insights: severity 3 рівні; `skillNameFor` golden (2026-10-03)
- Tests: add `mcp/test/domain.test.ts` — repo без урахування регістру + перелік known (≤10, `+N more`); поганий формат; PR не імпортовано (останні 5 номерів); agent за id і за назвою (регістр, пробіли), дубль назви → ids, невідомий; `description` в один рядок ≤120; сортування severity, `min_severity`, межа 20 + `more`, обрізання `detail` до 600; `latestPerAgent` бере найновіший; конвенції: лише `accepted`, без snippet, усі 4 стани помилок + `note`; `skillNameFor`: `dev-digest` → `dev-digest-conventions`, `Ünïcode Repo!` → `unicode-repo-conventions`, `"!!!"` → `repo-conventions`, довга назва ≤64
- Test mode: implementer — D12
- Verify: `cd mcp && npm run typecheck && npx vitest run test/domain.test.ts`

### S3 — Port `DevDigestApi` і fetch-адаптер · `mcp` · depends on: S2
- Files: create `mcp/src/ports.ts` (7 методів з таблиці §3; сигнатури лише на domain-типах; без cancel), `mcp/src/adapters/http-api.ts` (`new HttpDevDigestApi({ baseUrl, fetch?, timeoutMs? })`)
- Change: `AbortSignal.timeout(REQUEST_TIMEOUT_MS)`; non-2xx → envelope → `DevDigestApiError{kind:'http'}`; rejected fetch → `unreachable`; schema fail → `contract` з першим шляхом issue. Нічого не пише в stdout.
- Skills: `onion-architecture` → Adapters, Principle 4; `security` → A05 (лише `encodeURIComponent` id), A06 (timeout); для implementer також `zod`
- Hard rules: — · Insights: —
- Tests: add `mcp/test/http-api.test.ts` з `fetch`-стабом — правильні шляхи й тіло `{agentId}`; 404/409/429/403/500 → `code`+`status`; envelope, що не парситься; `ECONNREFUSED` → `unreachable`; зайві поля відкинуто, а `system_prompt` не потрапляє в результат; поле не того типу → `contract`
- Test mode: implementer — D12
- Verify: `cd mcp && npm run typecheck && npx vitest run test/http-api.test.ts`

### S4 — `waitForRun` · `mcp` · depends on: S3
- Files: create `mcp/src/wait-for-run.ts`
- Change: `waitForRun(api, prId, runId, { timeoutMs, intervalMs, signal?, onProgress?, sleep, now }) → {kind:'done'|'failed'|'cancelled', run} | {kind:'timeout'|'aborted'}`; рішення про статус бере в `runOutcome`; `onProgress(elapsedMs, timeoutMs)` викликається після кожного опитування
- Skills: `onion-architecture` → Services (deps = ports + clock) · Hard rules: — · Insights: 2026-10-04 (час LLM)
- Tests: add `mcp/test/wait-for-run.test.ts` з фейковими `sleep`/`now` — done з 3-го опитування; failed і cancelled; межа 100 с → `timeout` після ⌈100/3⌉ опитувань; abort посеред `sleep` → `aborted` і більше жодного `listRuns`; run зник зі списку → далі `running` до межі
- Test mode: implementer — D12
- Verify: `cd mcp && npm run typecheck && npx vitest run test/wait-for-run.test.ts`

### S5 — Tools і `createServer` · `mcp` · depends on: S4
- Files: create `mcp/src/descriptions.ts` (`INSTRUCTIONS`, описи tools і аргументів), `mcp/src/tools/result.ts` (`ok(value)`, `fail(err, apiUrl)`), `mcp/src/tools/resolve-pr.ts` (repo+pr → `{repo, prId}` через port і domain), `mcp/src/tools/list-agents.ts`, `run-agent-on-pr.ts`, `get-findings.ts`, `get-conventions.ts`, `get-blast-radius.ts`, `mcp/src/server.ts` (`createServer(deps: { api: DevDigestApi; apiUrl: string; sleep; now; waitMs?; pollMs? }): McpServer` — реєстрація в порядку §3; без стану між викликами, бо `serveStdio` може викликати factory для кожного запиту)
- Change: `run_agent_on_pr` виконує D3–D5 і D10; progress шле через `ctx.mcpReq.notify` лише тоді, коли в `_meta` запиту є `progressToken` (R1); при abort — D4. У `get_blast_radius` позначка `// L04 HW: replace with GET /repos/:id/blast-radius once the API exposes repoIntel.getBlastRadius (server/src/modules/repo-intel/service.ts:220)`.
- Skills: `onion-architecture` → Services; `security` → Agentic AI (findings і rules — це недовірені дані: повертаються як поля, сервер не дописує до них інструкцій); для implementer також `zod`, `typescript-expert`
- Hard rules: — · Insights: severity; 2026-11-25 Zod 4
- Tests: add `mcp/test/helpers/fake-api.ts` (in-memory `DevDigestApi`: стан repos/pulls/agents/runs/reviews/conventions, лічильники викликів, скриптовані помилки); `mcp/test/tools.test.ts` (`InMemoryTransport.createLinkedPair()` + `Client` з `@modelcontextprotocol/client`) — `tools/list` = 5 назв саме в цьому порядку, анотації з D11; `run_agent_on_pr`: happy path → `done` з findings; вимкнений агент і невідомий агент → `isError` + `list_agents`; 409 → чекає на чужий running run, у відповіді `reused:true`; failed з `OPENROUTER_API_KEY is not configured` → текст про Settings; межа → `status:"running"` + `next`; abort клієнтом → жодних `listRuns` після abort і жодного cancel; progress приходить лише з `progressToken`; `get_findings`: останній review на агента + `running`, `run_id` running / done / чужий, `min_severity`, `detail`; `get_conventions` → `skill` + лише accepted; `get_blast_radius` → `isError`; API unreachable → текст `./scripts/dev.sh`; результат — рівно один text-блок без `\n`. `mcp/test/budget.test.ts` — правила токен-бюджету з §3 через `client.listTools()` і `server.ts` instructions
- Test mode: implementer — D12
- Verify: `cd mcp && npm run typecheck && npx vitest run test/tools.test.ts test/budget.test.ts`

### S6 — Composition root і `.mcp.json` · `mcp`, root · depends on: S5
- Files: create `mcp/src/main.ts`, `.mcp.json`
- Change: `main.ts` читає `DEVDIGEST_API_URL` (дефолт `DEFAULT_API_URL`) і перевіряє, що це http(s)-URL. Якщо ні — `console.error` і `process.exit(1)`. Далі будує `HttpDevDigestApi` і запускає `serveStdio(() => createServer(deps))` (legacy за замовчуванням `'serve'`). Логи — тільки `console.error`. `.mcp.json`: `mcpServers.devdigest = { type: "stdio", command: "${CLAUDE_PROJECT_DIR:-.}/mcp/node_modules/.bin/tsx", args: ["${CLAUDE_PROJECT_DIR:-.}/mcp/src/main.ts"], env: { DEVDIGEST_API_URL: "${DEVDIGEST_API_URL:-http://localhost:3001}" } }`, без `alwaysLoad`.
- Skills: `security` → A02/секрети (у `.mcp.json` лише URL, без ключів) · Hard rules: — · Insights: —
- Tests: — · Test mode: — — лише wiring; перевіряє caller через Inspector (§6)
- Verify: `cd mcp && npm run typecheck && npm test`

### S7 — CI `.github/workflows/mcp.yml` · root · depends on: S6
- Files: create `.github/workflows/mcp.yml` за зразком `.github/workflows/reviewer-core.yml`: `paths` `mcp/**` і сам workflow; `permissions: contents: read`; concurrency; `timeout-minutes: 10`; ті самі SHA-pinned `checkout`/`setup-node` (node 22, `cache-dependency-path: mcp/package-lock.json`); `npm ci`, `npm run typecheck`, `npm test`; lint немає (Q3)
- Skills: `security` (routing: `.github/workflows/*.yml`) · Hard rules: — · Insights: —
- Tests: — · Test mode: — — конфіг CI
- Verify: `cd mcp && npm ci && npm run typecheck && npm test`

### S8 — Документація · `doc-writer` · depends on: S7
- Files: create `mcp/README.md` (що це, 5 tools, як підключити, env, ручна перевірка, sequence-діаграма з §3); modify `TESTING.md` (рядок `mcp` у Suite map; рядок 3 «four independent packages» не переписувати — див. Q1), `README.md` (рядок `mcp/` у таблиці пакетів `README.md:12-18`)
- Skills: `mermaid-diagram` (routing) · Tests: — · Test mode: — — docs
- Verify: — (doc-writer нічого не запускає)

### C1 — Кроки caller'а (кожен — з окремого дозволу користувача; implementer їх не виконує)
- `mcp/CLAUDE.md` (новий, < 100 рядків: npm, stdout лише JSON-RPC, Zod 4 без `@devdigest/shared`, бюджет-тест, `skillNameFor` дубль) і `mcp/INSIGHTS.md` (новий файл з фіксованими розділами — потрібен дозвіл користувача, `engineering-insights` → Never).
- `.claude/skills/engineering-insights/SKILL.md` — рядок `mcp/**` → `mcp/INSIGHTS.md` у таблиці «Which file».
- Кореневий `CLAUDE.md` — Stack/Commands/Where things live/Conventions: **блокує Q1**.
- Опційно: `mcp` у `PACKAGES` `.claude/skills/pr-self-review/scripts/checks.mjs:464` (D7 typecheck) і rule для `mcp/src/**` у `routing.json`.

## 5. Skill map
| Path in this plan | Skills (routing.json) | Precedence / suppress |
|---|---|---|
| `mcp/src/**/*.ts`, `mcp/test/**/*.ts` (з імпортом `zod`) | `zod`; `typescript-expert` (лише з trigger `any`/`as unknown as`) | `onion-architecture` за аналогією (у routing його нема) |
| `mcp/tsconfig.json` | `typescript-expert` | — |
| `.github/workflows/mcp.yml` | `security` | suppress: «API has no authentication — loopback only» |
| `mcp/README.md` (з mermaid) | `mermaid-diagram` | max SUGGESTION |
| `.mcp.json`, `mcp/package.json` | — | — |

## 6. Final verification
- implementer: `cd mcp && npm run typecheck && npm test`
- caller / reviewers:
  1. Inspector — `npx @modelcontextprotocol/inspector mcp/node_modules/.bin/tsx mcp/src/main.ts`: сирий `tools/list` (порядок; чи немає `$schema` і комбінаторів, R2), виклик `list_agents` і `get_blast_radius`.
  2. Claude Code: `/mcp` → `devdigest` connected; `/context` → 5 tools з позначкою deferred, `instructions` видно.
  3. Live `run_agent_on_pr` на демо-PR — **платний** виклик OpenRouter; потрібні `./scripts/dev.sh` і ключ; після нього run видно в UI.
  4. `get_findings` з цим `run_id` і `detail:true`.
  `pnpm arch` / e2e цієї зміни не стосуються: `server/`, `client/` не змінюються.

## 7. Out of scope / Unchanged
- `server/**` (включно з `server/src/vendor/shared/**` і `server/src/modules/repo-intel/service.ts`), `client/**`, `reviewer-core/**`, `e2e/**` — U4.
- `server/src/modules/conventions/domain.ts` — `skillNameFor` лише копіюємо (D6).
- `docs/plans/2026-11-25-devdigest-mcp-research.md` — не редагувати.
- Поза scope: HTTP-транспорт і auth (U1); MCP Tasks; resources/prompts; `outputSchema`; новий маршрут blast radius (L04 HW); скасування run з MCP.

## 8. Open questions · Research needed
- **Q1 (блокує лише C1)** Кореневий `CLAUDE.md` має 99 рядків (ліміт < 100, `INSIGHTS.md` 2026-09-23). Рядок 3 там каже «Four independent packages», а правило «лише додавати рядки» не дає його змінити. Варіанти: (a) у корінь нічого, пакет описано в `mcp/CLAUDE.md` + `README.md`; (b) ви дозволяєте змінити «Four» → «Five» і додати 1 рядок у Where things live (вийде 100 рядків — тоді треба зняти ліміт); (c) ви дозволяєте стиснути наявні рядки. Те саме з `TESTING.md:3` для doc-writer.
- **Q2** Тексти для моделі англійською (D7, дешевше в токенах) — чи потрібна українська? На код це не впливає, лише на `descriptions.ts` і `errors.ts`.
- **Q3** ESLint для `mcp/`: `TESTING.md` → Conventions каже, що lint є в кожному пакеті, а U2 не містить `eslint`/`typescript-eslint`. Лишаємо без lint (план) чи додаємо dev-залежності й крок у CI?
- **Q4** Test-first недоступний: `test-writer-backend` пише лише в `server/`, `reviewer-core/`. Лишаємо implementer (план) чи caller розширює scope агента (`.claude/**`) до S2?
- **R1** (implementer може перевірити сам у `mcp/node_modules/@modelcontextprotocol/server/**/*.d.mts` після S1): де саме в `ctx` лежить `progressToken` (`ctx.mcpReq._meta?.progressToken`?) і точна форма `notifications/progress` для `ctx.mcpReq.notify`. Якщо в типах немає — до `researcher`; без цього progress у S5 вимкнено, решта працює.
- **R2** (caller, Inspector): чи кладе SDK 2.4.0 `$schema`/`additionalProperties` в `inputSchema` (research: «не перевірено»). Бюджет-тест їх дозволяє; токени міряємо через `/context`.

## 9. Review hand-off
- Architecture: новий пакет `mcp/` з власним onion (D1). Port `DevDigestApi` без cancel. Composition root — `src/main.ts`. З `server/` нічого не імпортується; `skillNameFor` скопійовано (D6). Транзакцій немає.
- Security: недовірений ввід (аргументи моделі) — у URL лише id з відповідей API; недовірені дані (findings, rules) повертаються моделі як поля JSON; `DEVDIGEST_API_URL` перевіряється на старті; секретів немає; платний `run_agent_on_pr` не додавати в allow-list permissions.
- Test-first: none (D12, Q4).
- Docs: S8 (`mcp/README.md`, `TESTING.md`, `README.md`); C1 — caller.

## Що станеться після затвердження
1. **caller** зберігає план у `docs/plans/2026-11-25-devdigest-mcp.md` (зберегти ≠ виконати).
2. **implementer** виконує S1–S7 і пише лише `mcp/**` (крім README), `.mcp.json`, `.github/workflows/mcp.yml`. S1 тягне пакети з npm registry; це безкоштовно, але потрібна мережа. Тести герметичні: без API і без LLM.
3. **doc-writer** виконує S8.
4. **caller** виконує C1 лише з окремого дозволу кожного пункту; корінь `CLAUDE.md` — після відповіді на Q1.
5. **caller** робить ручну перевірку з §6. Пункт 3 (live `run_agent_on_pr`) — платний OpenRouter-виклик; його запускати тільки з вашого OK.
6. Робота зупиняється перед комітом: нічого не комітимо й не пушимо без окремого дозволу.

## Відповіді на Q1–Q4 (користувач, 2026-11-25)
- **Q1 → (c) без зростання.** C1: у кореневому `CLAUDE.md` «Four» → «Five» (рядок 3), рядок `mcp/` у «Where things live», рядок команди `cd mcp && npm test | typecheck | lint` у Commands; щоб лишитися на 99 рядках, caller зливає дві короткі наявні лінії. Diff показати користувачу **до** запису. `TESTING.md:3` doc-writer правити не може — це теж крок caller'а з показом diff.
- **Q2 → англійська** для `instructions`, описів, помилок, `next` (D7 без змін).
- **Q3 → ESLint як у reviewer-core.**
  - S1: dev-залежності `eslint@^9.39.5` і `typescript-eslint@^8.71.0` (ті самі діапазони, що в `reviewer-core/package.json:24,27`).
  - S1: скрипт `"lint": "eslint ."`.
  - S1: `mcp/eslint.config.mjs` — копія `reviewer-core/eslint.config.mjs`. Ті самі три правила warn-only: `no-floating-promises`, `no-misused-promises`, `switch-exhaustiveness-check`. `ignores` звести до `node_modules/**`, `coverage/**`. `parserOptions.project` → `./tsconfig.json`, бо він уже містить і `src`, і `test`.
  - S7: крок `npm run lint` у `mcp.yml` після typecheck, як у `.github/workflows/reviewer-core.yml:50-51`.
  - Verify S1 доповнюється `npm run lint`.
- **Q4 → тести пише implementer** разом із кодом (D12 без змін; `.claude/` не чіпаємо).

## Поправки 2026-11-25 — звірка з `onion-architecture` і bootstrap (затверджено користувачем)
Ці поправки мають пріоритет над §1–§4. Де вони суперечать попередньому тексту, діє цей розділ.

Onion check — `mcp/` (замінює блок у §1)
  domain:   `src/domain/*` — схеми відповідей API, резолв, форматування, типи результатів сценаріїв, `ToolError` і будівники текстів із простих значень; імпортує лише `zod`
  ports:    `src/ports.ts` — `DevDigestApi` (без cancel) + `DevDigestApiError`
  services: `src/services/*` — сценарії «завантажити → вирішити → результат»; deps = порт + годинник; без MCP і без `node:*`
  edges:    `src/tools/*`, `src/server.ts` (MCP: Zod-інпут → один виклик сервісу → `ok`/`fail`); `src/adapters/http-api.ts` (fetch)
  wiring:   `src/main.ts`, лише він створює адаптер
  arch:     `test/architecture.test.ts` (A3), бо `pnpm arch` пакет `mcp/` не бачить

- **A1 Окремий шар сервісів** (змінює D1, S4, S5).
  - New `mcp/src/services/`:
    - `resolve-pr.ts` (перенесено з `tools/`);
    - `wait-for-run.ts` (перенесено з `src/`; S4 тепер створює його тут);
    - `list-agents.ts`, `run-agent-on-pr.ts`, `get-findings.ts`, `get-conventions.ts`.
  - Сервіси отримують deps `{ api, sleep, now, waitMs, pollMs }` і прості аргументи, а також опції `{ signal?: AbortSignal; onProgress?: (elapsedMs: number, totalMs: number) => void }`.
  - Сервіси повертають доменні типи результатів з `src/domain/results.ts`. Наприклад, `RunAgentResult = { status: 'done', … } | { status: 'running', run_id, agent, next }`.
  - Бізнес-помилки сервіси кидають як `ToolError`. `DevDigestApiError` пропускають далі, а ловлять лише там, де від неї залежить рішення (409 → reuse, D5).
  - Сервіси **не імпортують** `@modelcontextprotocol/*`, `ctx`, `tools/` і `adapters/`.
  - `mcp/src/tools/*.ts` — край. Кожен файл експортує визначення tool `{ name, description, inputSchema, annotations, handler }`, а handler робить: аргументи → один виклик сервісу → `ok(result)` / `fail(err, apiUrl)`.
  - Лише `tools/run-agent-on-pr.ts` знає про `ctx`: перетворює `ctx.mcpReq.signal` на `signal`, а `progressToken` + `ctx.mcpReq.notify` — на `onProgress`.
  - `tools/get-blast-radius.ts` лишається без сервісу (заглушка; «A layer must earn its place»).
  - `src/server.ts` реєструє визначення в порядку §3.
  - На діаграмі §3 «Tool» тепер означає дві ланки: `tools/run-agent-on-pr.ts` (край) → `services/run-agent-on-pr.ts` (сценарій) → `waitForRun`.
- **A2 `DevDigestApiError` → `mcp/src/ports.ts`** (змінює D2, S2, S3).
  - Це помилка контракту порту, а не домену.
  - У `domain/errors.ts` лишаються `ToolError` і будівники текстів із простих значень: `unreachableText(url)`, `httpErrorText(status, code, message)`, `forbiddenHostText(host)` тощо.
  - Перетворення `DevDigestApiError` → текст переходить у `tools/result.ts` (`fail`), бо domain не імпортує `ports.ts`.
  - Адаптер імпортує `ports.ts` (інтерфейс + клас помилки) і domain-схеми.
- **A3 Тест напрямку імпортів** `mcp/test/architecture.test.ts` (S5). Нових залежностей він не потребує.
  - Тест читає `src/**/*.ts` і витягає специфікатори з `import … from '…'`, `export … from '…'` та `import('…')`. Перевіряє правила:
    - `domain/**` → лише `zod` і файли з `domain/`;
    - `ports.ts` → лише `domain/`;
    - `services/**` → `domain/`, `ports.ts`, `services/`; ніколи `adapters/`, `tools/`, `server.ts`, `main.ts`, `@modelcontextprotocol/*`, `node:*`;
    - `tools/**`, `server.ts` → усе, крім `adapters/` і `main.ts`;
    - `adapters/**` → `domain/`, `ports.ts`, `zod`, `node:*`; ніколи `services/`, `tools/`, `server.ts`;
    - `adapters/` імпортує лише `main.ts`.
  - Функцію-перевірку покриває окремий кейс на синтетичному порушенні: тест має вміти впасти.
  - Verify S5 доповнюється `test/architecture.test.ts`.
- **Тести після A1** (змінює S5).
  - Новий `mcp/test/services.test.ts` — сервіси на `fake-api.ts` **без** MCP-клієнта. Сюди переїжджають усі бізнес-гілки з `tools.test.ts`:
    - помилки резолву, вимкнений агент;
    - 409 → `reused`;
    - межа очікування й abort;
    - failed/cancelled run і `OPENROUTER_API_KEY`;
    - стани конвенцій, формування findings.
  - `tools.test.ts` (через `InMemoryTransport`) перевіряє лише край:
    - назви й порядок у `tools/list`, анотації;
    - аргументи → сервіс;
    - рівно один text-блок без `\n`;
    - `isError` для `ToolError`, `DevDigestApiError` (кожен `kind`) і невідомої помилки;
    - progress лише з `progressToken`;
    - скасування клієнтом доходить до `signal`.
- **A4 `scripts/dev.sh`** (новий файл у S6, implementer).
  - Після `scripts/dev.sh:81` (install reviewer-core) додати:
    ```sh
    # Claude Code starts the devdigest MCP server from mcp/node_modules/.bin/tsx (.mcp.json);
    # without its deps the server shows as failed in /mcp. It uses npm.
    [ -d mcp/node_modules ] || { log "installing deps in mcp"; (cd mcp && npm ci); }
    ```
  - Verify S6 доповнюється `bash -n scripts/dev.sh`.
  - `doc-writer` у S8 згадує цей крок у `mcp/README.md` (свіжий клон: `./scripts/dev.sh` або `cd mcp && npm ci`).
- **«Що станеться після затвердження», п. 2:** implementer також змінює `scripts/dev.sh` (A4). Назву порту `DevDigestApi` не міняємо.

## Поправка A5 2026-11-25 — фінальні тексти для моделі (затверджено користувачем, брати дослівно)
- **Як використовувати.**
  - `mcp/src/descriptions.ts` містить рівно ці рядки: кожен блок нижче — це вміст одного string literal, без обгортки й без кінцевого переносу рядка.
  - Не перефразовувати, не скорочувати і не дописувати. Лапки, тире `—`, `~` і `<repo>` — як є.
  - Будь-яку зміну тексту вносимо лише новою поправкою плану.
  - `test/budget.test.ts` перевіряє ліміти. `plan-verifier` перевіряє дослівний збіг з цим розділом.
- **Довжини** (перевірено 2026-11-25):
  - `instructions` 366/400;
  - описи tools 163–284/300;
  - описи аргументів 39–66/80;
  - разом ≈ 1 700 символів (≈ 430 токенів).

`INSTRUCTIONS` (server `instructions`):
```text
DevDigest: local AI pull-request review — reviewer agents, review findings and verdicts, repo coding conventions. Use these tools to review a PR, read the findings of a past review run, or check a repo's conventions. Address a PR as repo "owner/name" + pr number. Start with list_agents for agent ids; run_agent_on_pr starts a paid review and waits for its findings.
```

`list_agents` — description (аргументів немає):
```text
List the AI reviewer agents configured in DevDigest: id, name, one-line focus, model, enabled. Call this first to get a valid agent id or name for run_agent_on_pr.
```

`run_agent_on_pr` — description:
```text
Review a pull request with one DevDigest agent and return the result: verdict, score and findings (severity, file:line, title). Paid LLM call; each call starts a new run. Waits up to ~100 s; if still running, returns status "running" + run_id, then call get_findings with that run_id.
```

`get_findings` — description:
```text
Get the verdict and findings of DevDigest review runs on a pull request. Without run_id: the latest review of each agent; with run_id: that run. Findings are short (severity, file:line, title); detail=true adds rationale and suggestion.
```

`get_conventions` — description:
```text
Get a repo's accepted coding conventions (the <repo>-conventions skill from DevDigest's conventions scan): category, rule and evidence file:line. Use before writing or reviewing code in that repo.
```

`get_blast_radius` — description:
```text
STUB, not implemented yet: will map a PR's impact (changed symbols, callers, endpoints). Always returns an error for now; use get_findings or get_conventions instead.
```

Описи аргументів (`.describe()`). Один текст на аргумент, однаковий у всіх tools, де аргумент є:

| Аргумент | Tools | `.describe()` |
|---|---|---|
| `repo` | `run_agent_on_pr`, `get_findings`, `get_conventions`, `get_blast_radius` | `GitHub repo as "owner/name", e.g. "acme/shop-api"` |
| `pr` | `run_agent_on_pr`, `get_findings`, `get_blast_radius` | `Pull request number on GitHub, e.g. 485` |
| `agent` | `run_agent_on_pr` | `Agent id or exact name from list_agents` |
| `run_id` | `get_findings` | `Run id from run_agent_on_pr; omit for the latest review per agent` |
| `min_severity` | `get_findings` | `Lowest severity to include; default SUGGESTION (all)` |
| `detail` | `get_findings` | `true adds rationale and suggestion to each finding (longer output)` |

- **Узгодженість із кодом.** Тексти обіцяють поведінку, яку план уже вимагає:
  - чекання ~100 с і `status "running"` + `run_id` — D3;
  - кожен виклик створює новий run — D5 (крім `reused` при 409, коли run цього агента вже йде);
  - `agent` приймає id або назву — D10;
  - без `run_id` повертається останнє рев'ю кожного агента — §3;
  - дефолт `min_severity` — `SUGGESTION`.

  Якщо реалізація змушує відійти від цієї поведінки, `implementer` зупиняється і пише про це в **Deviations**, а не міняє текст.

## Поправка A6 2026-11-25 — за результатами рев'ю (затверджено користувачем)
Джерела: звіти `architecture-reviewer` (APPROVE WITH WARNINGS, 2 WARNING) і `plan-verifier` (формально FAIL через 2 відхилення, met 28 з 31).

- **A6.1 Прийняті відхилення implementer'а** (замінюють формулювання A1 і S5):
  - Кожен `mcp/src/tools/<name>.ts` експортує фабрику `<name>Tool(deps): ToolDefinition`. Спільний `mcp/src/tools/define.ts` дає `defineTool` (реєстрація через `StandardSchemaWithJSON` і повторний `parse` аргументів замість cast).
  - `createServer({ services, apiUrl })`, де `services: ServiceDeps` — `mcp/src/services/deps.ts` (`waitMs`/`pollMs` обов'язкові; значення збирає `main.ts`).
  - Допоміжні файли `mcp/src/domain/results.ts`, `mcp/src/services/deps.ts`, `mcp/test/helpers/fixtures.ts` — частина плану.
- **A6.2 Затверджені тексти для моделі** (дослівно, як A5; живуть у `mcp/src/domain/errors.ts` і `mcp/src/services/run-agent-on-pr.ts`):
  - `stillRunningNext`: `Still running. Call get_findings with repo, pr and run_id "<id>" in ~30 s.`
  - `reviewRunningNext`: `A run is in progress. Call get_findings again in ~30 s.`
  - `conventionsScanRunningNote`: `A newer scan is running; the list may change.`
  - `conventionsScanFailedNote`: `The latest scan failed; the list is from an earlier scan.`
  - порожня відповідь `startReview`: `DevDigest started no run. Retry run_agent_on_pr.`
- **A6.3 Виправлення WARNING з `architecture-reviewer`** (нові вимоги):
  - **R-A1 (D4)** — `runAgentOnPr` не стартує платний run після abort. Перед `api.startReview` стоїть перевірка `opts.signal?.aborted`; якщо скасовано — `ToolError`, POST не надсилається. Тест у `mcp/test/services.test.ts`: abort до старту → `startReview` не викликано.
  - **R-A2 (A3)** — `mcp/test/architecture.test.ts` класифікує шари явно. `edge` = `tools/**`, `server.ts`, `descriptions.ts`. Невідомий шлях у `src/` — порушення, і тест падає. Імпорт каталогу `adapters` (без слеша або через index) рахується як `adapters`. Синтетичні кейси: невідомий каталог і `'../adapters'`.
- Залежності: `typescript-eslint ^8.74.0` замість `^8.71.0` (так поставив `npm install`) прийнято.
- Ручна перевірка §6.2–§6.4 (`/mcp`, `/context`, живий платний `run_agent_on_pr`) — користувач робить сам у новій сесії Claude Code.
- **A6.4 Виконано 2026-11-25.** R-A1 і R-A2 закрито (`mcp/src/services/run-agent-on-pr.ts:33`, `mcp/test/architecture.test.ts:18-27`), 80 тестів зелені.
  - Новий текст R-A1 (`cancelledBeforeStartText`): `The call was cancelled before the review started; no run was created.`
  - Ручна перевірка caller'а: тимчасовий файл у невідомому каталозі `src/` валить тест архітектури.
  - Безкоштовні живі виклики через stdio (read-only tools і помилки резолву) проти API :3001 відповідають §3.

## Поправка A7 2026-11-29 — сервер запускається лише на вимогу (рішення користувача)
Користувач: сервер не має підніматися разом із застосунком через наші скрипти, лише окремо й тоді, коли потрібен. Ця поправка має пріоритет над S6, A4 і §6.

- **Автозапуск прибрано.**
  - Кореневий `.mcp.json` видалено.
  - `enabledMcpjsonServers` прибрано з `.claude/settings.json`; allow-правила для чотирьох read-only tools лишаються.
  - Звичайний `claude` у репо `devdigest` не завантажує (`claude mcp list` перевірено).
- **A4 скасовано.** `scripts/dev.sh` знову ідентичний `HEAD`: він не встановлює залежності `mcp/` і не запускає сервер.
- **Новий запуск — `scripts/claude-mcp.sh [claude args]`.**
  - Перевіряє Node ≥ 22, `npm`, `claude`; за відсутності `mcp/node_modules/.bin/tsx` робить `npm ci` у `mcp/`.
  - Перевіряє `GET $DEVDIGEST_API_URL/health`: якщо API недоступний — попереджає, але все одно запускає.
  - Виконує `exec claude --mcp-config '<json>'` з одним stdio-сервером `devdigest`. Шляхи абсолютні, JSON будує `node`. Конфіг живе лише цю сесію.
  - `--check` лише друкує конфіг.
  - Перевірено: `claude -p --mcp-config` із конфігом скрипта (запущений з `/tmp`) викликав `list_agents` і отримав очікувану помилку «API is not reachable», бо API був вимкнений.
- **Документація.**
  - Нова інструкція з нуля — `mcp/docs/setup.md`.
  - Оновлено «Connect to Claude Code» у `mcp/README.md`, Gotchas у `mcp/CLAUDE.md`, а в кореневому `CLAUDE.md` рядки Commands і Where things live (досі 99 рядків).

## Поправка A8 2026-11-29 — варіант A1: `.mcp.json` у проєкті, схвалення на першому `claude` (рішення користувача)
Користувач хоче запускати просто `claude`, без окремого скрипта. При цьому сервер має бути або на запит, або підключений автоматично. З варіантів A1 (запит), A2 (автосхвалення в `settings.local.json`), A3 (автосхвалення в `settings.json`), A4 (`disabledMcpjsonServers`), B (`claude mcp add -s local`), C (user scope) і D (плагін) обрано **A1**. Ця поправка замінює A7 у частині запуску.

- **Повернуто кореневий `.mcp.json`** — той самий stdio-сервер `devdigest` з `${CLAUDE_PROJECT_DIR:-.}` і `DEVDIGEST_API_URL`, без `alwaysLoad`.
- **Автосхвалення немає ніде.** `.claude/settings.json` містить лише allow-правила для чотирьох read-only tools; `enabledMcpjsonServers` немає ні там, ні в `.claude/settings.local.json`. Тому `claude mcp get devdigest` показує `⏸ Pending approval (run claude to approve)` (перевірено 2026-11-29). Перший `claude` питає, вибір зберігається для проєкту; `claude mcp reset-project-choices` скидає його.
- **`scripts/claude-mcp.sh` видалено.** Разом із `.mcp.json` він дав би другий сервер з тією ж назвою `devdigest`.
- **`scripts/dev.sh` лишається без `mcp/`** (A7 у цій частині чинна). На свіжому клоні — `cd mcp && npm ci`.
- **Документацію оновлено.** `mcp/docs/setup.md` переписано під A1; оновлено розділ Connect у `mcp/README.md`, Gotchas у `mcp/CLAUDE.md` і два рядки в кореневому `CLAUDE.md` (99 рядків).

## Поправка A9 2026-11-29 — `get_blast_radius` замість заглушки (затверджено користувачем, брати дослівно)
Джерело: план [`2026-11-29-blast-radius.md`](2026-11-29-blast-radius.md), крок S8 і рішення D9 (схвалено користувачем 2026-11-29). Ця поправка дозволяє змінити опис `get_blast_radius` у `mcp/src/descriptions.ts` (`mcp/CLAUDE.md`, Token budget) і замінює текст заглушки з A5. `INSTRUCTIONS`, решта описів tools і описи аргументів не змінюються.

- **Як використовувати** — як A5: кожен блок нижче — вміст одного string literal, без обгортки, без перефразування; `${…}` — підстановки значень. `plan-verifier` перевіряє дослівний збіг з цим розділом.
- **Опис тула `get_blast_radius`** (274/300 символів):

  ```text
  Map what a pull request can break, read from DevDigest's repo index (no LLM): changed symbols, their direct callers as file:line, and the HTTP endpoints and crons that depend on them. Same data as the PR's Overview tab. If degraded is true the index is partial; follow note.
  ```
- **Тексти `note`** для `degraded: true` — `blastNoteText(reason, repo, pr, repoId)` у `mcp/src/domain/errors.ts`; `blastRadiusText` видаляється. Тул повертає JSON роута `GET /pulls/:id/blast` плюс `note`, без `isError` (D9).
  - `index_partial`:

    ```text
    Index of ${repo} is partial; some callers may be missing. Resync it (POST /repos/${repoId}/resync on the DevDigest API), wait ~1 min, retry.
    ```
  - `index_failed`:

    ```text
    Indexing ${repo} failed; callers come from a text search. Resync it (POST /repos/${repoId}/resync on the DevDigest API), wait ~1 min, retry.
    ```
  - `no_data`:

    ```text
    ${repo} has no repo index (no local clone or never indexed); callers are missing. Re-add the repo in DevDigest to clone and index it.
    ```
  - `repo_too_large`:

    ```text
    ${repo} is too large to index fully; the map is partial. Use get_findings for this PR.
    ```
  - `flag_off`:

    ```text
    Repo intelligence is off on the DevDigest API (REPO_INTEL_ENABLED=false). Turn it on, restart the API, retry.
    ```
  - `no_pr_files`:

    ```text
    No changed files stored for PR ${pr} of ${repo}. Open the PR in DevDigest once to sync its files, then retry.
    ```
- `READ_ONLY` (`readOnlyHint: true`) лишається. Тест `mcp/test/budget.test.ts` замість «the stub says so first» перевіряє: опис ≤ 300 символів і не починається з `STUB`.
