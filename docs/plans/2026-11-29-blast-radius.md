# План: Blast Radius (L04 HW) — карта впливу PR на Overview і в MCP

**Status:** approved — схвалено користувачем 2026-11-29; виконання — в окремій сесії; не закомічено.
**Branch:** `module/L04-HW` (головний checkout) · **Research:** [2026-11-29-blast-radius-research.md](2026-11-29-blast-radius-research.md)
**Specs:** [`server/specs/07-blast-radius.md`](../../server/specs/07-blast-radius.md) (API + мапінг) ·
[`client/specs/07-blast-radius.md`](../../client/specs/07-blast-radius.md) (UI)

## Context

Рев'юер бачить diff, але не бачить, що ще в репозиторії може зачепити ця зміна. repo-intel уже порахував цю карту під
час індексації: `repoIntel.getBlastRadius(repoId, changedFiles)`. Проте немає ні роута, ні модуля `blast/`, ні блоку на
Overview, а MCP-тул `get_blast_radius` поки заглушка. Фіча читає готові дані, нічого не перераховує й не викликає
модель. Вона показує карту людині на вкладці Overview, а Claude Code — через MCP.

Головна сесія зібрала research (текст задачі, опис макетів, факти з коду, стан dev-БД). Рішення U1–U4 користувач
ухвалив до брифу. План склав `planner` (Opus, 12,4 хв, 66 викликів інструментів).

## Рішення користувача

| # | Рішення |
|---|---|
| U1 | UI = P1 + дерево, що згортається (перший символ розгорнутий). Без перемикача Tree/Graph, графа і «Prior PRs» |
| U2 | Картка стоїть поруч з `IntentCard` у двоколонковому ряду (на вузькій ширині — стовпчиком). `IntentCard` не змінюється |
| U3 | Неповний індекс: повідомлення з причиною плюс часткові дані. Кнопки Re-index немає |
| U4 | Тестовий PR для live-перевірок і відео обере користувач (`<TEST_PR>` у §6). Деградований сценарій — seeded `acme/payments-api` #482 |

Рішення планера D1–D10 — нижче, у §2 Development Plan.

## Перевірка головною сесією (2026-11-29)

- **Звірено з кодом.** Усі ці посилання плану існують і кажуть те, що стверджує план:
  - `pullInWorkspace` (`server/src/modules/pulls/ports.ts:6`);
  - `ContainerOverrides.repoIntel` (`server/src/platform/container.ts:70`);
  - шаблон `prDiffs` (`container.ts:164-169`);
  - `IdParams` (`server/src/modules/_shared/schemas.ts:11`);
  - `PrIntentState` у `review-api.ts:86`;
  - іконка `Workflow` (`client/src/vendor/ui/icons.tsx:79`);
  - ключ `brief.block.blast` (`client/messages/en/brief.json:4`);
  - `prKeys` (`client/src/lib/hooks/keys.ts:8`);
  - `pullNotFoundText` (`mcp/src/domain/errors.ts:39`);
  - скрипт `inspect:cli` (`mcp/package.json:16`);
  - тест заглушки (`mcp/test/budget.test.ts:35-38`);
  - заборона `docs/plans/**` для doc-writer (`.claude/agents/doc-writer.md:34`);
  - `server/README.md:9`, `:85`;
  - Overview у `client/specs/pages.md:90-91`.
- **Уточнення цитати.** D8 посилається на `pulls/service.ts:50-51`. Запис `pr_files` під час `GET /pulls/:id` —
  це `replaceDetail` на `server/src/modules/pulls/service.ts:51`. Тут файли PR беруться з GitHub; без токена
  сервіс віддає збережену деталь.
- **Довжина.** Development Plan має 443 рядки при стелі 300 з брифу. Перевищення переважно від розгорнутих
  списків, зміст повний, тому план не переписувався.
- **S0 розділено.** Специфікації `07-blast-radius.md` написано зараз, разом із планом. Поправка A9 до
  `docs/plans/2026-11-25-devdigest-mcp.md` (новий опис тула і тексти `note` з S8 дослівно) — перший крок **після**
  схвалення. Вона має з'явитися до правки `mcp/src/descriptions.ts`.

## Що відбувається після схвалення

1. **Головна сесія:** дописує поправку A9 у кінець `docs/plans/2026-11-25-devdigest-mcp.md` (лише додавання) і ставить
   цьому плану `Status: approved`.
2. **`test-writer-backend` (test-first):** тести S2–S4 у `server/test/` (`blast-domain.test.ts`,
   `blast-service.test.ts`, `blast.it.test.ts`, доповнення `api-contracts.it.test.ts`). Вони мають падати з правильної
   причини. Паралельно **`test-writer-ui` (test-first):** тести S6 у
   `client/src/app/(shell)/repos/[repoId]/pulls/[number]/_components/BlastRadiusCard/`. Production-код вони не чіпають.
3. **`implementer`:** S1 (контракт в обох копіях). Далі два implementer'и паралельно в головному checkout, без
   worktree: (a) server S2–S4 і mcp S8; (b) client S5–S7. Кожен проганяє test і typecheck своїх пакетів.
4. **`plan-verifier` ∥ `architecture-reviewer`:** перевіряють зміну проти цього плану і специфікацій 07.
   Головна сесія проганяє `pnpm arch` і `diff -r` контрактів.
5. **`doc-writer`:** S10 (`server/README.md`, `client/specs/pages.md`, `mcp/README.md`, `mcp/docs/setup.md`).
   Пропозицію для `mcp/CLAUDE.md:5` вирішує користувач.
6. **Live-перевірки з §6:**
   - на #482 (`degraded`) — одразу;
   - на `<TEST_PR>` — після вибору користувача (для форку спершу resync індексу);
   - демо-відео записує користувач за сценарієм з §6.
7. **INSIGHTS:** wrap-up через `engineering-insights`. **Без коміту, push і PR** — лише з окремого дозволу.

Платних LLM-викликів у застосунку немає: фіча їх не робить, а live-перевірки не запускають рев'ю. Вартість — лише
субагенти Claude Code.

---

# Development Plan: Blast Radius (L04 HW)

