# Research: `devdigest-mcp` server (L04)

Дайджест перед планом MCP-сервера з п'ятьма tools: `list_agents`, `run_review`, `get_findings`,
`get_conventions`, `get_blast_radius` (заглушка). Зібрано 2026-11-25. Позначки: **W** — доказ із вебу
(посилання в кінці), **[code]** — факт із репо станом на `94d63e2` (гілка `module/L04`), **[ctx]** — що
видно в контексті самої сесії Claude Code. Плану ще немає: цей файл — тільки research.

## Висновки (коротко)

1. **На старті чату Claude Code вантажить лише назви tools і `instructions` сервера.** Схеми й описи
   підвантажуються через ToolSearch, коли модель їх шукає (tool search увімкнено за замовчуванням) (W1).
   Для п'яти tools це ~50 токенів на назви плюс текст `instructions`. Тому головний важіль —
   **короткі `instructions`** (вони в system prompt завжди) і **не вмикати `alwaysLoad`**.
2. **Окремий пакет `mcp/` + stdio + тонкий HTTP-клієнт до API на :3001.** Сервер не має власного доступу
   до БД. Причини — розділ «Де живе сервер»: Zod 4 у SDK v2 проти Zod 3 у репо, а також reaper і
   in-memory RunBus API розраховані на один інстанс.
3. **SDK:** `@modelcontextprotocol/server` 2.4.0 (протокол 2026-07-28, `serveStdio` сам обслуговує і
   клієнтів 2025 року). Він потребує **Zod ≥ 4.2** (W5, W6).
4. **`run_review` не блокує.** Як і `POST /pulls/:id/review`, він повертає `run_id`, а результат читає
   `get_findings`. Інакше виклик довше 2 хв Claude Code сам переносить у фон (W1).
5. **Відповіді tools — компактний текст з лімітами.** Для findings за замовчуванням тільки
   severity · `file:line` · title, без rationale. Поріг Claude Code — 25K токенів / 50K символів, понад
   нього результат іде у файл (W1).

## Токени на старті чату — що саме коштує

| Що | Коли потрапляє в контекст | Скільки | Важіль |
|---|---|---|---|
| Назви tools (`mcp__devdigest__list_agents`, …) | завжди, у списку deferred tools | ~10 токенів × 5 | короткі назви; без дубля префікса (`devdigest_list_agents` дасть `mcp__devdigest__devdigest_…`) |
| `instructions` сервера | завжди, розділ «MCP Server Instructions» у system prompt [ctx] | ≤ 4 096 символів, далі обрізається (W1) | 2–4 речення, ~300–400 символів |
| Опис + `inputSchema` кожного tool | лише після ToolSearch або з `alwaysLoad` (W1) | оцінка ~150–250 токенів на tool, ~1K на всі п'ять (не виміряно) | плоска схема, короткі `.describe()`, ключові слова на початку опису |
| Результати викликів | на кожен виклик | warning > 10K токенів, ліміт 25K, понад 50K символів — у файл (W1) | `limit`, `min_severity`, concise за замовчуванням, без pretty-print JSON |
| Polling `get_findings` | на кожен повтор | кожен виклик = вхід + вихід | серверне очікування `wait_seconds` замість частого опитування моделлю |

- **W1:** «Only tool names and server instructions load at session start». У цій сесії те саме видно
  наочно [ctx]: MCP-tools перелічено тільки назвами («deferred tools … via ToolSearch»), а
  `instructions` connector'а Claude Docs стоять повним текстом у system prompt.
- **W1, `ENABLE_TOOL_SEARCH`:**
  - не задано або `true` — усі MCP-tools deferred;
  - `auto` / `auto:N` — tools вантажаться одразу, поки разом < 10% (або N%) контексту;
  - `false` — вимкнено.
- **W1, `alwaysLoad`:** `"alwaysLoad": true` на сервері в `.mcp.json` або `_meta["anthropic/alwaysLoad"]` на
  tool вантажить схеми одразу. Тоді старт чекає на сервер (до 5 с). Для низьких токенів на старті не
  ставимо.
