// Типограф готового сайта: после сборки прогоняет текст каждой страницы через typo()
// из src/utils/typo.js. Правило Никиты 10.09.2026: «чтобы такого никогда нигде ни в
// одном проекте не было». Раньше типограф вызывали шаблоны поштучно, и всё, что выводили
// график года, погода, бюджет, карточка «на месте», подписи ссылок и часть статей, шло
// без него: проверка «Переносы» нашла 60 разрывов на пяти страницах.
//
// Трогается только текст между тегами. Атрибуты, скрипты, стили, код, SVG и <title>
// остаются байт в байт. Типограф идемпотентен: повторный прогон ничего не меняет.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { journalProblems } from './journal-contract.mjs';
import { fileURLToPath } from 'node:url';
import { labelTable } from './journal-tables.mjs';
import { typo, journalTypography } from '../src/utils/typo.js';

// A quoted media query, alt or title can contain a literal >. Consume
// the whole quoted value before treating the next > as the end of a tag.
const TOKEN = /<!--[\s\S]*?-->|<(script|style|pre|code|textarea|svg|title|noscript|math|kbd|samp)\b[^>]*>[\s\S]*?<\/\1\s*>|<(?:[^<>"']|"[^"]*"|'[^']*')+>/gi;
// «в <a>Турцию</a>»: предлог в конце куска текста перед ссылкой или выделением —
// внутри одного куска типограф его не видит, потому что следующее слово уже в теге.
const SHORT_TAIL = /(^|[\s(«„])(в|во|с|со|к|ко|у|о|об|от|до|за|на|по|из|при|и|а|но|не|ни|же|ли|бы|для|над|под|без|про|или|что|как) $/i;
const INLINE_OPEN = /^<(a|b|strong|em|i|span|mark|abbr|time|small|sup|sub)\b/i;

export function typoHtml(html) {
  const format = /<html\b[^>]*\bdata-journal=/.test(html) ? journalTypography : typo;
  // The season switcher and calculator already render live row labels.
  const label = format === journalTypography && !/data-journal="(?:calculator|seasons)"/.test(html);
  // После </strong> или </a> неразрывная группа может начинаться в предыдущем узле.
  let previous = '';
  let tableAt = -1;
  let out = '';
  let last = 0;
  let m;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(html))) {
    const raw = html.slice(last, m.index);
    let text = format(raw, /^\s\(/.test(raw) ? previous : '');
    if (INLINE_OPEN.test(m[0]) && SHORT_TAIL.test(text)) text = `${text.slice(0, -1)} `;
    previous = format === journalTypography && /^<\/(?:a|b|strong|em|i|span|mark|abbr|time|small|sup|sub)>$/i.test(m[0])
      ? (text || previous).slice(-64) : '';
    if (label && /^<table\b/i.test(m[0])) tableAt = out.length + text.length;
    out += text + m[0];
    if (tableAt >= 0 && /^<\/table\s*>/i.test(m[0])) {
      out = out.slice(0, tableAt) + labelTable(out.slice(tableAt));
      tableAt = -1;
    }
    last = TOKEN.lastIndex;
  }
  return out + format(html.slice(last));
}

function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? htmlFiles(p) : e.name.endsWith('.html') ? [p] : [];
  });
}

export default function ttTypography() {
  return {
    name: 'tt-typography',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const files = htmlFiles(root);
        const issues = [];
        let changed = 0;
        for (const f of files) {
          const src = readFileSync(f, 'utf8');
          const res = typoHtml(src);
          const path = '/' + relative(root, f).split(sep).join('/').replace(/(^|\/)index\.html$/, '$1');
          const problems = journalProblems(path, res);
          if (problems.length) issues.push(path + ' — ' + problems.join(', '));
          if (res !== src) { writeFileSync(f, res); changed += 1; }
        }
        if (issues.length) {
          throw new Error(`Оформление дневника, страниц с ошибками ${issues.length}\n${issues.slice(0, 20).join('\n')}`);
        }
        logger.info(`типограф: страниц ${files.length}, изменено ${changed}`);
      },
    },
  };
}