**Status:** READY
**Source:** brief + `docs/plans/2026-11-29-blast-radius-research.md`    **Branch:** `module/L04-HW`    **Packages:** server, client, mcp (+ контракт в обох `vendor/shared`)
**Goal:** Додати на вкладку Overview картку **Blast radius** і справжній MCP-тул `get_blast_radius`. Обидва беруть дані з нового `GET /pulls/:id/blast`, який один раз читає `repoIntel.getBlastRadius` і перетворює результат на контракт, без моделі й без перерахунку.
**Done when:** на `<TEST_PR>` (індекс `full`) і на `acme/payments-api` #482 (`degraded`) роут, Overview і `get_blast_radius` через Inspector показують ту саму карту. JSON MCP без `note` побайтово дорівнює JSON роута (`jq -S`).

## 1. Context read
- Rules:
  - `server/CLAUDE.md:29` — кожен handler бере `workspaceId` з `getContext`.
  - `:31` — чужий repository береться з контейнера.
  - `:35` — роут один раз будує сервіс, далі лише викликає його (ratchet).
  - `:76` — внутрішності repo-intel не чіпаємо, працюємо лише через фасад.
  - `client/CLAUDE.md:27` — ключі з `keys.ts`.
  - `:36` — `style={s.x}`.
  - `:38` — тексти в `messages/en`.
  - `:40` — з `@devdigest/shared` лише типи.
  - `mcp/CLAUDE.md:22-28` — шари.
  - `:30` — вузькі Zod-4-схеми, без `@devdigest/shared`.
  - `:36` — тексти в `src/domain/errors.ts`.
  - `:37` — результат як один JSON-блок.
  - `:43` — опис тула змінюється лише поправкою до плану.
- INSIGHTS applied:
  - root · 2026-11-25 — "The Opus `planner` … applies the skill only "by analogy"" → S8 має сервіс `services/get-blast-radius.ts`; тул лише викликає його; `test/architecture.test.ts` лишається.
  - root · 2026-10-03 — "pr-self-review's D8 reads every backticked token" → у §7 лише повні шляхи.
  - root · 2026-10-10 / 2026-11-25 — "A length cap given only in the brief is not enforced" → план тримаю ≤ 300 рядків.
  - root · 2026-10-09 — "A screenshot of the running dev page compared with the design" → у §6 скріншот Overview через `agent-browser`.
  - root · 2026-10-09 — "doc-writer may not write" (prompts) і `.claude/agents/doc-writer.md:34` (`docs/plans/**`) → поправку A9 до MCP-плану пише головна сесія (S0), а не doc-writer.
  - root · 2026-10-03 — "Remapping … only near the lines you edited" → S10 переносить цитати через повний `git diff -U0`.
  - server · 2026-09-28 — "Ports return domain record interfaces that the Drizzle rows satisfy structurally" → у S3 опційні поля порту мають вигляд `?: T | undefined`, щоб `container.repoIntel` і `container.blastPulls` пройшли перевірку типів у `routes.ts`.
  - server · 2026-10-03 — "`onion-domain-pure` lets `modules/<m>/domain.ts` import only" → `FACADE_CALLER_CAP` живе в `domain.ts`.
  - server · 2026-09-28 — "`db/schema.ts` says all queries scope by `workspace_id`" → `blastPulls` шукає PR через `pullInWorkspace`; чужий PR дає 404.
  - client · 2026-10-09 — "Tailwind 4's preflight … `list-style: none`" → маркери `↳` і лінію дерева малюю вручну, як `IntentCard/styles.ts:35`.
  - client · 2026-09-23 — "`Chip` from `@devdigest/ui` renders a plain `<button>`" → чіпи ендпоінтів і кронів роблю як `<span>`.
  - client · 2026-10-04 — "The vendored `Card` sets the `border` shorthand" → підсвічую розгорнутий рядок через `background`, без `border*` на `Card`.
  - client · 2026-10-09 — "after the L03 contract change both copies are identical" → у S1 `diff -r`.
  - client · 2026-09-23 — "`pnpm exec vitest run <path>` finds nothing … `[repoId]`" → у Verify фільтрую тести за підрядком імені.
  - client · 2026-10-05 — "Adding a key to `messages/en/<ns>.json` shifts every later `<ns>.json:NN` citation" → у S10 перевірити цитати `blast.json:` у `client/specs/pages.md` і `e2e/specs/flows.md`.
  - mcp · 2026-11-29 — "MCP Inspector 2.16 CLI … exits 5" → у §6 Inspector запускаю через `npm run inspect:cli`; exit 0 означає успіх.
  - repo-intel · 2026-10-04 — "It also returns `[]` when repo-intel is disabled, which a caller can't tell" → причину деградації беру з `getIndexState`, а не з `BlastResult.reason` (D2).
- Specs / docs: `server/specs/06-intent-layer.md` і `client/specs/06-intent-layer.md` як зразок форми; `docs/plans/2026-11-25-devdigest-mcp.md` (A5, A6.2, A8).
- Skills read: `security` → A01, A05 (XSS), A06; `mermaid-diagram` → Diagram Type Decision Guide, Sequence Diagrams, Best Practices, Validation. `postgresql-table-design` не потрібен, бо схема не змінюється. `next-best-practices` не потрібен: нового сегмента немає, лише client-компоненти всередині наявного view.

## 2. Decisions
- **D1 Окрема схема відповіді `PrBlastRadius = BlastRadius.extend({…})`** у `contracts/review-api.ts`, поруч із `PrIntentState` (HTTP-форми лежать там). `BlastRadius` і `PrBrief.blast` не змінюються.
  - Rejected: необов'язкові поля в `BlastRadius`. Так змінилася б форма `pr_brief.json`, і з'явилася б неоднозначність «поле відсутнє чи `false`».
- **D2 Стан індексу визначає сервер.** `BlastService` викликає фасад рівно двічі: `getIndexState(repoId)` (дешеве читання, ніколи не кидає, F2) і **один** раз `getBlastRadius(repoId, files)`. `degraded` і `reason` обчислює domain. MCP отримує те саме, що UI (P1.6).
  - Rejected: `useRepoIntelStatus` у клієнті. MCP цього стану не бачив би, і було б два джерела правди.
- **D3 Мапінг причин** (`blastHealth`, чиста функція):

  | Умова | degraded | reason |
  |---|---|---|
  | у PR немає збережених файлів | true | `no_pr_files`; фасад не викликається |
  | `result.degraded !== true`, `state.status = full` | false | `null` |
  | `result.degraded !== true`, `state.status = partial` | true | `index_partial` (F2: фасад цього не позначає) |
  | `result.degraded === true` | true | `state.degradedReason`; якщо його немає, то за статусом: `failed` → `index_failed`, `degraded` → `no_data`, `full`/`partial` → `flag_off` |
  | `result.degraded !== true`, `state.status = degraded` або `failed` | true | те саме правило, що в рядку вище: `state.degradedReason`; якщо його немає — `failed` → `index_failed`, `degraded` → `no_data`. Буває лише тоді, коли стан індексу змінився між двома читаннями; рядок тримає `reason = null` ⇔ `!degraded` |

  Висновок `flag_off` для `full`/`partial`: fallback при такому стані можливий лише з вимкненим прапором (`service.ts:224-226,320`). Domain-тест закріплює це правило.