- **W1, ліміти довжини:**
  - `instructions` і опис tool, що вантажиться одразу, — 4 096 символів;
  - опис tool через tool search — 16 384 символи.
  - ToolSearch матчить запит лише по перших 4 096 символах опису, тож пошукові слова — на початок.
- **W1, як `instructions` допомагають пошуку:** з tool search `instructions` підказують моделі, *коли*
  шукати tools сервера. Треба описати: категорію задач, коли шукати і ключові можливості.
- **W3 (spec 2026-07-28):** `tools/list` SHOULD мати детермінований порядок, бо від цього залежить prompt
  cache. Список не міняємо під час сесії (`list_changed` не потрібен).
- **W1, схеми:**
  - `anyOf`/`oneOf`/`allOf` у корені `inputSchema` Claude Code сплющує і **дописує речення в опис** —
    зайві токени й ризик помилок. Тільки плоский `z.object`.
  - Назва властивості — 1–64 символи `[A-Za-z0-9_.-]`, інакше tool виключається.
  - Повна назва `mcp__<server>__<tool>` ≤ 128 символів.
- **Resources/prompts:** якщо сервер оголошує `resources`, Claude Code додає tools для list/read resources
  (W1). Для п'яти tools ні resources, ні prompts не потрібні, тож capability не оголошуємо.
- **Не перевірено:**
  - чи передає Claude Code моделі `outputSchema`;
  - чи SDK лишає `$schema` у згенерованій JSON Schema.
  Перевірити на першому tool: MCP Inspector (сирий `tools/list`) і `/context` у Claude Code (рядок MCP
  tools, позначка `deferred`).

## Best practices для tools (Anthropic, W2)

- **Мало tools під workflow, а не обгортка кожного endpoint.** П'ять tools — нормально. Не робимо окремих
  `list_repos` / `list_pulls`: `repo` і `pr_number` резолвляться всередині.
- **Людські ідентифікатори замість UUID.** PR у DevDigest адресується внутрішнім UUID (`/pulls/:id`)
  [code `server/src/modules/pulls/routes.ts:41`]. Модель у Claude Code знає `owner/name` і номер PR, тож
  інпут — `repo: "owner/name"` + `pr_number`. Сервер резолвить їх через `GET /repos` (`full_name`) і
  `GET /repos/:id/pulls` (`number`) [code `server/src/vendor/shared/contracts/platform.ts:141`, `:158`].
- **Однозначні назви параметрів:** `agent_id`, `run_id`, `pr_number`, а не `agent`, `id`, `pr`.
- **Concise / detailed.** У прикладі Slack 72 токени проти 206. Для findings: `detail: false` за
  замовчуванням (severity · `file:line` · title · id), `true` додає rationale та suggestion.
- **Ліміти й пагінація з розумними дефолтами.** При обрізанні — підказка, як звузити запит
  (`min_severity`, `limit`).
- **Помилки — дієві й з прикладом.** Наприклад: «PR #485 не імпортовано в DevDigest для `owner/name` — імпортуй
  PR у UI або перевір номер» чи «API недоступний на http://localhost:3001 — запусти `./scripts/dev.sh`».
- **Помилки валідації й бізнес-логіки — `isError: true` у результаті, не JSON-RPC error.** Так модель
  може виправитися (W3). Текст помилки > ~11K символів Claude Code обрізає до перших і останніх 5K (W1).
- **Анотації (W1, W3):**
  - `readOnlyHint: true` на `list_agents`, `get_findings`, `get_conventions`, `get_blast_radius` —
    Claude Code запускає такі виклики паралельно;
  - `run_review`: `readOnlyHint: false`, `idempotentHint: false` (кожен виклик — новий платний run),
    `openWorldHint: true`.
  - Анотації для клієнта «untrusted», тож це підказка, а не захист.
- **Оцінювати на реальних задачах.** W2 радить eval-цикл. Для L04 вистачить ручної перевірки в
  Claude Code + `/context`; eval-pipeline — це L06.

## Де живе сервер — варіанти

