import type {
  ChatMessage,
  ChatRoom,
  ChurchInfo,
  CuratorConference,
  CuratorStream,
  MessengerMember,
  MinistryId,
  MinistryItem,
  QuorumVoteRequest,
  ScriptureBookChapters,
  StickerItem,
  StreamGift,
  TempleCampaign,
  WorshipRelease,
} from '../types/messenger';

export const MINISTRIES_LIST: MinistryItem[] = [
  {
    id: 'pastoral',
    order: 1,
    title: 'Пасторское служение',
    shortTitle: 'Пастор',
    description: 'Духовное попечение, проповедь Слова и руководство общиной',
    isClosedCouncil: true,
  },
  {
    id: 'deacon',
    order: 2,
    title: 'Диаконское служение',
    shortTitle: 'Диакон',
    description: 'Практическая забота о церкви, причастие и служение столам',
    isClosedCouncil: true,
  },
  {
    id: 'administrative',
    order: 3,
    title: 'Административное служение',
    shortTitle: 'Администратор',
    description: 'Координация расписания, ресурсов и церковного порядка',
    isClosedCouncil: true,
  },
  {
    id: 'altar',
    order: 4,
    title: 'Алтарное служение',
    shortTitle: 'Алтарное',
    description: 'Духовное сопровождение у алтаря, ходатайство и принятие кающихся',
    isClosedCouncil: true,
  },
  {
    id: 'prayer',
    order: 5,
    title: 'Молитвенное служение',
    shortTitle: 'Молитвенное',
    description: 'Молитвенные цепочки, посты и ходатайство за нужды церкви',
  },
  {
    id: 'worship',
    order: 6,
    title: 'Служение прославления',
    shortTitle: 'Прославление',
    description: 'Музыкальное и хоровое поклонение, авторские релизы и репетиции',
  },
  {
    id: 'media_tech',
    order: 7,
    title: 'Медиа- и техническое служение',
    shortTitle: 'Медиа',
    description: 'Звук, свет, видеосъёмка, прямые трансляции и дизайн',
  },
  {
    id: 'youth',
    order: 8,
    title: 'Молодёжное служение',
    shortTitle: 'Молодёжь',
    description: 'Общение, наставничество и выезды для молодёжи церкви',
  },
  {
    id: 'teen',
    order: 9,
    title: 'Подростковое служение',
    shortTitle: 'Подростки',
    description: 'Клубы, лагеря и библейские уроки для подростков',
  },
  {
    id: 'children',
    order: 10,
    title: 'Детское служение',
    shortTitle: 'Детское',
    description: 'Воскресная школа, творчество и библейские истории для детей',
  },
  {
    id: 'home_groups',
    order: 11,
    title: 'Домашние группы',
    shortTitle: 'Домашние группы',
    description: 'Малые библейские общения по домам и наставничество',
  },
  {
    id: 'evangelism_missions',
    order: 12,
    title: 'Евангелизационное и миссионерское служение',
    shortTitle: 'Миссия',
    description: 'Благовестие, миссионерские поездки и открытие новых церквей',
  },
  {
    id: 'social_mercy',
    order: 13,
    title: 'Социальное служение и милосердие',
    shortTitle: 'Милосердие',
    description: 'Помощь нуждающимся, реабилитация, больницы и дома престарелых',
  },
  {
    id: 'family',
    order: 14,
    title: 'Семейное служение',
    shortTitle: 'Семейное',
    description: 'Укрепление христианских браков, подготовка пар и поддержка семей',
  },
  {
    id: 'hospitality',
    order: 15,
    title: 'Служение гостеприимства',
    shortTitle: 'Гостеприимство',
    description: 'Встреча гостей на входе, чайные столы и уют в доме молитвы',
  },
  {
    id: 'patrons_trustees',
    order: 16,
    title: 'Служение меценатов и попечителей',
    shortTitle: 'Попечители',
    description: 'Поддержка строительства храмов, миссий и социальных проектов',
    isClosedCouncil: true,
  },
  {
    id: 'parishioner',
    order: 17,
    title: 'Прихожанин',
    shortTitle: 'Прихожанин',
    description: 'Базовый статус члена или гостя поместной евангельской церкви',
  },
];

export const MINISTRY_BY_ID: Record<MinistryId, MinistryItem> = MINISTRIES_LIST.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<MinistryId, MinistryItem>
);

