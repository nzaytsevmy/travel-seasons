// Перелинковка «хаб страны → блог-гайды». Вынесено из directions.js сознательно:
// freshness-gate требует бамп DATA_UPDATED за правку src/data/*, но DATA_UPDATED —
// это дата «цены и визовые правила проверены». Добавление ссылки на новую статью
// фактуру не трогает, и бампать за него дату = врать о проверке данных.
// Тот же приём, что для affiliate.js (трекинг-плумбинг, не датированная фактура).

export const RELATED_POSTS = {
  'canada-east': [
    { slug: 'niagarskiy-vodopad-kanada', title: 'Ниагарский водопад в Канаде. Стоит ли спускаться в тоннели зимой', kind: 'practical' },
  ],
  'costa-rica-panama': [
    { slug: 'panamskiy-kanal-miraflores', title: 'Шлюзы Мирафлорес на Панамском канале из Панама-Сити', kind: 'practical' },
  ],
  'kyrgyzstan': [
    { slug: 'ala-archa-iz-bishkeka', title: 'Ала-Арча из Бишкека: автобус, вход и канатная дорога', kind: 'practical' },
  ],
  'dominican-republic': [
    { slug: 'ostrov-saona', title: 'Остров Саона из Пунта-Каны и Байяибе', kind: 'practical' },
  ],
  'greece': [
    { slug: 'afinskiy-akropol', title: 'Афинский Акрополь: билеты, входы и маршрут по холму', kind: 'practical' },
  ],
  'usa': [
    { slug: 'zion-bryce-horseshoe-bend-usa', title: 'Зайон и Брайс-Каньон: маршрут с выездом к Пейджу', kind: 'practical' },
  ],
  'norway': [
    { slug: 'norway-trolltunga-lofoten', title: 'Тролльтунга или Лофотены: как выбрать маршрут', kind: 'practical' },
  ],
  'iceland': [
    { slug: 'iceland-five-places', title: 'Рейкьявик и Золотое кольцо: маршрут на машине', kind: 'practical' },
    { slug: 'golubaya-laguna-islandiya', title: 'Голубая лагуна — билеты и дорога из Кеблавика или Рейкьявика', kind: 'practical' },
  ],
  'brazil': [
    { slug: 'sao-paulo-two-three-days', title: 'Что посмотреть в Сан-Паулу за два–три дня', kind: 'practical' },
  ],
  'italy-south': [
    { slug: 'pompei-iz-neapolya', title: 'Помпеи из Неаполя: поезд, билеты и маршрут по руинам', kind: 'practical' },
    { slug: 'kolizey-rim', title: 'Колизей в Риме: билеты, арена и маршрут на полдня', kind: 'practical' },
  ],
  'jordan': [
    { slug: 'petra-iordaniya', title: 'Петра в Иордании: маршрут на день и второй заход', kind: 'practical' },
    { slug: 'wadi-rum-iz-akaby', title: 'Вади-Рам из Акабы: вход, джип-тур и маршрут на один день', kind: 'practical' },
  ],
  'mexico': [
    { slug: 'chichen-itsa', title: 'Чичен-Ица: что посмотреть, билет и утренний маршрут', kind: 'practical' },
  ],
  'kazakhstan': [
    { slug: 'charynskiy-kanon', title: 'Чарынский каньон: день из Алматы и Долина замков', kind: 'practical' },
    { slug: 'shymbulak-iz-almaty', title: 'Шымбулак из Алматы без лыж: канатка, билеты и спуск', kind: 'practical' },
  ],
  'cambodia': [
    { slug: 'angkor-vat', title: 'Ангкор-Ват: как осмотреть храм, галереи и Бакан', kind: 'practical' },
  ],
  'malaysia': [
    { slug: 'bashni-petronas', title: 'Башни Петронас: билеты, подъём и прогулка по KLCC', kind: 'practical' },
  ],
  'australia-east': [
    { slug: 'bondi-beach-sydney', title: 'Пляж Бонди в Сиднее. Как попасть в бассейн у океана и дойти до Куджи', kind: 'practical' },
    { slug: 'taronga-zoo-sydney', title: 'Таронга в Сиднее: что посмотреть и какой вход выбрать', kind: 'guide' },
  ],
  'spain': [
    { slug: 'madrid-gde-ostanovitsya', title: 'Где остановиться в Мадриде: какой район выбрать', kind: 'guide' },
    { slug: 'dom-balo-barselona', title: 'Дом Бальо в Барселоне: билеты и выход на крышу', kind: 'guide' },
  ],
  'hong-kong': [
    { slug: 'chto-posmotret-v-gonkonge', title: 'Что посмотреть в Гонконге за 3 дня: бухта, Пик и Лантау', kind: 'guide' },
  ],
  'abkhazia': [
    { slug: 'abkhazia-2026', title: 'Абхазия 2026: стоит ли ехать, цены, как добраться', kind: 'guide' },
    { slug: 'zagranpasport-v-abhaziyu-2026', title: 'Нужен ли загранпаспорт в Абхазию — документы на границе', kind: 'visa' },
    { slug: 'chto-privezti-iz-abhazii-2026', title: 'Что привезти из Абхазии — еда, вино и что не пустят через границу', kind: 'guide' },
    { slug: 'skolko-stoit-nedelya-v-rossii-2026', title: 'Сколько стоит неделя в России и Абхазии 2026: пять направлений', kind: 'guide' },
  ],
  'japan': [
    { slug: 'japan-guide-2026', title: 'Япония 2026: гайд без воды', kind: 'guide' },
    { slug: 'japan-visa-2026', title: 'Виза в Японию для россиян 2026', kind: 'visa' },
    { slug: 'japan-golden-week-2026', title: 'Золотая неделя в Японии 2026', kind: 'season' },
  ],
  'south-korea': [
    { slug: 'kenbokkun-seoul', title: 'Кёнбоккун: билеты, караул и маршрут по дворцу', kind: 'guide' },
    { slug: 'south-korea-visa-2026', title: 'Виза в Южную Корею 2026: K-ETA, сроки, что спросят на границе', kind: 'visa' },
  ],
  'antarctica': [
    { slug: 'antarctica-cruise-2026', title: 'Круиз в Антарктиду 2026: цена, маршрут, мой опыт', kind: 'guide' },
  ],
  'bali': [
    { slug: 'bali-guide-2026', title: 'Бали 2026: виза, цены, районы', kind: 'guide' },
    { slug: 'hram-uluvatu-bali', title: 'Храм Улувату: билеты, кечак и как добраться', kind: 'practical' },
  ],
  'hainan': [
    { slug: 'peresadka-v-pekine', title: 'Пересадка в Пекине: аэропорт, багаж и выход в город', kind: 'practical' },
    { slug: 'fukuok-ili-haynan', title: 'Фукуок или Хайнань: сезон, бухта и полный бюджет', kind: 'guide' },
    { slug: 'hainan-guide-2026', title: 'Хайнань 2026: безвиз, Alipay, VPN, цены', kind: 'guide' },
  ],
  'india-goa': [
    { slug: 'dudhsagar-goa', title: 'Водопад Дудхсагар в Гоа. Докуда довезёт джип', kind: 'practical' },
    { slug: 'goa-guide-2026', title: 'Отдых на Гоа 2026: сезон, цены, Северный или Южный', kind: 'guide' },
  ],
  'china': [
    { slug: 'peresadka-v-pekine', title: 'Пересадка в Пекине: аэропорт, багаж и выход в город', kind: 'practical' },
    { slug: 'bilety-na-poezd-v-kitae', title: 'Как купить билеты на поезд в Китае', kind: 'practical' },
    { slug: 'china-guide-2026', title: 'Когда лучше ехать в Китай: месяцы и регионы', kind: 'guide' },
    { slug: 'hainan-guide-2026', title: 'Хайнань 2026 — тропический Китай', kind: 'guide' },
    { slug: 'esim-zagranicey-2026', title: 'Связь за границей: обход файрвола Китая', kind: 'guide' },
    { slug: 'pay-abroad-2026', title: 'Карты и наличные за границей: ограничения и комиссии', kind: 'guide' },
  ],
  'uae': [
    { slug: 'uae-guide-2026', title: 'Дубай 2026 для россиян: безвиз 90 дней, цены, сезон', kind: 'guide' },
    { slug: 'pay-abroad-2026', title: 'Как платить за границей россиянам 2026', kind: 'guide' },
    { slug: 'novyy-god-2027-kuda-poehat', title: 'Куда поехать на Новый год 2027: цены и крайние сроки', kind: 'season' },
    { slug: 'luvr-abu-dabi', title: "Лувр Абу-Даби: стоит ли идти и какой билет выбрать", kind: 'practical' },
  ],
  'georgia': [
    { slug: 'georgia-guide-2026', title: 'Грузия 2026: виза 365 дней, страховка, цены, маршрут', kind: 'guide' },
    { slug: 'georgia-insurance-2026', title: 'Страховка в Грузию: франшиза, лимиты и условия полиса', kind: 'insurance' },
    { slug: 'strahovka-dlya-aktivnogo-otdyha', title: 'Страховка для активного отдыха: как проверить условия', kind: 'insurance' },
    { slug: 'pay-georgia-2026', title: 'Как платить в Грузии: карты РФ не работают', kind: 'guide' },
    { slug: 'turkey-guide-2026', title: 'Турция 2026 — соседнее безвизовое направление', kind: 'guide' },
  ],
  'turkey': [
    { slug: 'turkey-guide-2026', title: 'Турция 2026 россиянам: безвиз, цены, маршрут', kind: 'guide' },
    { slug: 'pay-abroad-2026', title: 'Как платить за границей россиянам 2026', kind: 'guide' },
    { slug: 'esim-zagranicey-2026', title: 'Связь за границей 2026: eSIM и SIM', kind: 'guide' },
    { slug: 'cappadocia-2026', title: 'Каппадокия 2026: полёт на шаре, цена, как добраться', kind: 'guide' },
    { slug: 'paromy-stambula', title: "Паромы Стамбула: маршруты по Босфору и оплата", kind: 'practical' },
  ],
  'uganda': [
    { slug: 'uganda-safari-2026', title: 'Уганда 2026: гориллы Бвинди и сафари', kind: 'guide' },
  ],
  'ecuador': [
    { slug: 'galapagos-2026', title: 'Галапагосы 2026: что я видел и сколько стоит', kind: 'guide' },
    { slug: 'amazonia-ecuador-2026', title: 'Амазония после Галапагосов: джунгли Эквадора, цены и кого видно', kind: 'guide' },
  ],
  'new-zealand': [
    { slug: 'aurora-new-zealand-2026', title: 'Южное сияние в Новой Зеландии 2026', kind: 'guide' },
    { slug: 'milford-sound-2026', title: 'Милфорд-Саунд 2026: каяк и круиз', kind: 'guide' },
  { slug: 'roys-peak-2026', title: 'Roys Peak: подъём к главному кадру Новой Зеландии', kind: 'guide' },
  ],
  'bolivia': [
    { slug: 'bolivia-guide-2026', title: 'Боливия 2026: тур по Уюни за $130, безвиз 90 дней', kind: 'guide' },
    { slug: 'peru-guide-2026', title: 'Перу 2026 — соседний маршрут (Мачу-Пикчу)', kind: 'guide' },
    { slug: 'pay-abroad-2026', title: 'Как платить за границей россиянам 2026', kind: 'guide' },
  ],
  'argentina': [
    { slug: 'iguasu-argentina', title: 'Водопады Игуасу в Аргентине. Что успеть за один день', kind: 'practical' },
    { slug: 'patagonia-2026', title: 'Патагония своим ходом: Фицрой, Перито-Морено и переход в Чили', kind: 'guide' },
    { slug: 'chile-guide-2026', title: 'Чили 2026: Патагония и Атакама за $1500, безвиз', kind: 'guide' },
    { slug: 'pay-abroad-2026', title: 'Как платить за границей россиянам 2026', kind: 'guide' },
  ],
  'chile': [
    { slug: 'chile-guide-2026', title: 'Чили 2026: Патагония и Атакама за $1500, безвиз', kind: 'guide' },
    { slug: 'peru-guide-2026', title: 'Перу 2026 — соседний маршрут (Мачу-Пикчу)', kind: 'guide' },
    { slug: 'pay-abroad-2026', title: 'Как платить за границей россиянам 2026', kind: 'guide' },
    { slug: 'patagonia-2026', title: 'Патагония своим ходом: Фицрой, Перито-Морено и переход в Чили', kind: 'guide' },
  ],
  'peru': [
    { slug: 'peru-guide-2026', title: 'Перу 2026 россиянам: 12 дней за $1200, Мачу-Пикчу', kind: 'guide' },
    { slug: 'bolivia-guide-2026', title: 'Боливия 2026 — соседний маршрут (Уюни)', kind: 'guide' },
    { slug: 'pay-abroad-2026', title: 'Как платить за границей россиянам 2026', kind: 'guide' },
  ],
  'vietnam': [
    { slug: 'fukuok-ili-haynan', title: 'Фукуок или Хайнань: сезон, бухта и полный бюджет', kind: 'guide' },
    { slug: 'vietnam-guide-2026', title: 'Вьетнам 2026: виза, Нячанг, Фукуок, цены', kind: 'guide' },
    { slug: 'nyachang-fukuok-2026', title: 'Нячанг или Фукуок 2026: где лучше отдыхать', kind: 'guide' },
    { slug: 'pay-abroad-2026', title: 'Как платить за границей россиянам 2026', kind: 'guide' },
  ],
  'thailand': [
    { slug: 'thailand-guide-2026', title: 'Таиланд 2026: виза, Пхукет, Самуи, цены', kind: 'guide' },
    { slug: 'phuket-samui-2026', title: 'Пхукет или Самуи 2026: где лучше отдыхать', kind: 'guide' },
    { slug: 'krabi-phuket-2027', title: 'Краби или Пхукет: куда ехать зимой 2027', kind: 'guide' },
    { slug: 'pay-abroad-2026', title: 'Как платить за границей россиянам 2026', kind: 'guide' },
    { slug: 'novyy-god-2027-kuda-poehat', title: 'Куда поехать на Новый год 2027: цены и крайние сроки', kind: 'season' },
  ],
  'egypt': [
    { slug: 'bolshoy-egipetskiy-muzey', title: 'Большой Египетский музей: билеты и план посещения', kind: 'practical' },
    { slug: 'kair-iz-hurgady', title: 'Каир из Хургады: дорога, экскурсии и полные расходы', kind: 'practical' },
    { slug: 'egypt-guide-2026', title: 'Египет 2026: виза, Хургада, Шарм, цены', kind: 'guide' },
    { slug: 'hurghada-sharm-2026', title: 'Хургада или Шарм 2026: где лучше отдыхать', kind: 'guide' },
    { slug: 'pay-abroad-2026', title: 'Как платить за границей россиянам 2026', kind: 'guide' },
    { slug: 'novyy-god-2027-kuda-poehat', title: 'Куда поехать на Новый год 2027: цены и крайние сроки', kind: 'season' },
  ],
  'kamchatka': [
    { slug: 'kamchatka-guide-2026', title: 'Камчатка 2026: что посмотреть, когда ехать, цены', kind: 'guide' },
    { slug: 'skolko-stoit-nedelya-v-rossii-2026', title: 'Сколько стоит неделя в России и Абхазии 2026: пять направлений', kind: 'guide' },
  ],
  'dagestan': [
    { slug: 'sulakskiy-kanon', title: 'Сулакский каньон из Махачкалы. Где садиться на катер', kind: 'practical' },
    { slug: 'dagestan-guide-2026', title: 'Отдых в Дагестане 2026: маршрут, цены, без машины', kind: 'guide' },
    { slug: 'skolko-stoit-nedelya-v-rossii-2026', title: 'Сколько стоит неделя в России и Абхазии 2026: пять направлений', kind: 'guide' },
  ],
  'altai': [
    { slug: 'altai-guide-2026', title: 'Отдых на Алтае 2026: маршрут, цены, когда ехать', kind: 'guide' },
    { slug: 'skolko-stoit-nedelya-v-rossii-2026', title: 'Сколько стоит неделя в России и Абхазии 2026: пять направлений', kind: 'guide' },
  ],
  'karelia': [
    { slug: 'kareliya-guide-2026', title: 'Карелия 2026: что посмотреть, как добраться, цены', kind: 'guide' },
    { slug: 'gornyy-park-ruskeala-2026', title: 'Горный парк Рускеала 2026: билеты, как добраться', kind: 'guide' },
    { slug: 'ostrov-kizhi-2026', title: 'Остров Кижи 2026: метеор, билеты, что посмотреть', kind: 'guide' },
    { slug: 'ostrov-valaam-2026', title: 'Остров Валаам 2026: как добраться, монастырь', kind: 'guide' },
    { slug: 'skolko-stoit-nedelya-v-rossii-2026', title: 'Сколько стоит неделя в России и Абхазии 2026: пять направлений', kind: 'guide' },
  ],
  'morocco': [
    { slug: 'morocco-guide-2026', title: 'Марокко 2026: безвиз 90 дней, маршрут, цены', kind: 'guide' },
    { slug: 'marrakesh-za-odin-den', title: "Марракеш за один день: маршрут по медине и вариант с Мажорелем", kind: 'practical' },
  ],
  'kenya': [
    { slug: 'kenya-guide-2026', title: 'Кения 2026: сафари, виза eTA, бюджет', kind: 'guide' },
    { slug: 'diani-kenya', title: "Диани после сафари: где остановиться и как добраться", kind: 'practical' },
  ],
  'armenia': [
    { slug: 'gde-ostanovitsya-v-erevane', title: 'Где остановиться в Ереване на 2–3 дня', kind: 'practical' },
    { slug: 'armenia-guide-2026', title: 'Армения 2026 для россиян: безвиз, внутренний паспорт, цены', kind: 'guide' },
  ],
  'azerbaijan': [
    { slug: 'azerbaijan-guide-2026', title: 'Азербайджан 2026 для россиян: виза, Баку, цены', kind: 'guide' },
  ],
  'sri-lanka': [
    { slug: 'sri-lanka-guide-2026', title: 'Шри-Ланка 2026 для россиян: виза бесплатно, сезоны, цены', kind: 'guide' },
    { slug: 'sigiriya', title: "Сигирия: как спланировать подъём и посещение", kind: 'practical' },
  ],
  'south-africa': [
    { slug: 'south-africa-guide-2026', title: 'ЮАР 2026 для россиян: безвиз, декларация, Кейптаун и Крюгер', kind: 'guide' },
    { slug: 'kirstenbosh', title: "Кирстенбош: что посмотреть и сколько времени оставить", kind: 'practical' },
  ],
  'tanzania': [
    { slug: 'zanzibar-2026', title: 'Занзибар 2026: прямые рейсы, обязательная страховка, сезоны', kind: 'guide' },
  ],
  'seychelles': [
    { slug: 'morskoy-park-svyatoy-anny-seyshely', title: 'Морской парк Святой Анны с Маэ, рифы и остров Мойенн', kind: 'practical' },
    { slug: 'seychelles-2026', title: 'Сейшелы 2026: когда ехать, какой берег, почём неделя', kind: 'guide' },
  ],
  'mauritius': [
    { slug: 'mauritius-2026', title: 'Маврикий 2026: когда ехать, какой берег, почём неделя', kind: 'guide' },
  ],
  'nepal': [
    { slug: 'strahovka-dlya-trekkinga-v-nepale', title: 'Страховка для треккинга в Непале: высота и эвакуация', kind: 'insurance' },
    { slug: 'nepal-everest-trek-2026', title: 'Базовый лагерь Эвереста и Гокио 2026: сезоны, пермиты, бюджет', kind: 'guide' },
    { slug: 'strahovka-dlya-aktivnogo-otdyha', title: 'Страховка для активного отдыха: как проверить условия', kind: 'insurance' },
  ],
  'singapore': [
    { slug: 'gardens-by-the-bay', title: "Gardens by the Bay: бесплатные зоны и платные павильоны", kind: 'practical' },
  ],
  'oman': [
    { slug: 'fort-nizva', title: 'Форт Низва: билеты, часы работы и осмотр', kind: 'practical' },
    { slug: 'maskat-za-odin-den', title: "Маскат за один день: маршрут от мечети до Матраха", kind: 'practical' },
  ],
  'croatia': [
    { slug: 'plitvitskie-ozyora', title: "Плитвицкие озёра: как выбрать маршрут на один день", kind: 'practical' },
  ],
  'uzbekistan': [
    { slug: 'samarkand-za-dva-dnya', title: "Самарканд за два дня: маршрут без лишних переездов", kind: 'practical' },
  ],
};
