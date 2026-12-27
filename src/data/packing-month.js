import { buildCtaId } from './monetization.js';

// Практические дополнения к ITEMS. Ключ вещи сохраняет смысл отметки,
// даже если при уточнении климата сменится класс месяца.
const wind = ['windbreaker', 'Ветровка', 'после купания переоденьтесь в сухое, а для обратной дороги на катере оставьте ветровку под рукой'];
const rain = ['dry-set', 'Сухая смена одежды', 'сложите её в отдельный пакет, чтобы переодеться после ливня, даже если рюкзак промокнет'];
const heat = ['spare-shirt', 'Запасная лёгкая рубашка', 'если из отеля уходите до вечера, возьмите вторую рубашку в дневной рюкзак'];
const cold = ['spare-gloves', 'Запасные перчатки', 'держите сухую пару отдельно, чтобы сменить мокрые перчатки на прогулке'];
const layers = ['wind-shell', 'Лёгкая ветровка', 'примерьте её поверх толстовки, чтобы в прохладное утро надеть обе вещи, а днём снять верхний слой'];
const byClimate = {
  'tropical-rainy': rain, 'warm-rainy': rain, 'tropical-jungle': rain,
  'tropical-dry': heat, 'summer-hot': heat, 'desert-hot': heat,
  'desert-cool': layers, 'temperate-warm': layers, 'temperate-cool': layers,
  'winter-frost': cold, 'temperate-cold': cold, 'cold-extreme': cold,
  'mountain-altitude': ['dry-base', 'Сухая сменная футболка', 'упакуйте отдельно от мокрых вещей, чтобы переодеться на привале'],
};

// Зимние сценарии для конкретных маршрутов. Не распространяем погоду
// одной точки на всю страну и не меняем редакционные советы страницы.
const winterTrips = {
  egypt: wind,
  turkey: ['shoe-bag', 'Чехол для обуви', 'если после прогулки по Стамбулу сразу едете в аэропорт, в чехле можно убрать мокрую пару в чемодан'],
  morocco: ['neck-warmer', 'Бафф или платок', 'на выезде из Марракеша в пустыню платком удобно закрыть шею и лицо от песка'],
  thailand: ['boat-pouch', 'Герметичный чехол', 'перед поездкой на острова проверьте чехол дома с бумажной салфеткой внутри'],
  hainan: ['windbreaker', 'Ветровка', 'на прогулку вдоль моря в Санье захватите ветровку, которую можно свернуть и убрать в пляжную сумку'],
  uae: ['light-scarf', 'Лёгкий шарф', 'накиньте его на плечи, если в метро Дубая или в торговом центре прохладно'],
  vietnam: ['dry-set', 'Сухая смена одежды', 'если после Хошимина едете на север, оставьте в ручной клади длинные брюки и кофту'],
  japan: ['shoehorn', 'Короткая ложка для обуви', 'пригодится, если в поездке будете часто разуваться у входа в храмы и рёканы'],
  bali: ['bag-cover', 'Накидка на рюкзак', 'перед поездкой примерьте её на полный рюкзак, а документы уберите в отдельный пакет'],
  maldives: ['boat-pouch', 'Герметичный чехол', 'если до отеля добираетесь на катере, уберите в него телефон и документы до посадки'],
  karelia: ['spare-gloves', 'Запасные варежки', 'для поездки на снегоходах положите сухую пару во внутренний карман куртки'],
};

function addition(slug, month, climate) {
  if (['december', 'january', 'february'].includes(month) && winterTrips[slug]) return winterTrips[slug];
  if (slug === 'egypt' && month === 'november') return wind;
  if (slug === 'vietnam' && month === 'november') return rain;
  return byClimate[climate];
}

export function packingMonth(d, m, weather, climate) {
  const [id, label, note] = addition(d.slug, m.slug, climate);
  const item = {
    id, label, note, cat: ['shoe-bag', 'boat-pouch', 'shoehorn', 'bag-cover'].includes(id) ? 'extra' : 'clothes',
    trip: id === 'wind-shell' ? ['city', 'sea', 'winter'] : [],
    who: [], kid: [], minNights: 0, liquid: false, transport: [],
  };
  const title = `Что взять ${d.cases.vP} в ${m.prep} — чек-лист`;
  const start = `${weather.city} в ${m.prep} — от ${weather.tmin} до ${weather.tmax} °C в среднем.`;
  const tails = [
    'Выберите срок поездки и транспорт, добавьте вещи для ребёнка и отметьте, что уже в чемодане.',
    'В списке можно отметить одежду, документы и вещи для ребёнка.',
    'Отметьте в списке одежду, документы и вещи для ребёнка.',
  ];
  const description = tails.map(t => start + ' ' + t).find(t => t.length <= 155);
  // Совпадает с порядком ссылок в monetization-tracking до добавления click id.
  const path = `/packing/${d.slug}/${m.slug}/`;
  return {
    title, description, item,
    subId: {
      tour: buildCtaId(path, 'sputnik8', 'body', 1),
      checklist: buildCtaId(path, 'cherehapa', 'body', 1),
      policy: buildCtaId(path, 'cherehapa', 'body', 2),
      flight: buildCtaId(path, 'aviasales', 'body', 1),
      documents: buildCtaId(path, 'aviasales', 'body', 2),
    },
  };
}