export const RUSSIAN_EVANGELICAL_CHURCHES: ChurchInfo[] = [
  { id: 'ch-moscow-1', name: 'Церковь «Благая Весть»', city: 'Москва', union: 'РОСХВЕ' },
  { id: 'ch-moscow-2', name: 'Церковь «Слово Жизни»', city: 'Москва', union: 'РОСХВЕ' },
  { id: 'ch-moscow-3', name: 'Московская Центральная Церковь ЕХБ', city: 'Москва', union: 'РСЕХБ' },
  { id: 'ch-moscow-4', name: 'Церковь «Роса»', city: 'Москва', union: 'РЦХВЕ' },
  { id: 'ch-spb-1', name: 'Церковь «Миссия Благая Весть»', city: 'Санкт-Петербург', union: 'РОСХВЕ' },
  { id: 'ch-spb-2', name: 'Церковь «Слово Истины»', city: 'Санкт-Петербург', union: 'РЦХВЕ' },
  { id: 'ch-perm-1', name: 'Церковь «Новый Завет»', city: 'Пермь', union: 'РЦХВЕ' },
  { id: 'ch-novosib-1', name: 'Церковь «Завет»', city: 'Новосибирск', union: 'РЦХВЕ' },
  { id: 'ch-krasnodar-1', name: 'Церковь «Вифания»', city: 'Краснодар', union: 'РЦХВЕ' },
  { id: 'ch-ekb-1', name: 'Церковь «Новая Жизнь»', city: 'Екатеринбург', union: 'РОСХВЕ' },
  { id: 'ch-kazan-1', name: 'Церковь «Краеугольный камень»', city: 'Казань', union: 'РОСХВЕ' },
  { id: 'ch-tree-of-life', name: 'Соборная церковь «Дерево Жизни»', city: 'Россия', union: 'РОСХВЕ' },
  { id: 'ch-custom', name: 'Другая поместная церковь', city: 'Россия', union: 'Евангельская' },
];

// No hardcoded fake demo users, fake campaigns, or fake balances — populated strictly by real users & relay
export const INITIAL_MEMBERS: MessengerMember[] = [];

export const DEFAULT_TEMPLE_CAMPAIGNS: Record<string, TempleCampaign> = {};

// Only empty structural closed councils (populated as real members register or join)
export const INITIAL_ROOMS: ChatRoom[] = [
  {
    id: 'room-council-pastoral',
    title: 'Совет пасторов',
    subtitle: 'Закрытый совет · Кворум 10 голосов',
    category: 'closed_council',
    ministryId: 'pastoral',
    isClosedCouncil: true,
    memberIds: [],
    guestIds: [],
    unreadCount: 0,
    lastActivity: '',
  },
  {
    id: 'room-council-altar',
    title: 'Алтарный совет',
    subtitle: 'Закрытый совет · Кворум 10 голосов',
    category: 'closed_council',
    ministryId: 'altar',
    isClosedCouncil: true,
    memberIds: [],
    guestIds: [],
    unreadCount: 0,
    lastActivity: '',
  },
  {
    id: 'room-council-patrons',
    title: 'Совет попечителей и строителей храмов',
    subtitle: 'Закрытый совет · Кворум 10 голосов',
    category: 'closed_council',
    ministryId: 'patrons_trustees',
    isClosedCouncil: true,
    memberIds: [],
    guestIds: [],
    unreadCount: 0,
    lastActivity: '',
  },
];

export const INITIAL_QUORUM_REQUESTS: QuorumVoteRequest[] = [];

export const INITIAL_MESSAGES: Record<string, ChatMessage[]> = {};

export const INITIAL_WORSHIP_RELEASES: WorshipRelease[] = [];

export const INITIAL_CONFERENCES: CuratorConference[] = [];

export const INITIAL_STREAMS: CuratorStream[] = [];

export const PILGRIM_STICKERS: StickerItem[] = [
  { id: 'white_dove', title: 'Белый голубь', caption: 'Мир Христов да владычествует в сердце' },
  { id: 'scripture_scroll', title: 'Свиток Писания', caption: 'Слово Твоё — светильник ноге моей' },
  { id: 'lamp_light', title: 'Светильник', caption: 'Да светит свет ваш пред людьми' },
  { id: 'peace_home', title: 'Мир дому', caption: 'Мир дому сему и всем живущим в нём' },
  { id: 'praying_hands', title: 'Молитва', caption: 'Помолимся друг за друга в духе' },
  { id: 'blessing_crown', title: 'Благословение', caption: 'Да благословит тебя Господь и сохранит' },
  { id: 'bread_cup', title: 'Хлеб и чаша', caption: 'Преломление хлеба и общение святых' },
  {
    id: 'parable_pilgrim_dawn',
    title: 'Открытка-притча: Путь пилигрима',
    caption: 'Дорогу осилит идущий с Господом на рассвете',
    isParableCard: true,
  },
  {
    id: 'parable_vine_branches',
    title: 'Открытка-притча: Лоза и ветви',
    caption: 'Пребудьте во Мне, и принесёте много плода',
    isParableCard: true,
  },
];