- **D4 Правила мапінгу** (`toBlastRadius`):
  - **Групи.** `callers` групуються за `viaSymbol`, кожна група стає одним `DownstreamImpact`.
  - **Порядок груп:** спершу за кількістю викликачів (більші вище), при рівності за `symbol` за абеткою.
  - **Порядок викликачів у групі:** `rank` за спаданням, потім `file` за зростанням, потім `line` за зростанням.
  - **Дедуплікація** в групі за `(file, line, name)`.
  - **Ім'я викликача.** `BlastCaller.name` = `symbol` з фасаду (функція, що охоплює виклик, або basename файлу, F1).
  - **Символи без викликачів** у дерево не потрапляють. Вони враховуються в `totals.symbols`, а UI показує їх одним приглушеним рядком `moreWithoutCallers` (`noDownstream`, коли викликачів немає взагалі). Причина: «0 callers» на кожен символ розтягнув би картку на десятки рядків (F5: беруться всі символи змінених файлів).
  - **Ендпоінти й крони групи** = об'єднання `factsByFile[file]` за файлами її викликачів, без повторів, у порядку першої появи.
  - **Fallback без `factsByFile`:** у групах `[]`, а пласкі `impactedEndpoints` (без повторів) ідуть у `endpoints_unattributed` (атрибутувати їх нема на чому, F3).
  - **`totals`:**
    - `symbols` = `changed_symbols.length`;
    - `callers` = сума викликачів по групах;
    - `endpoints` = кількість унікальних ендпоінтів з груп і `endpoints_unattributed`;
    - `crons` = кількість унікальних кронів з груп.
  - **Формат `summary`** (англійською, однина при n = 1): `"{s} changed symbol(s) · {c}[+] caller(s) · {e} endpoint(s) · {k} cron(s)"`. Наприклад: `2 changed symbols · 14 callers · 3 endpoints · 1 cron`. Якщо `degraded`, додається ` · index incomplete ({reason})`.
- **D5 Посилання на GitHub.**
  - `ref` = `state.lastIndexedSha`, а якщо він порожній, то `pull.base`. Рядки викликачів беруться з індексу дефолтної гілки, а не з head PR.
  - Відповідь несе `repo` («owner/name») і `ref`, тож клієнт і MCP будують `githubBlobUrl(repo, ref, file, line)` без додаткових запитів.
  - Rejected: `head_sha` PR — рядки з індексу на ньому не збігаються.
- **D6 Файли PR** читаються через порт `BlastPullSource.changedFiles`. Реалізація — гетер `container.blastPulls` у composition root: `pullsRepo.pullInWorkspace` + `reviewRepo.getPrFiles`, як у `prDiffs`, `container.ts:164-170`.
  - PR не в робочому просторі → `NotFoundError` (404).
  - Rejected: `GET /pulls/:id` — він ходить у GitHub, 6,5 с (F7).
  - Rejected: імпорт `pulls/repository.ts` — порушує `server/cross-module-repository`.
- **D7 `callers_capped`.** Фасад обрізає весь список до 20 (F4). Domain має свою `FACADE_CALLER_CAP = 20` (дзеркало `repo-intel/constants.ts:31`). `callers_capped = !result.degraded && result.callers.length >= cap`. UI показує `20+`.
- **D8 Клієнт.**
  - Ключ `prKeys.blast(prId)` = `["pr", prId, "blast"]` під префіксом PR: інвалідація `prKeys.all` оновлює й його.
  - `staleTime: 60_000`: read-model змінюється лише після resync або sync PR.
  - `OverviewTab` монтується лише після `GET /pulls/:id`, тож `pr_files` на той момент уже записано (`PrDetailView.tsx:67,92`, `pulls/service.ts:50-51`).
  - Помилка показується в самій картці з кнопкою Retry. 5xx додатково дає глобальний toast (`providers.tsx:35-39`).
- **D9 MCP.** Тул повертає JSON роута, розібраний вузькою схемою з **усіма** полями `PrBlastRadius`. Коли `degraded`, до нього додається `note` з наступним кроком.
  - Деградація — це не `isError`: часткові дані корисні (U3).
  - Rejected: `isError` на degraded — модель втратила б ці дані.
- **D10 e2e-флоу немає.** Жоден флоу не торкається Overview. Hermetic-стек показав би лише стан `no_data`. Поведінку покривають компонентні тести і live-перевірки з §6.

Onion check — blast:
- domain: `blastHealth`, `groupCallers`, `blastSummary`, `toBlastRadius`, `noPrFilesBlast`, типи-дзеркала фасаду.
- ports: `BlastPullSource`, `BlastIndex`. Перевикористані структурно: `RepoIntel` і root-адаптер.
- service: load pull (404) → без файлів одразу `noPrFilesBlast` → `Promise.all([getIndexState, getBlastRadius])` → domain.
- edges: `routes.ts` (новий), `container.blastPulls`, нового SQL немає.
- wiring: `new BlastService({ pulls: container.blastPulls, index: container.repoIntel })` у `blast/routes.ts`, плюс `modules/index.ts`.
- arch: `pnpm arch` зелений, baseline не росте.

## 3. Contracts & data
Flow:
```mermaid
sequenceDiagram
  participant OT as OverviewTab · S7
  participant Hook as usePrBlast · S5
  participant Tool as get_blast_radius · S8
  participant Route as blast/routes.ts · S4
  participant Svc as BlastService · S3
  participant Pulls as container.blastPulls · S4
  participant RI as repoIntel (фасад)
  participant PG as Postgres
  OT->>Hook: usePrBlast(prId)
  Hook->>Route: GET /pulls/:id/blast
  Tool->>Route: GET /pulls/:id/blast (після resolvePr)
  Route->>Svc: forPull(workspaceId, prId)
  Svc->>Pulls: changedFiles(workspaceId, prId)
  Pulls->>PG: pull_requests ⋈ repos, pr_files
  alt PR не в цьому workspace
    Svc-->>Route: NotFoundError
    Route-->>Hook: 404 not_found
  else немає pr_files
    Svc-->>Route: noPrFilesBlast (degraded, no_pr_files)
  else є файли
    Svc->>RI: getIndexState(repoId)
    Svc->>RI: getBlastRadius(repoId, files) — один раз
    RI->>PG: symbols, references, file_rank, file_facts
    Svc->>Svc: toBlastRadius (domain · S2)
    Svc-->>Route: PrBlastRadius
  end
  Route-->>Hook: 200 PrBlastRadius
  Route-->>Tool: 200 PrBlastRadius (+ note, якщо degraded · S8)
  Hook-->>OT: data → BlastRadiusCard · S6
```