| | A. Пакет `mcp/`, stdio, HTTP-клієнт до API ✔ | B. Stdio-entry всередині `server/`, свій Container | C. Streamable HTTP `/mcp` у Fastify API |
|---|---|---|---|
| Залежності | свій `package.json` і lockfile, Zod 4 + SDK v2 | SDK v2 хоче Zod ≥ 4.2, у `server/` Zod 3.25.76 [code `server/node_modules/zod/package.json`] → лише SDK v1 (1.32.2, `zod ^3.25 \|\| ^4`) | те саме, що B, + `@modelcontextprotocol/fastify` 2.0.1 (peer `fastify ^5.2`) |
| Run lifecycle | через API: rate limit 10/хв на review, RunBus/SSE, UI бачить run | **конфлікт**: run виконується в MCP-процесі, RunBus in-memory, UI-SSE його не бачить; boot-reaper API позначає `running` runs як `failed`, бо вважає, що інстанс один [code `server/src/app.ts:106-121`] | in-process, конфліктів немає |
| Потрібен запущений API | так | ні (але тягне весь Container і БД) | так |
| Безпека | без мережевого порту; API і так `LocalNoAuthProvider` [code `server/src/modules/_shared/context.ts:12`] | доступ до БД напряму | localhost HTTP: перевірка Origin / DNS rebinding, auth |
| Onion | окремий driving adapter поза `server/` | новий composition root | ще один driving adapter поряд із routes |

- README прямо називає L04 «`devdigest-mcp` server» [code `README.md:85`]. Це узгоджується з окремим пакетом.
- Корінний `CLAUDE.md` каже «Four independent packages». Варіант A робить п'ятий: правити `CLAUDE.md`
  (stack, commands, where things live) і обрати package manager.
- Типи відповідей API можна брати з `@devdigest/shared` лише через `import type`, як reviewer-core читає
  server-копію. Runtime-імпорту Zod 3 схем у Zod 4 пакет не робимо. Інпут-схеми tools — власні, бо вони
  інші за формою (`repo` + `pr_number` замість UUID).

## Tools — що є в API і чого бракує

| Tool | API сьогодні | Нотатки |
|---|---|---|
| `list_agents` | `GET /agents` → `Agent[]` [code `server/src/modules/agents/routes.ts:48`] | віддавати id, name, description, model, enabled, skill_count; **не** `system_prompt` (великий) |
| `run_review` | `POST /pulls/:id/review` `{ agentId? , all? }` → `{ runs, reviews: [] }`, fire-and-forget, rate limit 10/хв [code `server/src/modules/reviews/routes.ts:39`, `server/src/vendor/shared/contracts/platform.ts:272`] | `agent_id` опційний: без нього `all: true`, тобто кілька платних LLM-викликів. Варто прописати в описі tool |
| `get_findings` | `GET /pulls/:id/reviews` → `ReviewRecord[]` з `run_id` і `findings`; статус — `GET /pulls/:id/runs` [code `server/src/modules/reviews/routes.ts:166`, `:201`] | маршруту `run → findings` немає, і `RunTrace` не має pr id [code `server/src/vendor/shared/contracts/trace.ts:91`]. Тому інпут `repo` + `pr_number` + опційний `run_id`, фільтр на MCP-боці. Альтернатива — новий маршрут `GET /runs/:id/review` (зміна контракту) |
| `get_conventions` | `GET /repos/:id/conventions` → `ConventionsState` (усі кандидати + `evidence_snippet`) [code `server/src/modules/conventions/routes.ts:55`] | за замовчуванням тільки `status: accepted`, без snippet; статуси `pending/accepted/rejected` [code `server/src/vendor/shared/contracts/knowledge.ts:305`] |
| `get_blast_radius` | маршруту немає; фасад `repoIntel.getBlastRadius(repoId, files)` уже реалізований (best-effort, `degraded: true` без індексу) [code `server/src/modules/repo-intel/service.ts:220`] | заглушка: `isError: true` + «ще не реалізовано, буде в L04 Blast Radius». Опис tool короткий, щоб модель не кликала його даремно |

- **Глобальний rate limit API — 120/хв** [code `server/src/app.ts:173-175`]. Агресивний polling
  `get_findings` упреться в нього. `wait_seconds` (сервер сам опитує `/pulls/:id/runs` раз на кілька
  секунд, ≤ 60 с) зменшує і токени, і запити.

