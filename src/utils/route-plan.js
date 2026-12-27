// Та же запись, валюта и округление, что при открытии калькулятора без личных правок.
// IATA из справочника расходов у части направлений отличается от города поиска.
import { MONTHS } from '../data/directions.js';
import { PRICES } from '../data/prices.js';
import { VISA_DETAILS } from '../data/visa-details.js';
import { calculateTripBudget, calculatorHref } from './trip-budget.js';
import { personalBudget } from './personal-budget.js';

export const PLAN_LEVELS = ['Эконом', 'Комфорт', 'Люкс'];

const byName = new Map(PRICES.map((p, i) => [p.name, i]));
const rub = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
export const money = value => rub.format(value) + '\u00a0₽';

export function priceIndex(d) {
  const i = byName.get(d.price?.name);
  if (i === undefined) throw new Error('Нет записи для расчёта поездки ' + d.slug);
  return i;
}

export function planFor(d, rates, month = 0, days = 7, level = 0) {
  const index = priceIndex(d);
  const options = { month, days, level, currency: 'rub', travelers: 1 };
  const base = calculateTripBudget(PRICES[index], {
    ...options, rates, seasons: d.r, visa: VISA_DETAILS[d.slug],
  });
  const personal = personalBudget(base);
  return {
    href: calculatorHref(index, options),
    known: personal.knownMinor / 100,
    missing: personal.unknown,
    flight: base.flightTotal,
    hotel: base.hotelTotal,
    food: base.foodTotal,
    entry: personal.rows.find(row => row.id === 'entry').minor / 100,
  };
}

export function compareHref(a, b, month) {
  const href = calculatorHref(priceIndex(a), { month, days: 7, level: 0, currency: 'rub', travelers: 1 });
  return href + '&cmp=' + priceIndex(b);
}

// The guide itself describes a trip without a fixed month. When returning
// from the planner, label only the amount the calculator link will open.
export function journeyCosts(direction, rates, days = 7, level = 0) {
  return JSON.stringify(MONTHS.map((m, i) => {
    if (direction.r[i] === 'X') return 'Расчёт на ' + m.nom;
    const plan = planFor(direction, rates, i + 1, days, level);
    return 'В ' + m.prep + ' ≈ ' + money(plan.known);
  }));
}