API (у `server/src/vendor/shared/contracts/review-api.ts`, потім ідентична клієнтська копія):

| Method · path | Request | Response | Statuses · error codes |
|---|---|---|---|
| `GET /pulls/:id/blast` | params `IdParams` | `PrBlastRadius` | 200 · 404 `not_found` · 422 (невалідний id) |

Типи (поля snake_case):
- `BlastDegradedReason` = enum `flag_off | index_failed | index_partial | repo_too_large | no_data | no_pr_files`.
- `BlastTotals` = `{ symbols: int, callers: int, endpoints: int, crons: int }`.
- `PrBlastRadius` = `BlastRadius` (`changed_symbols`, `downstream`, `summary` — без змін) плюс:
  - `repo: string` («owner/name»);
  - `ref: string` (D5);
  - `degraded: boolean`;
  - `reason: BlastDegradedReason | null` (`null` ⇔ `!degraded`);
  - `totals: BlastTotals`;
  - `callers_capped: boolean`;
  - `endpoints_unattributed: string[]`.

Domain-типи blast (дзеркала фасаду, не імпорт з repo-intel):
- `BlastIndexState { status: 'full'|'partial'|'degraded'|'failed'; lastIndexedSha: string; degradedReason?: IndexDegradedReason | undefined }`.
- `BlastIndexResult { changedSymbols: {file,name,kind}[]; callers: {file,symbol,viaSymbol,line,rank}[]; impactedEndpoints: string[]; factsByFile?: Record<string,{endpoints:string[];crons:string[]}> | undefined; degraded?: boolean | undefined; reason?: IndexDegradedReason | undefined }`.
- `BlastPull { repoId: string; repo: string; base: string; files: string[] }`.

Data model: none. Migration: none.
- Scoping: PR шукається лише через `pullsRepo.pullInWorkspace(workspaceId, prId)`. Фасад отримує `repoId` лише з цього рядка.

## 4. Steps
### S0 — Критерії приймання, специфікації, поправка A9 · головна сесія · depends on: —
- Files:
  - create `server/specs/07-blast-radius.md` (API + мапінг);
  - create `client/specs/07-blast-radius.md` (UI, посилається на серверну);
  - додати `## Поправка A9 2026-11-29` у кінець `docs/plans/2026-11-25-devdigest-mcp.md`: опис і тексти з S8 дослівно. За `mcp/CLAUDE.md:43` вона має з'явитися до правки `descriptions.ts`; doc-writer у `docs/plans/**` не пише.
- Acceptance criteria:
  - **AC1** (P1.1, U2) На Overview картка Blast radius стоїть праворуч від `IntentCard` в одному ряду. Коли ширини забракне, ряд складається в стовпчик. `IntentCard` не змінено.
  - **AC2** (P1.2) Рядок статистики показує `totals.symbols`, `callers`, `endpoints`, `crons` з підписами `stat.*` та іконками Code, CornerDownRight, Globe, Clock. Якщо `callers_capped`, викликачі показуються як `N+`.
  - **AC3** (P1.3, U1) Кожна група `downstream` — рядок із шевроном, `name()` (для kind function/method) або `name`, і приглушеним `callerCount`.
    - Перша група розгорнута, решта згорнуті. Шеврон — `<button aria-expanded>`.
    - Розгорнута група показує викликачів `файл:рядок`, під ними чіпи ендпоінтів (Globe) і кронів (Clock). Чіпи переносяться на новий рядок.
  - **AC4** (P1.4) Кожен `файл:рядок` — посилання `https://github.com/<repo>/blob/<ref>/<file>#L<line>` з `target="_blank" rel="noopener noreferrer"`.
  - **AC5** (P1.5) Якщо `!degraded` і `downstream` порожній, картка показує `noDownstream` з `count = totals.symbols` і не показує дерево.
    - Якщо `downstream` не порожній, а частина символів без викликачів, внизу йде приглушений рядок `moreWithoutCallers`.
  - **AC6** (P1.5, U3) Якщо `degraded`, зверху стоїть плашка `degraded.title` з текстом причини `degraded.reason.*`, а під нею часткові дані, що прийшли. Кнопки Re-index немає.
  - **AC7** `endpoints_unattributed` (fallback) показується чіпами під деревом з підписом `unattributed`.
  - **AC8** `GET /pulls/:id/blast`:
    - 200 `PrBlastRadius`; невідомий або чужий PR — 404 `not_found`;
    - не більше одного `getBlastRadius` на запит (рівно один, коли файли є, і нуль для `no_pr_files`);
    - жодних викликів LLM і GitHub.
  - **AC9** Групування, порядок, дедуплікація, атрибуція, `totals` і `summary` — як у D4. `callers_capped` — як у D7. `ref` — як у D5.
  - **AC10** Мапінг `degraded`/`reason` — за таблицею D3.
  - **AC11** (P1.6) `get_blast_radius` повертає JSON роута (`jq -S` дорівнює відповіді `curl`), плюс `note`, коли `degraded`.
    - Неімпортований PR → `isError` з `pullNotFoundText`.
    - `READ_ONLY` лишається, опис дослівно з S8.
  - **AC12** Поки дані вантажаться — Skeleton. При помилці — `loadError` і кнопка `retry`, що робить refetch.
  - **AC13** Обидві копії `vendor/shared` ідентичні, `BlastRadius` і `PrBrief` не змінені.
  - **AC14** (U1) Немає перемикача Tree/Graph, графа і «Prior PRs». Ключі `view.*` і `graph.*` не використовуються.
- Test mode: — — документи.