## Довгі виклики (`run_review`)

- Review триває десятки секунд: OpenRouter-клієнт має 90 с на спробу, conventions-скан бачили 84 с
  [code `INSIGHTS.md:73`].
- **W1, таймаути Claude Code:**
  - `MCP_TOOL_TIMEOUT` (за замовчуванням ~28 год) і per-server `timeout` у `.mcp.json`;
  - idle timeout для stdio — 30 хв, скидається прогресом;
  - виклик > 2 хв переходить у фоновий task (`CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS`).
- **W1/W3, MCP Tasks.** Це офіційне розширення `io.modelcontextprotocol/tasks` протоколу 2026-07-28:
  `resultType: "task"`, `tasks/get`, Claude Code ≥ 2.1.304, тільки v2-runtime. З
  `MCP_SDK_GENERATION=v1` або `MCP_PROTOCOL_NEGOTIATION=legacy` не працює. Для L04 це зайва складність.
- **Рекомендація.** `run_review` одразу повертає `run_id` для кожного агента і статус `running`.
  `get_findings` на незавершеному run каже `running` і пропонує повторити з `wait_seconds`. Це збігається
  з поточним контрактом API («Runs are fire-and-forget») [code `server/src/vendor/shared/contracts/review-api.ts:44-48`].

## Протокол і SDK (стан на 2026-11-25)

- **W4, spec 2026-07-28.**
  - Stateless: немає `initialize` і `Mcp-Session-Id`; версія й capabilities їдуть у `_meta` кожного
    запиту.
  - Новий `server/discover`; обов'язковий `resultType`.
  - Logging, Sampling і Roots — deprecated. Логи — у `stderr`.
  - `ttlMs` / `cacheScope` на list-результатах.
- **W5, W6, TS SDK v2.**
  - Пакети `@modelcontextprotocol/server` | `client` | `core` + адаптери `express` / `hono` / `fastify` /
    `node`. Node ≥ 20, ESM.
  - «Zod v3 is no longer supported». Потрібен Zod ≥ 4.2: 4.0–4.1 губить `.describe()`, а
    `zod/v4`-subpath із 3.25 не компілюється.
  - `registerTool(name, { title, description, inputSchema, outputSchema, annotations, _meta, icons }, cb)`.
    Варіадичний `.tool()` видалено.
  - `McpServer(serverInfo, { instructions, capabilities, … })`: `instructions?: string`
    [перевірено в `.d.mts` пакета 2.4.0].
  - `serveStdio(factory, { legacy: 'serve' | 'reject' })`. За замовчуванням `'serve'` обслуговує і
    клієнтів 2025 року.
  - З типізованим `outputSchema` SDK вимагає `structuredContent` і, якщо `content` не задано, сам
    дублює його JSON у текстовий блок.
- **W1, runtimes у Claude Code.** v1-runtime працює на SDK 1.x, v2-runtime — на SDK 2.0 з протоколом
  2026-07-28. Stdio-сервер, що падає на новому handshake, Claude Code пропускає на 7 днів. Сервер на
  SDK v2 з `serveStdio` працює з обома.
- **W1, старт процесу.** Якщо stdio-сервер стартує > 3 с, Claude Code радить запускати встановлений
  бінарник, а не `npx`. Тож команда — `mcp/node_modules/.bin/tsx` або зібраний `dist`, не `npx`.
- **stdout — тільки JSON-RPC** (W6). Один `console.log` ламає потік, логувати лише в `console.error`.
- **Налаштування в Claude Code (W1).**
  - Project scope: `.mcp.json` у корені репо, комітиться. При першому запуску Claude Code питає дозвіл.
  - `${CLAUDE_PROJECT_DIR:-.}` для шляхів і `env` для `DEVDIGEST_API_URL` (дефолт
    `http://localhost:3001`).
  - Альтернатива — зашити сервер у плагін (`plugins/…/.mcp.json`, `${CLAUDE_PLUGIN_ROOT}`). Тоді назви
    стають `mcp__plugin_<plugin>_<server>__<tool>`; це ближче до L08.
- **W1, Skills over MCP** (beta, ≥ 2.1.331). Сервер може віддавати skills, але їхні описи теж
  вантажаться на старті. Для L04 не потрібно.