// Strictly in Russian Rubles (₽)
export const STREAM_GIFTS: StreamGift[] = [
  { id: 'lamp', title: 'Светильник', amountRub: 100 },
  { id: 'myrrh', title: 'Благовоние', amountRub: 300 },
  { id: 'bread', title: 'Хлеб общения', amountRub: 500 },
  { id: 'cornerstone', title: 'Камень храма', amountRub: 1000 },
];

export const SYNODAL_STUDY_BOOKS: ScriptureBookChapters[] = [
  {
    id: 'psalms',
    title: 'Псалтирь',
    chapters: {
      22: [
        { verse: 1, text: 'Господь — Пастырь мой; я ни в чём не буду нуждаться:' },
        { verse: 2, text: 'Он покоит меня на злачных пажитях и водит меня к водам тихим,' },
        { verse: 3, text: 'подкрепляет душу мою, направляет меня на стези правды ради имени Своего.' },
        {
          verse: 4,
          text: 'Если я пойду и долиною смертной тени, не убоюсь зла, потому что Ты со мной; Твой жезл и Твой посох — они успокаивают меня.',
        },
        {
          verse: 6,
          text: 'Так, благость и милость да сопровождают меня во все дни жизни моей, и я пребуду в доме Господнем многие дни.',
        },
      ],
      90: [
        { verse: 1, text: 'Живущий под кровом Всевышнего под сенью Всемогущего покоится,' },
        { verse: 2, text: 'говорит Господу: «прибежище моё и защита моя, Бог мой, на Которого я уповаю!»' },
        { verse: 4, text: 'перьями Своими осенит тебя, и под крыльями Его будешь безопасен; щит и ограждение — истина Его.' },
        { verse: 11, text: 'ибо Ангелам Своим заповедает о тебе — охранять тебя на всех путях твоих:' },
      ],
      120: [
        { verse: 1, text: 'Возвожу очи мои к горам, откуда придёт помощь моя.' },
        { verse: 2, text: 'Помощь моя от Господа, сотворившего небо и землю.' },
        { verse: 8, text: 'Господь будет охранять выхождение твоё и вхождение твоё отныне и вовек.' },
      ],
    },
  },
  {
    id: 'john',
    title: 'Евангелие от Иоанна',
    chapters: {
      1: [
        { verse: 1, text: 'В начале было Слово, и Слово было у Бога, и Слово было Бог.' },
        { verse: 4, text: 'В Нём была жизнь, и жизнь была свет человеков.' },
        { verse: 5, text: 'И свет во тьме светит, и тьма не объяла его.' },
      ],
      14: [
        { verse: 1, text: 'Да не смущается сердце ваше; веруйте в Бога, и в Меня веруйте.' },
        { verse: 6, text: 'Иисус сказал ему: Я есмь путь и истина и жизнь; никто не приходит к Отцу, как только через Меня.' },
        {
          verse: 27,
          text: 'Мир оставляю вам, мир Мой даю вам; не так, как мир даёт, Я даю вам. Да не смущается сердце ваше и да не устрашается.',
        },
      ],
      15: [
        { verse: 5, text: 'Я есмь лоза, а вы ветви; кто пребывает во Мне, и Я в нём, тот приносит много плода; ибо без Меня не можете делать ничего.' },
        { verse: 12, text: 'Сия есть заповедь Моя, да любите друг друга, как Я возлюбил вас.' },
      ],
    },
  },
  {
    id: 'proverbs',
    title: 'Притчи Соломона',
    chapters: {
      3: [
        { verse: 5, text: 'Надейся на Господа всем сердцем твоим, и не полагайся на разум твой.' },
        { verse: 6, text: 'Во всех путях твоих познавай Его, и Он направит стези твои.' },
      ],
      4: [
        { verse: 23, text: 'Больше всего хранимого храни сердце твоё, потому что из него источники жизни.' },
      ],
      18: [
        { verse: 11, text: 'Имя Господа — крепкая башня: убегает в неё праведник — и безопасен.' },
      ],
    },
  },
  {
    id: 'corinthians1',
    title: '1-е Коринфянам',
    chapters: {
      13: [
        { verse: 4, text: 'Любовь долготерпит, милосердствует, любовь не завидует, любовь не превозносится, не гордится,' },
        { verse: 7, text: 'всё покрывает, всему верит, всего надеется, всё переносит.' },
        { verse: 13, text: 'А теперь пребывают сии три: вера, надежда, любовь; но любовь из них больше.' },
      ],
    },
  },
];