### S1 — Контракт `PrBlastRadius` · `server`, `client` · depends on: S0
- Files: modify `server/src/vendor/shared/contracts/review-api.ts` (імпорт `BlastRadius` з `./brief.js`); той самий diff у `client/src/vendor/shared/contracts/review-api.ts`.
- Change: `BlastDegradedReason`, `BlastTotals`, `PrBlastRadius` за §3, кожен разом зі своїм type. Коментар над схемою називає роут.
- Skills: `zod` (implementer) · Hard rules: — · Insights: client 2026-10-09 (`diff -r`).
- Tests: — · Test mode: — — лише форма. Перевіряють S4 (`PrBlastRadius.parse`) і S5.
- Verify: `cd server && pnpm typecheck`; `cd client && pnpm typecheck`; `diff -r server/src/vendor/shared client/src/vendor/shared` (порожній вивід).

### S2 — Domain мапінгу · `server` · depends on: S1
- Files: create `server/src/modules/blast/domain.ts` (domain ring).
- Change: типи з §3 і `FACADE_CALLER_CAP = 20`. Функції:
  - `blastHealth(state, result): { degraded: boolean; reason: BlastDegradedReason | null }`;
  - `groupCallers(result): DownstreamImpact[]`;
  - `blastSummary(totals, capped, reason): string`;
  - `toBlastRadius({ pull, state, result }): PrBlastRadius`;
  - `noPrFilesBlast(pull): PrBlastRadius`.
