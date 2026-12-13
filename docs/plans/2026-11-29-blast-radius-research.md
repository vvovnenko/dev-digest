# Research: Blast Radius (L04 HW)

**Plan:** [2026-11-29-blast-radius.md](2026-11-29-blast-radius.md) · **Branch:** `module/L04-HW` · Зібрано головною сесією
2026-11-29 до брифу `planner`: текст задачі, макети, рішення користувача, факти з коду (перевірені читанням), стан dev-БД.

## 1. Задача (з тексту домашнього завдання)

На лабораторній L04 ми зібрали `devdigest-mcp`, а `get_blast_radius` лишився заглушкою. Домашнє завдання — фіча
**Blast Radius**: що ще в репозиторії може зачепити цей diff. Карта показує три речі:

- символи, оголошені у змінених файлах;
- хто імпортує або викликає ці символи;
- HTTP-ендпоінти й крони, які можуть залежати від зміненого коду.

Дані вже пораховано: repo-intel будує індекс під час клонування. Фіча нічого не аналізує заново й не викликає модель,
а лише читає готові дані й показує їх. Треба зробити дві речі: блок **Blast radius** на вкладці Overview сторінки PR
і MCP-тул `get_blast_radius`, щоб Claude Code бачив ту саму карту без UI.

**Здача:** PR у форку з описом і демо-відео на 1–3 хв. **Definition of done:** виконано всі критерії P1, і їх видно у
відео. P2 і P3 не блокують. Список P2 у тексті задачі відсутній.

**P1 — як юзер я можу:**

1. Відкрити PR і на вкладці Overview побачити блок Blast radius.
2. Побачити зверху короткий підсумок: скільки символів змінено, скільки в них викликачів, скільки ендпоінтів і кронів
   зачеплено.
3. Під кожним зміненим символом побачити його викликачів як `файл:рядок`, а під ними — ендпоінти й крони, що від цього
   символа залежать.
4. Клікнути `файл:рядок` і потрапити на цей рядок у GitHub.
5. Побачити зрозумілий стан, коли викликачів немає взагалі або коли індекс репозиторію неповний.
6. Попросити Claude Code показати карту впливу PR і отримати ту саму відповідь, що й у браузері.

Обов'язкові в UI лише дві речі: рядок підсумку і список під ним (змінений символ, його викликачі `файл:рядок`, чіпи
ендпоінтів). **P3:** дерево, що згортається, перемикач Tree / Graph і блок «Prior PRs touching these files».

**Запропонована реалізація (з тексту задачі):**

- **Серверний модуль:** `server/src/modules/blast/` і роут `GET /pulls/:id/blast`. Роут бере змінені файли PR, **один
  раз** викликає `repoIntel.getBlastRadius(repoId, changedFiles)` і мапить результат у контракт `BlastRadius`.
- **Мапінг:** плаский `callers` групується за `viaSymbol`, з цього виходить `downstream`. Ендпоінти й крони групи
  збираються з `factsByFile` за файлами її викликачів. `summary` — рядок із чисел, без моделі.
- **Чесна деградація:** `degraded: true` і `reason` з фасаду йдуть далі у відповідь, щоб UI показав стан, а не порожню
  карту.
- **Overview:** блок даних із нового хука в `client/src/lib/hooks/`.
- **MCP:** заглушку замінити викликом того самого `GET /pulls/:id/blast`. Нічого не рахувати, віддати відповідь
  роута; `readOnlyHint: true`.

Тестовий PR має міняти експортовану функцію, яку імпортують щонайменше два інші файли (наприклад, щось із
`server/src/modules/reviews/helpers.ts` або `client/src/components/diff-viewer/helpers.ts`). Перед прогоном
`GET /repos/:id/index-state` має повернути `status: full`; `partial`/`degraded` — окремий сценарій для відео.

## 2. Макети (описано текстом — у планера немає зображень)

**PR Detail · Overview (повна сторінка).** Під «PR BRIEF» (поза скоупом) — ряд із двох карток однакової висоти:
ліворуч **INTENT** (вже є, `IntentCard`), праворуч **BLAST RADIUS**. Під ними «Review focus» (поза скоупом).

**Картка Blast radius (Tree, за замовчуванням):**

