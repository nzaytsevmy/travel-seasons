// The reader supplies all durations and prices. Money is in kopecks.
// Rates use four decimals. Reject unsafe products before rounding.
function decimal(text, places = 2) {
  const value = String(text).trim();
  if (!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d+)?$/.test(value)) return NaN;
  const [whole, fraction = ''] = value.replace(/\s/g,'').split(/[.,]/);
  if (fraction.length > places || whole.length > 10) return NaN;
  return Number(whole + fraction.padEnd(places,'0'));
}

export function evaluateExample(kind, values) {
  if (kind === 'connection') {
    const times = values.map(s => /^\d{1,4}$/.test(s) ? Number(s) : NaN);
    if (times.length !== 7 || !times.every(Number.isInteger)) return { error:'Укажите целое число в каждом поле. Если этапа нет, поставьте 0.' };
    const [hours, minutes, ...costs] = times;
    if (hours * 60 + minutes > 168 * 60 || minutes >= 60 || !(hours || minutes)) return { error:'Укажите стыковку от одной минуты до 168 часов. В поле минут допустимо от 0 до 59.' };
    return { value:hours * 60 + minutes - costs.reduce((a,b) => a+b,0) };
  }
  if (kind === 'offers') {
    const numbers = values.map(s => decimal(s));
    if (numbers.length !== 8 || !numbers.every(Number.isSafeInteger) || !numbers[0] || !numbers[1]) {
      return { error:'Укажите обе цены больше нуля и заполните доплаты. Если расход уже включён, поставьте 0.' };
    }
    const [a,b,roadA,roadB,stayA,stayB,otherA,otherB] = numbers;
    const first = a + roadA + stayA + otherA;
    const second = b + roadB + stayB + otherB;
    return { amounts:[first, second, first - second] };
  }
  if (kind === 'stay') {
    const numbers = values.map(s => decimal(s));
    const [total, paid, extra, deposit] = numbers;
    if (numbers.length !== 4 || !numbers.every(Number.isSafeInteger) || !total) return { error:'Укажите цену больше нуля. Для сумм используйте рубли и не более двух знаков после запятой.' };
    if (paid > total) return { error:'Предоплата больше стоимости брони. Проверьте, входит ли она в указанную сумму.' };
    return { amounts:[total-paid, total-paid+extra+deposit, total+extra] };
  }
  if (kind === 'rate') {
    const balance = decimal(values[0]);
    const rates = values.slice(1).map(s => decimal(s,4));
    if (rates.length !== 2 || !(balance > 0) || !rates.every(r => r > 0 && Number.isSafeInteger(balance*r+5000))) {
      return { error:'Проверьте остаток и оба курса. Нужны положительные числа, до двух знаков после запятой для суммы и до четырёх для курса.' };
    }
    const amounts = rates.map(r => Math.floor((balance*r + 5000)/10000));
    return { amounts:[...amounts, amounts[0]-amounts[1]] };
  }
  throw new Error('Unknown calculation');
}
