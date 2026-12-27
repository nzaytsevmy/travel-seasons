import { calculateTripBudget, calculatorHref, normalizeTrip } from './trip-budget.js';
import { personalBudget } from './personal-budget.js';

export function savedEstimate(data, index, {days, travelers, month}) {
  const trip = normalizeTrip({ days, travelers, month, level: 1 });
  if (trip.days !== days || trip.travelers !== travelers || trip.month !== month ||
      !data.price || !data.rates || !Number.isInteger(index)) return null;
  const base = calculateTripBudget(data.price,{...trip,rates:data.rates,seasons:data.r,visa:data.visa});
  const personal = personalBudget(base);
  return { href:calculatorHref(index,trip), known:personal.knownMinor/100, missing:personal.unknown };
}

// Larger saved parties cannot be represented by the calculator URL.
// Repeat the same two-person room estimate, plus a single for odd groups.
export function groupEstimate(data, index, {days, travelers, month}) {
  if (!Number.isInteger(travelers) || travelers < 5 || travelers > 10) return null;
  const pair = savedEstimate(data,index,{days,travelers:2,month});
  const single = savedEstimate(data,index,{days,travelers:1,month});
  if (!pair || !single) return null;
  return {
    rooms: Math.ceil(travelers / 2),
    known: pair.known * Math.floor(travelers / 2) + single.known * (travelers % 2),
    missing: pair.missing,
  };
}