- Skills: `onion-architecture` → Domain · Hard rules: `onion/inner-imports-outer` · Insights: server 2026-10-03 (константа в domain).
- Tests: add `server/test/blast-domain.test.ts`:
  - (a) групування за `viaSymbol` і порядок груп (кількість, потім ім'я);
  - (b) порядок викликачів (rank↓, file, line) і дедуплікація `(file,line,name)`;
  - (c) атрибуція ендпоінтів і кронів з `factsByFile` за файлами групи, без повторів;
  - (d) без `factsByFile`: групи з `[]`, `endpoints_unattributed` = унікальні `impactedEndpoints`;
  - (e) `totals`, включно з кроном, що повторюється у двох групах;
  - (f) кожен рядок таблиці D3, включно з `flag_off` для `full`/`partial`+degraded і `degradedReason`, що має пріоритет;
  - (g) `callers_capped` при 20 і 19 викликачах та на degraded-шляху;
  - (h) `ref` дорівнює sha, а при `''` — `base`;
  - (i) `summary` точними рядками: `2 changed symbols · 14 callers · 3 endpoints · 1 cron`, однина `1 changed symbol · 1 caller · 0 endpoints · 0 crons`, суфікс `· index incomplete (no_data)`, `20+ callers`;
  - (j) `noPrFilesBlast`: порожні масиви, `degraded: true`, `reason: no_pr_files`.
- Test mode: test-first (test-writer-backend) — чисті функції, вхід → вихід.
- Verify: `cd server && pnpm typecheck && pnpm exec vitest run test/blast-domain.test.ts`

### S3 — Порти й сервіс · `server` · depends on: S2
- Files: create `server/src/modules/blast/ports.ts` і `server/src/modules/blast/service.ts`.
- Change:
  - `BlastPullSource { changedFiles(workspaceId, prId): Promise<BlastPull | undefined> }`.
  - `BlastIndex { getIndexState(repoId): Promise<BlastIndexState>; getBlastRadius(repoId, files: string[]): Promise<BlastIndexResult> }`.
  - `BlastDeps { pulls: BlastPullSource; index: BlastIndex }`.
  - `class BlastService { constructor(deps: BlastDeps); forPull(workspaceId, prId): Promise<PrBlastRadius> }` — кроки як в Onion check, `NotFoundError('Pull request not found')`.
- Skills: `onion-architecture` → Ports, Services · Hard rules: `onion/inner-imports-outer`, `onion/service-takes-container`, `server/plain-error` · Insights: server 2026-09-28 (структурні порти, `| undefined`).
- Tests: add `server/test/blast-service.test.ts`, фейки портів у пам'яті:
  - (a) невідомий PR → `NotFoundError` і нуль викликів фасаду;
  - (b) PR без файлів → `no_pr_files` і нуль викликів `getBlastRadius`;
  - (c) з файлами — рівно один `getBlastRadius` з тими самими шляхами, без повторів;
  - (d) результат `full` перетворюється на `PrBlastRadius`, що проходить `PrBlastRadius.parse`;
  - (e) `partial` + `degraded:false` → `index_partial`.
- Test mode: test-first (test-writer-backend) — правила use-case формулюються на портах.
- Verify: `cd server && pnpm typecheck && pnpm exec vitest run test/blast-service.test.ts`

### S4 — Роут, wiring, root-адаптер · `server` · depends on: S3
- Files:
  - create `server/src/modules/blast/routes.ts` (HTTP edge);
  - modify `server/src/modules/index.ts` (імпорт + `blast`, коментар `:24` про L04);
  - modify `server/src/platform/container.ts` (гетер `blastPulls: BlastPullSource`, `import type` з `../modules/blast/ports.js`, як `RepoIndexing` на `:41`).
- Change:
  - Роут: `withTypeProvider<ZodTypeProvider>()`, `{ params: IdParams, response: { 200: PrBlastRadius } }`, `getContext`, далі один виклик `service.forPull`.
  - Сервіс будується один раз: `pulls: container.blastPulls, index: container.repoIntel`.
  - Гетер повертає `{ repoId, repo: "owner/name", base, files }`; шляхи унікальні.
- Skills: `onion-architecture` → Routes, Wiring; `fastify-best-practices` (suppress: декоратори та `fastify.repositories`); `security` → A01 · Hard rules: `onion/route-no-sql`, `onion/route-business-logic`, `server/missing-workspace-scope`, `server/cross-module-repository`, `server/hand-parsed-body`, `server/pg-test-not-it` · Insights: server 2026-09-28 (workspace scope).
- Tests:
  - add `server/test/blast.it.test.ts` — `buildApp` з `overrides.repoIntel` як фейк із лічильником, плюс `inject`:
    - (a) seeded #482 → 200, тіло парситься `PrBlastRadius`, рівно один `getBlastRadius` з 4 шляхами з `pr_files`;
    - (b) PR без `pr_files` → 200 `no_pr_files` і 0 викликів;
    - (c) випадковий uuid → 404 `not_found`;
    - (d) PR іншого workspace → 404 (вставка як у `tenant-scoping.it.test.ts:27-35`);
    - (e) невалідний id → 422.
  - modify `server/test/api-contracts.it.test.ts`: через справжній фасад `GET /pulls/<#482>/blast` парситься `PrBlastRadius` з `degraded: true, reason: 'no_data'`.
  - existing: `test/routes-container-ratchet.test.ts` має лишитися зеленим.
- Test mode: test-first (test-writer-backend) — статуси й тіла відомі заздалегідь.
- Verify: `cd server && pnpm typecheck && pnpm exec vitest run test/routes-container-ratchet.test.ts && pnpm exec vitest run test/blast.it.test.ts test/api-contracts.it.test.ts` (Docker)

### S5 — Хук і ключ · `client` · depends on: S1
- Files:
  - create `client/src/lib/hooks/blast.ts`;
  - modify `client/src/lib/hooks/keys.ts` (`prKeys.blast`);
  - modify `client/src/lib/hooks/index.ts` (`export * from "./blast"` — це дозволений barrel).
- Change: `usePrBlast(prId: string | null | undefined)` — `queryKey: prKeys.blast(prId ?? "")`, `api.get<PrBlastRadius>('/pulls/${prId}/blast')`, `enabled: !!prId`, `staleTime: 60_000`. Тип `import type`.
- Skills: `frontend-ui-architecture` → Data layer; `react-best-practices` (suppress: Axios/useApiQuery) · Hard rules: `ui/component-fetch`, `ui/server-data-in-state`.
- Tests: add `client/src/lib/hooks/blast.test.tsx` — мок `../api` під справжнім `QueryClient`, як `intent.test.tsx`. Перевірити: URL, ключ `["pr", id, "blast"]`, без `prId` запиту немає.
- Test mode: implementer — шаблон `intent.ts`.
- Verify: `cd client && pnpm typecheck && pnpm exec vitest run hooks/blast.test`

### S6 — `BlastRadiusCard` і тексти · `client` · depends on: S5
- Files: create `client/src/app/(shell)/repos/[repoId]/pulls/[number]/_components/BlastRadiusCard/` з `BlastRadiusCard.tsx`, `index.ts`, `styles.ts`, `constants.ts`, `helpers.ts`; modify `client/messages/en/blast.json` (лише нові ключі).
- Change:
  - **Компонент.** Презентаційний, як `IntentCard`: `{ data: PrBlastRadius | undefined; loading: boolean; error: boolean; onRetry: () => void }`.
  - **Розмітка:** `<section>` → `SectionLabel icon="Workflow"` (`brief.block.blast`) → `Card`. Усередині, по черзі:
    - статистика;
    - плашка degraded з іконкою AlertTriangle;
    - дерево;
    - `endpoints_unattributed`;
    - рядок `moreWithoutCallers`.
  - **Стан дерева** живе в окремому компоненті рівня модуля, який монтується лише з даними. Початковий стан — `Set` з першою групою, у стані лише імена.
  - **`constants.ts`:** `REASON_KEY: Record<BlastDegradedReason, string>` → camelCase-ключі.
  - **`helpers.ts`:**
    - `statItems(totals, capped)`;
    - `symbolLabel(name, kind)`;
    - `withoutCallersCount(data)` (унікальні імена `changed_symbols` мінус кількість груп, ≥ 0);
    - `callerHref(data, caller)` через `githubBlobUrl`.
  - **Нові ключі `blast.json`** (дослівно):
    - `loadError` «Couldn't load the blast radius.»
    - `retry` «Retry»
    - `unattributed` «Endpoints reached by callers»
    - `moreWithoutCallers` «+{count} changed symbol(s) with no callers»
    - `degraded.title` «Repo index incomplete — this map may be partial.»
    - `degraded.reason.indexPartial` «Some files of the repo were not indexed.»
    - `degraded.reason.indexFailed` «The last indexing run failed; callers come from a text search.»
    - `degraded.reason.noData` «This repo has no index yet (no local clone or never indexed).»
    - `degraded.reason.repoTooLarge` «The repo is too large to index fully.»
    - `degraded.reason.flagOff` «Repo intelligence is turned off on this server.»
    - `degraded.reason.noPrFiles` «No changed files are stored for this PR yet.»
- Skills: `frontend-ui-architecture` → Components, Constants, Helpers; `react-best-practices`; `security` → A05 (без `dangerouslySetInnerHTML`; `href` лише з `githubBlobUrl`) · Hard rules: `ui/component-inside-component`, `ui/sibling-import`, `ui/server-data-in-state`, `ui/hardcoded-copy`, `ui/inline-style`, `ui/constant-in-render` · Insights: client 2026-10-09 (маркери), 2026-09-23 (Chip), 2026-10-04 (Card border).
- Tests:
  - add `…/BlastRadiusCard/helpers.test.ts`: кожен хелпер, включно з `20+`, `()` лише для function/method, кодуванням шляху в `href`, і `withoutCallersCount` ≥ 0.
  - add `…/BlastRadiusCard/BlastRadiusCard.test.tsx` (з `NextIntlClientProvider` і messages `brief`+`blast`):
    - (a) Skeleton при `loading`;
    - (b) `loadError` і Retry викликає `onRetry`;
    - (c) статистика з `totals`;
    - (d) перша група розгорнута (`aria-expanded="true"`), друга згорнута; клік перемикає;
    - (e) посилання з точним `href`, `target="_blank"`, `rel="noopener noreferrer"`;
    - (f) чіпи ендпоінтів і кронів видно лише в розгорнутій групі;
    - (g) `noDownstream` при порожньому `downstream` і `!degraded`;
    - (h) degraded `no_data` показує плашку з текстом причини і часткові дані;
    - (i) немає тексту «Tree», «Graph» чи «Prior PRs».
- Test mode: test-first (test-writer-ui) — стани й тексти задано заздалегідь (AC2–AC7, AC12, AC14).
- Verify: `cd client && pnpm typecheck && pnpm exec vitest run BlastRadiusCard`

### S7 — Двоколонковий ряд на Overview · `client` · depends on: S6
- Files: modify `client/src/app/(shell)/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.tsx` і `client/src/app/(shell)/repos/[repoId]/pulls/[number]/_components/OverviewTab/styles.ts`.
- Change:
  - `usePrBlast(prId)` → `<BlastRadiusCard data loading={isLoading} error={isError} onRetry={refetch} />`.
  - Ряд `s.briefRow`: `display: grid`, `gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))"`, `gap: 16`, `alignItems: "start"`. Intent ліворуч, Blast праворуч.
  - Description лишається нижче без змін.
- Skills: `frontend-ui-architecture` → Route files stay thin · Hard rules: `ui/sibling-import` (імпорт `../BlastRadiusCard` через index дозволено для route-local), `ui/fat-page`.
- Tests: — · Test mode: implementer — композиція; поведінку покриває S6, вигляд перевіряє скріншот у §6.
- Verify: `cd client && pnpm typecheck && pnpm exec vitest run BlastRadiusCard IntentCard`

### S8 — MCP `get_blast_radius` · `mcp` · depends on: S4
- Files:
  - modify `mcp/src/domain/api-types.ts` (`BlastRadiusSchema` з усіма полями `PrBlastRadius`, Zod 4);
  - modify `mcp/src/ports.ts` (`getBlastRadius(prId): Promise<BlastRadius>`);
  - modify `mcp/src/adapters/http-api.ts` (`GET /pulls/:id/blast`);
  - modify `mcp/src/domain/errors.ts` (`blastRadiusText` видалити, додати `blastNoteText(reason, repo, pr, repoId)`);
  - modify `mcp/src/domain/results.ts` (`BlastRadiusResult = BlastRadius & { note?: string }`);
  - modify `mcp/src/domain/format.ts` (`withBlastNote`);
  - create `mcp/src/services/get-blast-radius.ts` (`resolvePr` → `api.getBlastRadius(pull.id)` → `withBlastNote`);
  - modify `mcp/src/tools/get-blast-radius.ts` (`ok(await getBlastRadius(...))`/`fail`, без застарілого коментаря `:7`, `READ_ONLY` лишається);
  - modify `mcp/src/descriptions.ts`;
  - modify `mcp/test/helpers/fake-api.ts` і `mcp/test/helpers/fixtures.ts`.
- Опис тула (274 символи, дослівно): `Map what a pull request can break, read from DevDigest's repo index (no LLM): changed symbols, their direct callers as file:line, and the HTTP endpoints and crons that depend on them. Same data as the PR's Overview tab. If degraded is true the index is partial; follow note.`
- Тексти `note` (дослівно):
  - `index_partial`: `Index of ${repo} is partial; some callers may be missing. Resync it (POST /repos/${repoId}/resync on the DevDigest API), wait ~1 min, retry.`
  - `index_failed`: `Indexing ${repo} failed; callers come from a text search. Resync it (POST /repos/${repoId}/resync on the DevDigest API), wait ~1 min, retry.`
  - `no_data`: `${repo} has no repo index (no local clone or never indexed); callers are missing. Re-add the repo in DevDigest to clone and index it.`
  - `repo_too_large`: `${repo} is too large to index fully; the map is partial. Use get_findings for this PR.`
  - `flag_off`: `Repo intelligence is off on the DevDigest API (REPO_INTEL_ENABLED=false). Turn it on, restart the API, retry.`
  - `no_pr_files`: `No changed files stored for PR ${pr} of ${repo}. Open the PR in DevDigest once to sync its files, then retry.`
- Skills: `security` → Agentic AI (рядки з репо йдуть у модель лише як JSON-дані); `zod` (implementer) · Hard rules: — (каталог не покриває `mcp/`; шари перевіряє `mcp/test/architecture.test.ts`) · Insights: root 2026-11-25 (сервісний ряд).
- Tests:
  - `mcp/test/budget.test.ts:35-38`: замість «the stub says so first» — опис `get_blast_radius` ≤ 300 символів і не починається з `STUB`.
  - `mcp/test/tools.test.ts:97-105`: `get_blast_radius` повертає JSON фікстури; degraded-фікстура дає `note` = `blastNoteText('no_data', …)` і не `isError`; невідомий PR → `isError` з `pullNotFoundText`.
  - `mcp/test/services.test.ts`: один `getBlastRadius` з id PR, `note` лише коли `degraded`.
  - `mcp/test/http-api.test.ts`: шаблон `/pulls/:id/blast`, а тіло, що не відповідає схемі, дає `contract`.
  - `mcp/test/domain.test.ts`: шість текстів `note`.
- Test mode: implementer — `test-writer-backend` пише лише в `server/test` і `reviewer-core/test` (`.claude/agents/test-writer-backend.md:24`, D12 MCP-плану).
- Verify: `cd mcp && npm run typecheck && npm test`

### S9 — (резерв) немає. Кроки S1–S8 закривають код.

### S10 — Документація · doc-writer · depends on: S1–S8
- Files:
  - `server/README.md` — у `:9` додати `blast`, L04; вузол `blast` у mermaid API map біля `:85`, повна ламана; рядок про роут.
  - `client/specs/pages.md` — Overview (`:90-91`): ряд Intent | Blast radius, стани, хук і роут, з перенесенням цитат `OverviewTab.tsx`.
  - `mcp/README.md:96-103` — `get_blast_radius` без «(stub)», аргументи, результат, `note`.
  - `mcp/docs/setup.md:108,163` — новий очікуваний результат; підсумок `:145`.
- Change: цитати переносити один раз через `git diff -U0`. Grep `blast.json:` у `client/specs/pages.md` і `e2e/specs/flows.md`.
- Skills: `mermaid-diagram` (routing) · Tests: — · Test mode: — — документи.
- For the caller (пропозиція користувачу, не крок агента): `mcp/CLAUDE.md:5` «`get_blast_radius` stub» → «`get_blast_radius`». Можна ще одним рядком у `server/CLAUDE.md`, але файл уже має 99 рядків (root INSIGHTS 2026-10-08), тому краще не додавати.

## 5. Skill map
| Path in this plan | Skills (routing.json) | Precedence / suppress |
|---|---|---|
| `server/src/vendor/shared/contracts/review-api.ts` | `zod` | `client/src/vendor/shared/**` routing ігнорує |
| `server/src/modules/blast/{domain,ports,service}.ts` | `onion-architecture`, `security` | `server/CLAUDE.md` → onion |
| `server/src/modules/blast/routes.ts`, `server/src/platform/container.ts`, `server/src/modules/index.ts` | `onion-architecture`, `fastify-best-practices`, `security` | suppress: декоратори та `fastify.repositories`, SQL у fastify-сервісі |
| `server/test/blast-*.test.ts`, `server/test/blast.it.test.ts`, `server/test/api-contracts.it.test.ts` | `onion-architecture` | — |
| `client/src/lib/hooks/{blast,keys,index}.ts` | `frontend-ui-architecture`, `react-best-practices`, `security`, `next-best-practices` (trigger `"use client"`) | suppress: Axios/useApiQuery |
| `client/…/_components/BlastRadiusCard/*.ts(x)`, `client/…/_components/OverviewTab/*` | `frontend-ui-architecture`, `react-best-practices`, `security`, `next-best-practices` (trigger) | suppress: Tailwind, `utils/` |
| `client/**/*.test.ts(x)` | `react-testing-library` | suppress: mocking `fetch` |
| `mcp/src/**/*.ts` | `security`; `zod` (trigger `from 'zod'`) | `mcp/CLAUDE.md` перший |
| `*.md` з mermaid | `mermaid-diagram` | — |

## 6. Final verification
- implementer:
  - `cd server && pnpm typecheck && pnpm test:unit && pnpm test:it`;
  - `cd client && pnpm typecheck && pnpm test`;
  - `cd mcp && npm run typecheck && npm test`;
  - `diff -r server/src/vendor/shared client/src/vendor/shared`.
- caller / reviewers:
  - `cd server && pnpm arch && pnpm arch:stale`;
  - `node .claude/skills/onion-architecture/scripts/baseline-diff.mjs $(git merge-base origin/main HEAD)` → `added 0`;
  - `pnpm lint` у server і client, `npm run lint` у mcp. e2e не змінюється (D10).
- Live:
  - **Підготовка.** Стек піднято (`./scripts/dev.sh --no-seed`). `curl -s localhost:3001/repos/<repoId>/index-state | jq .status` → `"full"` для репо `<TEST_PR>`.
  - **ID PR.** `PRID=$(curl -s localhost:3001/repos/<repoId>/pulls | jq -r '.[]|select(.number==<TEST_PR>).id')`, далі `curl -s localhost:3001/pulls/$PRID >/dev/null` (sync файлів).
  - **Відповідь роута.** `curl -s localhost:3001/pulls/$PRID/blast | jq -S .` → `degraded:false`, групи і `ref` = indexed sha.
  - **Браузер.** `agent-browser open http://localhost:3000/repos/<repoId>/pulls/<TEST_PR> && agent-browser wait --text "Blast radius" && agent-browser screenshot <scratch>/blast.png`. Звірити з макетом з research §2. Клік на `файл:рядок` відкриває GitHub на тому рядку.
  - **MCP.** `cd mcp && npm run --silent inspect:cli -- --method tools/call --tool-name get_blast_radius --tool-arg repo=<owner/name> pr=<TEST_PR> | jq -r '.content[0].text' | jq -S 'del(.note)'` → `diff` з відповіддю `curl` має бути порожнім, exit 0.
  - **Деградований сценарій.** Те саме для `acme/payments-api` #482 (repoId `441155dd-…`): `degraded:true, reason:"no_data"`. На Overview плашка «Repo index incomplete…», у MCP є `note` з `no_data`.
- Демо-відео (1–3 хв):
  1. Відкрити `<TEST_PR>` → Overview: ряд Intent | Blast radius (P1.1).
  2. Рядок статистики (P1.2).
  3. Розгорнути та згорнути символи; викликачі й чіпи (P1.3).
  4. Клік на `файл:рядок` → GitHub (P1.4).
  5. PR #482 → плашка неповного індексу. За бажанням — PR без викликачів, де видно `noDownstream` (P1.5).
  6. У Claude Code: «Show the blast radius of `<owner/name>` PR `<TEST_PR>`» → та сама карта (P1.6).

## 7. Out of scope / Unchanged
- `server/src/modules/repo-intel/**` — фасад і внутрішності, включно з README і константами (F4: ліміт 20 лишається).
- `client/src/app/(shell)/repos/[repoId]/pulls/[number]/_components/IntentCard/**` — U2.
- `server/src/vendor/shared/contracts/brief.ts`, `client/src/vendor/shared/contracts/brief.ts` — `BlastRadius` і `PrBrief` без змін (D1).
- `client/messages/en/blast.json` — наявні ключі `stat.*`, `view.*`, `graph.*`, `callerCount`, `noDownstream` не змінюються; `view.*` і `graph.*` не використовуються (U1).
- Перемикач Tree/Graph, граф і «Prior PRs touching these files» — не будуються (U1). Кнопки Re-index немає (U3).
- `client/src/lib/hooks/repo-intel.ts` — `useRepoIntelStatus` не використовується (D2).
- `server/src/modules/pulls/**`, `server/src/modules/reviews/**` — їхні repositories використовуються як є, через `container.blastPulls`.
- `mcp/src/descriptions.ts` → `INSTRUCTIONS` і решта описів не змінюються.
- `e2e/**` — нових флоу немає (D10).

## 8. Open questions · Research needed
- Нічого не блокує план.
- Q1 (до відома). Однакова висота карток з макета недосяжна без зміни `IntentCard`: її `Card` не розтягується. Тому ряд вирівняно `alignItems: start` (U2 забороняє чіпати `IntentCard`).
- Q2 (до відома). Перехід на GitHub веде на commit індексу (`ref`), а не на head PR, тож рядки можуть відрізнятися від diff PR (D5). Індекс форку зараз на `f31e26d`.
- R: —.

## 9. Review hand-off
- Architecture:
  - новий модуль `server/src/modules/blast/` з портами `BlastPullSource` і `BlastIndex`;
  - root-адаптер `container.blastPulls` (pullsRepo + reviewRepo);
  - `container.repoIntel` структурно задовольняє `BlastIndex`;
  - транзакцій немає, I/O лише читання;
  - mcp: сервісний ряд + порт + адаптер.
- Security:
  - новий GET без запису; скоуп через `pullInWorkspace` (A01, 404 на чужий PR);
  - рядки з репо (шляхи, імена, ендпоінти) у React лише як текст; `href` будує `githubBlobUrl` з фіксованим хостом (A05);
  - у MCP ці рядки йдуть у модель як JSON-дані;
  - LLM не викликається, rate limit глобальний (A06).
- Test-first: S2, S3, S4 (test-writer-backend); S6 (test-writer-ui).
- Docs:
  - S10 — doc-writer;
  - S0 — головна сесія: `server/specs/07-blast-radius.md`, `client/specs/07-blast-radius.md` і поправка A9 у `docs/plans/2026-11-25-devdigest-mcp.md`;
  - пропозиція для `mcp/CLAUDE.md:5` — на рішення користувача.

Insights: nothing new (планер не пише INSIGHTS. Кандидат для головної сесії — `.claude/agents/doc-writer.md:34` забороняє `docs/plans/**`, тож поправки до планів пише головна сесія).
