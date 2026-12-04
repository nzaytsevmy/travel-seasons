#!/usr/bin/env bash
# traveltribe визуал-гейт перед push: build → preview :<порт копии> → playwright regression.
# Зелёный → push уходит. Не зелёный → блок. Обязательный hook не обходить.
set -uo pipefail

REPO="$(git rev-parse --show-toplevel)" || exit 1
cd "$REPO" || exit 1
# Git sets repository-local variables for hooks. From this point the cwd
# identifies the worktree; child tests can also open their own Git fixtures.
GIT_LOCAL_VARS="$(git rev-parse --local-env-vars)" || exit 1
while IFS= read -r name; do unset "$name"; done <<< "$GIT_LOCAL_VARS"

# Свой порт и свои логи у каждой рабочей копии (scripts/preview-port.mjs):
# соседняя сессия на общем 4322 и в общих /tmp-логах отравляла и прогон, и диагноз.
PORT="$(node scripts/preview-port.mjs)" || exit 1
LOG="/tmp/ttb_prepush_${PORT}"

# Проверяем именно коммит, который отправляется, независимо от рабочего дерева.
if ! python3 scripts/secret-scan.py --tree HEAD; then
  echo "✖ секрет найден или сканирование не завершено — push заблокирован"
  exit 1
fi

# Что уезжает: только текст или ещё и вёрстка с кодом. Решение то же, что уже
# принято на сервере (там визуальный прогон имеет фильтр paths-ignore на
# src/content): текст не двигает пиксели, под эталоном 14 канареек и текста
# среди них нет. Значит для чисто текстовых правок гонять 217 визуальных
# тестов на четырёх движках незачем — хватает инвариантов, ритма и ленты.
#
# Зачем: 19.08.2026 отправка простых текстовых правок занимала минуты, потому
# что каждая попытка пересобирала сайт и гоняла полный визуальный набор — то
# же самое, что потом делает сервер. На занятой машине это растягивалось до
# получаса и валилось по чужой причине.
# Диапазон — то, что уезжает. Git передаёт хуку строки «локальная ссылка, sha,
# удалённая ссылка, sha»; удалённый sha и есть база. Раньше база считалась от
# точки расхождения с main, и каждый push ветки с кодом гонял полный визуальный
# прогон, даже если уезжали только linux-эталоны (05.09.2026: три раза по 20 минут).
# Первый push ветки (удалённый sha нулевой) и ручной запуск — по-прежнему от main.
RANGE_BASE=""
if [ ! -t 0 ]; then
  while read -r _lref _lsha _rref rsha; do
    case "$rsha" in ""|0000000000000000000000000000000000000000) ;; *) RANGE_BASE="$rsha" ;; esac
  done
fi
if [ -z "$RANGE_BASE" ] || ! git cat-file -e "$RANGE_BASE" 2>/dev/null; then
  RANGE_BASE="$(git merge-base HEAD origin/main 2>/dev/null || echo HEAD~1)"
fi
CHANGED="$(git diff --name-only "$RANGE_BASE" HEAD 2>/dev/null)"
# Слияние main в ветку приносит чужие файлы: они уже прошли гейты в своих заявках,
# и здесь считаются кодом только файлы, которые отличаются от origin/main.
if git rev-parse --verify -q origin/main >/dev/null; then
  CHANGED="$(printf '%s\n' "$CHANGED" | while IFS= read -r f; do
    [ -n "$f" ] || continue
    git diff --quiet origin/main HEAD -- "$f" 2>/dev/null || printf '%s\n' "$f"
  done)"
fi
# Linux-эталоны локально не проверяются (здесь darwin) — их сверяет CI.
# reviews/ — артефакты независимой оценки статей (reviews/blog/<slug>.json):
# числа и текст рецензии, которые страницу не рисуют. Файл читает только
# scripts/article-review-gate.mjs, в шапке статьи лежит одна строка reviewRef.
# Артефакт обязателен у каждой новой статьи, поэтому без этой строки любая
# чисто текстовая публикация уходила в MODE=full: 947 тестов, 20 минут.
CODE_TOUCHED="$(printf '%s\n' "$CHANGED" | grep -vE '^(src/content/|news/(reviews/|selection/|snapshots/|samples/|log\.jsonl$)|reviews/|public/llms|measurements/|tests/visual\.spec\.ts-snapshots/[^/]*-linux\.png$|.*\.md$)' | grep -v '^$' || true)"

if [ -z "$CODE_TOUCHED" ] && [ -n "$CHANGED" ]; then
  MODE="text"
else
  MODE="full"
fi