## Безпека

- **Prompt injection через дані.** Rationale, suggestions і conventions виростають із коду PR, тобто з
  недовірених даних, і повертаються моделі Claude Code. Віддавати їх як дані (поля, `file:line`), без
  інструкцій від сервера. Пам'ятати, що intent-джерела можуть тягнути приватні issue
  [code `server/INSIGHTS.md:178`].
- **Вартість.** `run_review` — платні LLM-виклики. Не додавати його в allow-list permissions; read-only
  tools можна. Опис `run_review` має згадувати вартість і те, що без `agent_id` запускаються всі
  увімкнені агенти.
- **Секрети.** MCP-серверу ключі не потрібні: OpenRouter-ключ тримає API (`~/.devdigest/secrets.json`).
  У `.mcp.json` — тільки URL API.
- **W3:** сервер MUST валідувати інпут, мати rate limit і санітизувати вивід. Rate limit уже є на API.

## Відкриті питання (для плану)

1. **Q1 — де живе сервер:** A (окремий `mcp/`, рекомендовано), B чи C. Якщо A — npm чи pnpm?
2. **Q2 — `get_findings`:** інпут `repo` + `pr_number` (+ `run_id`) на наявних маршрутах, чи новий маршрут
   `GET /runs/:id/review` і інпут лише `run_id`?
3. **Q3 — `run_review` без `agent_id`:** запускати всі увімкнені агенти (`all: true`) чи вимагати
   `agent_id`?
4. **Q4 — «conventions»:** це прийняті кандидати (`GET /repos/:id/conventions`, `accepted`) чи тіло skill
   `<repo>-conventions`? Перше працює без ручного створення skill.
5. **Q5 — `repo` за замовчуванням:** брати `owner/name` з `git remote` у `CLAUDE_PROJECT_DIR`, щоб модель
   не передавала його щоразу? Плюс — менше параметрів; мінус — неявна поведінка.

## Не знайдено / не перевірено

- Офіційно, що саме Claude Code віддає моделі, коли є і `content`, і `structuredContent`.
  - Є закритий issue, де `structuredContent` перекривав `content`, позначений resolved 2026-05-19 (W7).
  - Звідси рекомендація: без `outputSchema` у першій версії, лише компактний `content`.
- Точна кількість токенів визначень п'яти tools. Оцінка ~1K; виміряти `/context` після першого прототипу.

## Links

- W1 — Claude Code, «Connect Claude Code to tools via MCP»: tool search, output limits, `alwaysLoad`,
  timeouts, tasks, runtimes, plugins — https://code.claude.com/docs/en/mcp
- W2 — Anthropic Engineering, «Writing effective tools for agents — with agents» —
  https://www.anthropic.com/engineering/writing-tools-for-agents
- W3 — MCP spec 2026-07-28, Tools — https://modelcontextprotocol.io/specification/2026-07-28/server/tools
- W4 — MCP spec 2026-07-28, Key changes — https://modelcontextprotocol.io/specification/2026-07-28/changelog
- W5 — TS SDK v2, Upgrade to v2 — https://ts.sdk.modelcontextprotocol.io/v2/migration/upgrade-to-v2.html
- W6 — TS SDK v2, Build a server / Legacy clients / McpServer API —
  https://ts.sdk.modelcontextprotocol.io/v2/get-started/first-server.html ·
  https://ts.sdk.modelcontextprotocol.io/v2/serving/legacy-clients.html ·
  https://ts.sdk.modelcontextprotocol.io/v2/api/@modelcontextprotocol/server/server/mcp.html
- W7 — issue «MCP: structuredContent overrides content field» —
  https://claudeissues.com/issue/59480-bug-mcp-structuredcontent-overrides-content-field-losing-actual-tool-response
- npm (2026-11-25): `@modelcontextprotocol/server` 2.4.0 (`zod ^4.2.0`, node ≥ 20) ·
  `@modelcontextprotocol/sdk` 1.32.2 (`zod ^3.25 || ^4.0`) · `@modelcontextprotocol/fastify` 2.0.1 ·
  `@modelcontextprotocol/inspector` 2.16.0
