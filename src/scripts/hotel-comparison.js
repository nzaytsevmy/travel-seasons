// Keep the selection on this page. Links return to the original gallery and offer.
export function initHotelComparison() {
  const panel = document.getElementById('hotel-compare');
  if (!panel || panel.dataset.ready) return;
  panel.dataset.ready = 'true';
  const list = panel.querySelector('.hotel-shortlist');
  const status = panel.querySelector('#hotel-status');
  const hint = status.textContent;
  const reset = panel.querySelector('button');
  const hotels = Array.from(document.querySelectorAll('.hotel-entry'), article => ({
    article, input: article.querySelector('[data-hotel-pick]'),
    row: article.querySelector('.hotel-pick-row'),
  }));
  function update() {
    const selected = hotels.filter(({input}) => input.checked);
    status.textContent = selected.length ? 'Выбрано отелей — ' + selected.length : hint;
    list.replaceChildren(...selected.map(({article}) => {
      const section = document.createElement('section');
      const link = document.createElement('a');
      link.href = '#' + article.id;
      link.textContent = article.querySelector('h2').textContent;
      section.append(link);
      for (const selector of ['.hotel-entry-location','.hotel-entry-caveat']) {
        const p = document.createElement('p');
        p.textContent = article.querySelector(selector).textContent;
        section.append(p);
      }
      return section;
    }));
    reset.hidden = !selected.length;
    for (const {row,input} of hotels) row.querySelector('a').hidden = !input.checked;
  }
  for (const {row,input} of hotels) {
    row.hidden = false;
    input.addEventListener('change',update);
  }
  reset.addEventListener('click', () => {
    for (const {input} of hotels) input.checked = false;
    update();
    panel.querySelector('h2').focus();
  });
  panel.hidden = false;
  update();
}