# Исключение только для обычных правок учётных файлов. Сравниваем ВСЮ ветку с main:
# последний push может содержать одну отметку после более ранней правки кода.
SCOPE_BASE="$(git merge-base HEAD origin/main 2>/dev/null)" || {
  echo "✖ не найдена база origin/main — обнови ссылки git и повтори push"; exit 1;
}
RELEASE_SCOPE="$(node scripts/release-scope.mjs --base "$SCOPE_BASE" --head HEAD --mode-only)" || exit 1
if ! node scripts/check-journal-metadata.mjs --base "$SCOPE_BASE" --head HEAD >${LOG}_preflight.log 2>&1; then
  cat "${LOG}_preflight.log"
  echo "✖ метаданные журнала проверок — push заблокирован до сборки"; exit 1
fi
if [ "$RELEASE_SCOPE" = "accounting" ]; then
  node --test tests/daily-article-queue-contract.test.mjs tests/release-scope.test.mjs tests/auto-merge-policy.test.mjs || exit 1
  echo "✔ служебный учёт: секреты, метаданные и контракты проверены."
  exit 0
fi

# Full delivery remains mandatory for regular releases in Build CI. Keep this growing
# suite off a publication Mac; ordinary development retains its local checks.
BRANCH="$(git branch --show-current)" || exit 1
CI_PUBLICATION=0
case "$BRANCH" in
  tt-news/*|tt-publish/*|feat/home-photojournal-20261010|feat/country-best-hotels-20261016|fix/visa-expert-catalog-20261107) CI_PUBLICATION=1 ;;
esac
if [ "$CI_PUBLICATION" -eq 0 ]; then
  if ! npm run check:delivery >${LOG}_delivery.log 2>&1; then
    echo "✖ delivery/agent-skills контракт НЕ зелёный → ${LOG}_delivery.log"
    exit 1
  fi
else
  echo "▶ публикация: полный delivery-контракт обязателен в Build CI; локально — секреты, метаданные, язык, свежесть и независимая оценка."
fi

# A changed test suite must pass its cheap ownership guard before a release
# starts CI. The complete recursive delivery suite still runs in Build CI.
if [ "$CI_PUBLICATION" -eq 1 ]; then
  if git diff --quiet "$SCOPE_BASE" HEAD -- tests; then
    : # No changed files in tests.
  else
    DIFF_STATUS=$?
    if [ "$DIFF_STATUS" -ne 1 ]; then echo "✖ не определены изменения тестов"; exit 1; fi
    # A parent node:test process otherwise makes a nested --test silently skip.
    if ! (unset NODE_TEST_CONTEXT; node --test tests/test-files-are-executed.test.mjs) >"${LOG}_test_ownership.log" 2>&1; then
      cat "${LOG}_test_ownership.log"
      echo "✖ проверка запускаемых тестов не пройдена — push заблокирован"; exit 1
    fi
  fi
fi
# Для чистой новостной ветки CLAUDE.md разрешает быстрый локальный гейт.
# Классифицируем всю ветку относительно main с учётом статуса и режима Git:
# правки кода, настроек гейта, удаления и смешанные выпуски остаются полными.
# Передаём явный список файлов из HEAD: обычный check:news после коммита
# ищет только рабочие изменения и ошибочно может проверить ноль заметок.
NEWS_PATHS="$(node scripts/news-push-scope.mjs --base "$SCOPE_BASE" --head HEAD --paths-only)"
NEWS_SCOPE_STATUS=$?
if [ "$NEWS_SCOPE_STATUS" -eq 0 ]; then
  echo "▶ pre-push: чистые новости → проверка отправляемых заметок + сроков пересмотра"
  # Гейт читает файлы с диска; незакоммиченный черновик нельзя принять за HEAD.
  if [ -n "$(git status --porcelain -- src/content/news news)" ]; then
    echo "✖ в новостях есть незакоммиченные файлы — сохрани или убери их до push"; exit 1
  fi
  if ! printf '%s\n' "$NEWS_PATHS" | node scripts/news-gate.mjs --paths-stdin >${LOG}_news.log 2>&1; then
    cat "${LOG}_news.log"
    echo "✖ гейт новостей НЕ зелёный — push заблокирован"; exit 1
  fi
  if ! node scripts/news-lifecycle.mjs >>${LOG}_news.log 2>&1; then
    cat "${LOG}_news.log"
    echo "✖ срок пересмотра новостей просрочен — push заблокирован"; exit 1
  fi
  cat "${LOG}_news.log"
  echo "✔ новостной гейт зелёный — push разрешён; сборка и браузеры обязательны в CI."
  exit 0
elif [ "$NEWS_SCOPE_STATUS" -ne 2 ]; then
  echo "✖ область новостного выпуска не определена — push заблокирован"; exit 1
fi

# Решение Никиты 10.10.2026: тяжёлые проверки публикационных рутин выполняет CI.
# Проверяем весь отправляемый HEAD; существующая автоматика требует 6/26 зелёных
# статусов по фактическим файлам. Обычная разработка сохраняет локальный прогон.
if [ "$CI_PUBLICATION" -eq 1 ]; then
    if ! node scripts/routine-preflight.mjs --base "$SCOPE_BASE" --head HEAD >${LOG}_routine.log 2>&1; then
      cat "${LOG}_routine.log"
      echo "✖ исходники публикационной рутины не прошли проверку — push заблокирован"; exit 1
    fi
    cat "${LOG}_routine.log"
    echo "✔ локальные проверки публикации зелёные — push разрешён; полные проверки и merge выполняет CI."
    exit 0
fi

# Решение Никиты 10.10.2026: переработка трёх ботов без задержек на занятом Mac.
# Узкий список workflow/scripts/tests; сайт и данные не попадают в исключение.
# Секреты и все delivery-тесты уже проверены выше; CI физически обязателен
# серверной защитой PR/статусов, которую проверяет этот отдельный гейт.
if [ -f scripts/workflow-push-scope.mjs ]; then
  node scripts/workflow-push-scope.mjs --base "$SCOPE_BASE" --head HEAD >${LOG}_workflow.log 2>&1
  WORKFLOW_SCOPE_STATUS=$?
  if [ "$WORKFLOW_SCOPE_STATUS" -eq 0 ]; then
    if ! node scripts/check-workflows.mjs >>${LOG}_workflow.log 2>&1; then
      cat "${LOG}_workflow.log"; exit 1
    fi
    cat "${LOG}_workflow.log"
    echo "✔ локальные контракты зелёные; полный 26-check CI обязателен до merge."
    exit 0
  elif [ "$WORKFLOW_SCOPE_STATUS" -ne 2 ]; then
    cat "${LOG}_workflow.log"
    echo "✖ workflow-гейт не подтверждён — push заблокирован"; exit 1
  fi
fi

if [ "$MODE" = "text" ]; then
  echo "▶ pre-push: правки только текстовые → сборка + гейты содержания (без визуальных)"
else
  echo "▶ pre-push визуал-гейт (build → :$PORT → playwright)…"
fi

# Минификация HTML занимает три четверти сборки (79с против 21с, замерено
# 01.08.2026), а на отрисовку страницы и на скриншоты не влияет вовсе.
# На прод сайт уезжает минифицированным как раньше — там переменной нет.
if ! SKIP_HTML_MIN=1 npm run build >${LOG}_build.log 2>&1; then
  echo "✖ build упал → ${LOG}_build.log"; exit 1
fi

if ! npm run check:seo >${LOG}_seo.log 2>&1; then
  echo "✖ full-site SEO audit НЕ зелёный → ${LOG}_seo.log"
  exit 1
fi

if ! node scripts/monetization-site-audit.mjs dist >${LOG}_money.log 2>&1 \
  || ! node --test tests/monetization-contract.test.mjs tests/monetization-report.test.mjs >>${LOG}_money.log 2>&1 \
  || ! python3 tests/test_seo_pulse_travelpayouts.py >>${LOG}_money.log 2>&1; then
  echo "✖ денежный контракт НЕ зелёный → ${LOG}_money.log"
  exit 1
fi

# ⛔ Сервер поднимает сам прогон (webServer в playwright.config.ts), а не мы.
#    Запущенный отсюда через ( … & ) он умирал посреди прогона, и проверки
#    краснели с «соединение отклонено» на нетронутых страницах — 27.08 так
#    пришло семь ложных падений, а одиннадцать эталонов записались страницами
#    ошибки и чуть не закрепились как образец. Ещё причина не задавать
#    PREVIEW_URL: эта переменная отключает webServer.
pkill -f "astro preview --port $PORT" 2>/dev/null
cleanup(){ pkill -f "astro preview --port $PORT" 2>/dev/null; }
trap cleanup EXIT

if [ "$MODE" = "text" ]; then
  # ⛔ Не список файлов, а фильтр: список молча терял проверки — 12.09.2026 два новых
  #    сторожа не запускались ни здесь, ни в облаке. Берём всё, кроме пиксельных снимков.
  if ! SKIP_PAGE_MTIME_TESTS=1 npx playwright test --grep-invert "— visual" \
      --project=chromium-desktop >${LOG}_pw.log 2>&1; then
    echo "✖ гейты содержания НЕ зелёные → ${LOG}_pw.log"
    exit 1
  fi
  echo "✔ гейты содержания зелёные — push разрешён."
  exit 0
fi

if ! npx playwright test >${LOG}_pw.log 2>&1; then
  echo "✖ Playwright: ошибка или flaky — push заблокирован."
  echo "  лог: ${LOG}_pw.log | отчёт: npm run check:visual:report"
  exit 1
fi

echo "✔ визуал-гейт зелёный — push разрешён."
exit 0