- Заголовок картки: іконка (два з'єднані квадрати) + «BLAST RADIUS» у стилі `SectionLabel`. На окремому макеті справа
  в шапці приглушено: «14 callers · 3 endpoints».
- Рядок статистики: `<>` **2** symbols · `↳` **14** callers · 🌐 **3** endpoints · 🕒 **1** cron (число жирним, підпис
  приглушений). Справа сегмент-перемикач Tree | Graph — **поза скоупом (U1)**.
- Рядок символа: шеврон (∨ розгорнуто / › згорнуто), синій `<>`, моноширинне `rateLimit()`, справа приглушено
  «4 callers». Розгорнутий рядок має підсвічений фон.
- Під розгорнутим символом — вертикальна лінія дерева, з неї гілки `↳ src/api/public/index.ts:23` (моноширинний
  `файл:рядок`; у реалізації це посилання на GitHub).
- Нижче чіпи: ендпоінти синім з іконкою глобуса (`GET /api/public/items`, `POST /api/public/webhooks`,
  `GET /api/public/health`), крон бурштиновим з іконкою годинника (`reset-rate-buckets (hourly)`). Чіпи переносяться.
- Другий символ `bucketKey()` згорнутий, «2 callers».
- Внизу «Prior PRs touching these files 3» з шевроном — **поза скоупом (U1)**.

Graph-макет (вузли symbol → caller functions → endpoints, легенда) — **поза скоупом (U1)**.

## 3. Рішення користувача (2026-11-29)

| # | Рішення |
|---|---|
| U1 | UI: **P1 + дерево, що згортається.** Рядок підсумку; кожен змінений символ — рядок із шевроном і «N callers», перший розгорнутий; викликачі `файл:рядок` → GitHub; чіпи ендпоінтів і кронів; стани «немає викликачів» і «індекс неповний». **Без** перемикача Tree/Graph, графа і «Prior PRs» |
| U2 | Розміщення: **поруч з Intent**, як на макеті. `OverviewTab` отримує двоколонковий ряд (IntentCard ліворуч, Blast radius праворуч, на вузькій ширині — стовпчиком). Сам `IntentCard` не змінюється |
| U3 | Неповний індекс: **лише повідомлення** з причиною плюс ті часткові дані, що прийшли. Кнопки Re-index немає |
| U4 | Тестовий PR для відео й live-перевірок обере користувач пізніше; у плані — плейсхолдер. Деградований сценарій: seeded `acme/payments-api` #482 |

## 4. Факти з коду (перевірено читанням)

- **F1 · Фасад.** `getBlastRadius(repoId, changedFiles): Promise<BlastResult>` —
  `server/src/modules/repo-intel/service.ts:220`. Типи `BlastChangedSymbol` / `BlastCallerRow` / `BlastResult` —
  `server/src/modules/repo-intel/types.ts:57-87`. Поле `symbol` у `BlastCallerRow` — ім'я функції, що охоплює виклик
  (`enclosing`); якщо його немає, туди йде basename файлу (`service.ts:357-360`). `viaSymbol` — змінений символ. Сервер
  не чіпає внутрішності repo-intel, лише фасад (`server/CLAUDE.md`, Do not touch).
- **F2 · Persistent-шлях** (`tryPersistentBlast`, `service.ts:315-391`) запускається, коли індекс `full` **або
  `partial`** (`service.ts:320`), і повертає `degraded: false` (`:338`, `:389`). Тобто **partial-індекс фасад як
  degraded не позначає**. Стан індексу окремо віддає `repoIntel.getIndexState(repoId)` (`service.ts:189-205`): він
  ніколи не кидає і синтезує `degraded/no_data`, коли рядка немає. Причина `index_partial`, яку згадує задача, з
  `getBlastRadius` не приходить.
- **F3 · Fallback-шлях** (ripgrep через `container.codeIndex`, `service.ts:228-303`) **завжди** ставить
  `degraded: true, reason: 'no_data'`. Так буває навіть тоді, коли дані знайдено (callers не порожні), і коли вимкнено
  прапор (`flag_off` не ставиться). `factsByFile` там немає, кронів немає, ендпоінти лише пласким
  `impactedEndpoints`. Репо без `clonePath` (seeded acme) → порожній результат `no_data`.
- **F4 · Ліміти, розбіжність із текстом задачі.** `MAX_CALLERS_PER_SYMBOL = 20`
  (`server/src/modules/repo-intel/constants.ts:31`) застосовано до **всього** списку callers після сортування за rank
  (`service.ts:385-386`), а не до кожного символа. `BFS_DEPTH = 2` (`constants.ts:50`) `getBlastRadius` не використовує
  (він є лише в іншому методі, `service.ts:686`). Callers — тільки прямі (один крок).
- **F5 · Changed symbols** — усі символи, оголошені у змінених файлах, а не лише ті, чиї рядки змінено. Кваліфіковані
  `Class.method` пропускаються (`service.ts:324-336`). Символ без викликачів у `callers` не з'являється.
- **F6 · Контракт.** `ChangedSymbol`, `BlastCaller {name, file, line}`, `DownstreamImpact {symbol, callers,
  endpoints_affected, crons_affected}` і `BlastRadius {changed_symbols, downstream, summary}` лежать у
  `server/src/vendor/shared/contracts/brief.ts:56-84`. Полів `degraded`/`reason` немає. `PrBrief.blast: BlastRadius`
  (`brief.ts:158`) — інший споживач цієї схеми. Обидві копії (`client/src/vendor/shared/contracts/brief.ts`) ідентичні
  (`diff` порожній 2026-11-29).
- **F7 · Змінені файли PR** зберігаються в `pr_files`: `server/src/modules/pulls/repository.ts:168` (читання),
  `:232-245` (запис під час sync). У reviews є `getPrFiles` (`server/src/modules/reviews/repository.ts:42`). Чужий
  repository не імпортується з папки модуля, а береться з контейнера (`server/CLAUDE.md`). `GET /pulls/:id`
  (`server/src/modules/pulls/routes.ts:41`) ходить у GitHub наживо: заміряно 6,5 с для `vvovnenko/dev-digest#2`. Для
  blast його не використовувати.
- **F8 · Сервер.** Реєстр модулів `server/src/modules/index.ts` (коментар на `:24` уже називає `blast` майбутнім
  модулем). Шаблон модуля з онієвими шарами — `server/src/modules/intent/` (L03). Роути беруть
  `workspaceId` через `getContext`; `test/routes-container-ratchet.test.ts` забороняє `container.db` у роутах;
  `pnpm arch` (dependency-cruiser) не дає baseline рости.
- **F9 · Клієнт.** `OverviewTab` (`client/src/app/(shell)/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.tsx`)
  показує `IntentCard` і Description. Хуки — `client/src/lib/hooks/` (`index.ts`, `keys.ts`; шаблон — `intent.ts`
  з `intent.test.tsx`). `useRepoIntelStatus(repoId)` уже є в `client/src/lib/hooks/repo-intel.ts`.
  `githubBlobUrl(repoFullName, sha, file, startLine)` — `client/src/lib/github-urls.ts`. Підписи —
  `client/messages/en/blast.json`: `stat.{symbols,callers,endpoints,crons}` (`crons` = «cron/jobs»),
  `callerCount` «{count} callers», `noDownstream` «{count} changed symbol(s), no downstream callers found.»; ключі
  `view.*` і `graph.*` за U1 не використовуються. Ключа для стану «індекс неповний» немає. Client INSIGHTS: Tailwind 4
  preflight знімає маркери списків, тож гілки дерева малюються вручну
  (`client/src/app/(shell)/repos/[repoId]/pulls/[number]/_components/IntentCard/styles.ts:35`).
- **F10 · MCP.** Заглушка: `mcp/src/tools/get-blast-radius.ts:7-17`. Коментар там називає `GET /repos/:id/blast-radius`
  і застарів: задача вимагає `GET /pulls/:id/blast`. Інші частини:
  - PR резолвить `mcp/src/services/resolve-pr.ts`: `repo` «owner/name» + `pr` number → id PR.
  - Порт — `mcp/src/ports.ts`, адаптер — `mcp/src/adapters/http-api.ts` (шаблони `/pulls/:id/...`).
  - Опис тула — `mcp/src/descriptions.ts:15-16` («STUB…»). Змінюється тільки новою поправкою до плану
    (`mcp/CLAUDE.md`, Token budget); бюджет опису 300 символів.
  - Заглушку закріплюють тести `mcp/test/budget.test.ts:37` і `mcp/test/tools.test.ts:97-105`; текст помилки —
    `blastRadiusText` у `mcp/src/domain/errors.ts:90`.
  - Пакет на Zod 4 і ніколи не імпортує `@devdigest/shared`. Відповіді API парсить вузькими схемами в
    `mcp/src/domain/api-types.ts`.
  - Шари: `domain` ← `ports` ← `services` ← `tools`/`adapters`; їх перевіряє `test/architecture.test.ts`.
  - Результат тула — один текстовий блок компактного JSON.

## 5. Стан dev-стеку (2026-11-29, лише GET)

| Репо | repoId | index-state | PR у БД |
|---|---|---|---|
| `acme/payments-api` (seed, без клону) | `441155dd-5239-4f58-bdff-e35b39cf7c4d` | `degraded` / `no_data` | #482 `dc55e92a-…` (4 файли в `files`), #483, #484 |
| `vvovnenko/dev-digest` (форк) | `cf821e34-d75b-49e1-b4f3-98d2f8dfa58f` | `full`, 329 файлів, sha `f31e26d` від 2026-10-09 (старший за HEAD `c6ca75a`) | #1, #2 |
| `burnjohn/quick-blog` | `fa1824dd-db4a-469e-b72e-2b5f1c4f629e` | `full`, 211 файлів | #2–#44 |

## 6. Попередні зразки

L03: план `docs/plans/2026-10-09-intent-layer.md`, специфікації `server/specs/06-intent-layer.md` (API + дані) і
`client/specs/06-intent-layer.md` (UI, посилається на серверну). Наступний номер специфікації — **07**. MCP-план із
поправками A1–A8 — `docs/plans/2026-11-25-devdigest-mcp.md`.
