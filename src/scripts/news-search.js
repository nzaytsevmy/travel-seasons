import { searchText, matchesGuide } from '../utils/guide-search.js';

export function initNewsSearch() {
  const root = document.querySelector('.nv-search');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = 'true';
  const input = root.querySelector('input');
  const status = root.querySelector('[role="status"]');
  const list = root.querySelector('ol');
  const expand = root.querySelector('button');
  let items;
  let pending;
  let limit = 8;
  function show() {
    const q = searchText(input.value);
    if (!q) {
      list.replaceChildren();
      status.textContent = '';
      expand.hidden = true;
      return;
    }
    if (!items) {
      status.textContent = 'Загружаем заголовки…';
      if (!pending) {
        pending = fetch('/data/news-search.json', { credentials:'same-origin' })
          .then(response => {
            if (!response.ok) throw new Error('News search unavailable');
            return response.json();
          }).then(rows => {
            items = rows.filter(row => /^\/novosti\/[a-z0-9-]+\/$/.test(row.href)).map(row => ({
              ...row, text: searchText([row.title,row.topic,row.places,row.date].join(' ')),
            }));
            show();
          }).catch(() => {
            pending = null;
            if (searchText(input.value)) status.textContent = 'Поиск недоступен. Выберите тему или откройте архив по месяцам ниже.';
          });
      }
      return;
    }
    const results = items.filter(item => matchesGuide(item.text,q));
    status.textContent = results.length ? 'Найдено новостей — ' + results.length : 'Совпадений нет. Попробуйте название страны или месяц.';
    list.replaceChildren(...results.slice(0,limit).map(item => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      const date = document.createElement('span');
      date.textContent = item.date;
      a.href = item.href;
      a.textContent = item.title;
      li.append(date,a);
      return li;
    }));
    expand.hidden = results.length <= limit;
  }
  input.addEventListener('input', () => { limit = 8; show(); });
  expand.addEventListener('click', () => {
    const next = limit;
    limit += 8;
    show();
    list.children[next]?.querySelector('a').focus();
  });
  root.hidden = false;
  show();
}
