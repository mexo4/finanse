/**
 * Rejestr ikon kategorii, kont i szablonów (lucide-react, licencja ISC).
 * Ikony są podzielone na grupy i mają polskie słowa kluczowe do wyszukiwania.
 * Klucze są zapisywane w danych – istniejących kluczy nie wolno zmieniać.
 * Wartość „emoji:<znak>” oznacza dowolne emoji wybrane przez użytkownika.
 */
import {
  Activity, AlarmClock, Ambulance, Anchor, Apple, Archive, Armchair, Award, Baby, Backpack, BadgeCheck, BadgeDollarSign,
  BadgePercent, Banana, Bandage, Banknote, Bath, Battery, BatteryCharging, Bed, Beef, Beer, Bell, Bike, Bird, Bitcoin,
  Bone, Book, BookOpen, Bot, Boxes, Brain, Briefcase, Brush, Building, Building2, Bus, BusFront, Cake, CakeSlice,
  Calculator, Calendar, Camera, Candy, Car, CarTaxiFront, Caravan, Carrot, Cat, ChartCandlestick, ChartColumn, ChartLine,
  ChartPie, Cherry, Church, Cigarette, CircleDollarSign, CircleQuestionMark, Citrus, Clapperboard, Clock, Cloud, Clover,
  Code, Coffee, Coins, Compass, Construction, Cookie, Cpu, CreditCard, Croissant, Crown, CupSoda, Dices, Dog, DollarSign,
  Donut, DoorOpen, Drill, Droplet, Droplets, Drumstick, Dumbbell, Egg, Euro, Eye, Factory, Fence, FileText, Film, Fish,
  Flag, Flame, Flower, Flower2, Footprints, Fuel, Gamepad2, Gavel, Gem, Ghost, Gift, Glasses, GlassWater, Globe, Goal,
  GraduationCap, Grape, Guitar, Hamburger, Hammer, Handbag, HandCoins, HandHeart, Handshake, HardDrive, HardHat,
  Headphones, Heart, HeartHandshake, HeartPulse, Hospital, Hotel, Hourglass, House, IceCreamBowl, IceCreamCone,
  Joystick, Key, Lamp, Landmark, Laptop, Leaf, Library, Lightbulb, Lock, Luggage, Mail, Map, MapPin, Martini, Medal,
  MessageCircle, Mic, Milk, Monitor, Motorbike, Mountain, MountainSnow, Music, Newspaper, Package, Paintbrush, Palette,
  PartyPopper, PawPrint, Pencil, Percent, Phone, Piano, PiggyBank, Pill, Pizza, Plane, PlaneTakeoff, Plug, Popcorn,
  PoundSterling, Printer, Puzzle, Rabbit, Radio, Receipt, ReceiptText, Recycle, Repeat, Rocket, Route, Sailboat, Salad,
  Sandwich, Scale, School, Scissors, Scooter, Server, Shield, ShieldCheck, Ship, Shirt, ShoppingBag, ShoppingBasket,
  ShoppingCart, ShowerHead, Shovel, Skull, Smartphone, Smile, Snowflake, Sofa, Soup, Sparkles, SprayCan, Sprout,
  SquareParking, Star, Stethoscope, Store, Sun, Swords, Syringe, Tablet, Tag, Tags, Tent, Thermometer, Ticket,
  TicketPercent, Tractor, TrainFront, TramFront, Trash2, TreePalm, TreePine, Trees, TrendingDown, TrendingUp, Trophy,
  Truck, Turtle, Tv, Umbrella, User, Users, Utensils, UtensilsCrossed, Vault, Volleyball, Wallet, WalletCards,
  Warehouse, Watch, Waves, Wheat, Wifi, Wine, Wrench, Zap,
  type LucideIcon,
} from 'lucide-react'

type Entry = [key: string, icon: LucideIcon, keywords: string]

export interface IconGroup {
  label: string
  icons: Entry[]
}

export const ICON_GROUPS: IconGroup[] = [
  {
    label: 'Finanse',
    icons: [
      ['wallet', Wallet, 'portfel gotówka'], ['banknote', Banknote, 'banknot gotówka pieniądze'], ['landmark', Landmark, 'bank'],
      ['piggy-bank', PiggyBank, 'skarbonka oszczędności'], ['credit-card', CreditCard, 'karta kredytowa debetowa'],
      ['wallet-cards', WalletCards, 'karty portfel'], ['vault', Vault, 'sejf skarbiec'], ['chart-line', ChartLine, 'wykres inwestycje'],
      ['chart-candlestick', ChartCandlestick, 'giełda akcje maklerskie'], ['chart-pie', ChartPie, 'wykres kołowy udziały'],
      ['chart-column', ChartColumn, 'wykres słupkowy'], ['trending-up', TrendingUp, 'wzrost zysk'], ['trending-down', TrendingDown, 'spadek strata'],
      ['coins', Coins, 'monety drobne'], ['hand-coins', HandCoins, 'kieszonkowe wypłata dawać'], ['bitcoin', Bitcoin, 'krypto kryptowaluty'],
      ['gem', Gem, 'diament klejnot'], ['briefcase', Briefcase, 'praca teczka pensja'], ['percent', Percent, 'procent odsetki'],
      ['badge-percent', BadgePercent, 'rabat promocja'], ['badge-dollar', BadgeDollarSign, 'cena dolar'], ['circle-dollar', CircleDollarSign, 'dolar'],
      ['dollar', DollarSign, 'dolar usd'], ['euro', Euro, 'euro eur'], ['pound', PoundSterling, 'funt gbp'],
      ['receipt', Receipt, 'paragon rachunek'], ['receipt-text', ReceiptText, 'faktura rachunek'], ['calculator', Calculator, 'kalkulator podatki'],
      ['scale', Scale, 'waga bilans prawo'], ['building', Building, 'budynek firma'], ['building-2', Building2, 'biuro firma'],
      ['handshake', Handshake, 'umowa dług pożyczka'],
    ],
  },
  {
    label: 'Zakupy',
    icons: [
      ['basket', ShoppingBasket, 'koszyk spożywcze zakupy'], ['shopping-cart', ShoppingCart, 'wózek sklep zakupy'],
      ['shopping-bag', ShoppingBag, 'torba zakupy'], ['handbag', Handbag, 'torebka'], ['store', Store, 'sklep'],
      ['package', Package, 'paczka przesyłka'], ['boxes', Boxes, 'pudełka'], ['tag', Tag, 'metka cena'], ['tags', Tags, 'metki'],
      ['ticket-percent', TicketPercent, 'kupon zniżka'], ['gift', Gift, 'prezent upominek'], ['shirt', Shirt, 'ubrania koszulka odzież'],
      ['glasses', Glasses, 'okulary'], ['watch', Watch, 'zegarek'], ['footprints', Footprints, 'buty obuwie'], ['crown', Crown, 'luksus korona'],
    ],
  },
  {
    label: 'Jedzenie i picie',
    icons: [
      ['utensils', Utensils, 'jedzenie restauracja sztućce'], ['utensils-crossed', UtensilsCrossed, 'restauracja obiad'],
      ['coffee', Coffee, 'kawa kawiarnia'], ['hamburger', Hamburger, 'burger fast food'], ['pizza', Pizza, 'pizza'],
      ['sandwich', Sandwich, 'kanapka'], ['salad', Salad, 'sałatka'], ['soup', Soup, 'zupa'], ['croissant', Croissant, 'piekarnia rogalik'],
      ['egg', Egg, 'jajko'], ['fish', Fish, 'ryba'], ['beef', Beef, 'mięso'], ['drumstick', Drumstick, 'kurczak'], ['milk', Milk, 'mleko nabiał'],
      ['wheat', Wheat, 'chleb zboże'], ['apple', Apple, 'jabłko owoce'], ['banana', Banana, 'banan'], ['cherry', Cherry, 'wiśnia owoce'],
      ['grape', Grape, 'winogrono'], ['citrus', Citrus, 'cytryna'], ['carrot', Carrot, 'marchew warzywa'], ['cookie', Cookie, 'ciastko'],
      ['cake-slice', CakeSlice, 'ciasto deser'], ['cake', Cake, 'tort urodziny'], ['candy', Candy, 'słodycze cukierek'], ['donut', Donut, 'pączek'],
      ['ice-cream', IceCreamCone, 'lody'], ['ice-cream-bowl', IceCreamBowl, 'lody deser'], ['popcorn', Popcorn, 'popcorn kino'],
      ['cup-soda', CupSoda, 'napój'], ['glass-water', GlassWater, 'woda'], ['beer', Beer, 'piwo'], ['wine', Wine, 'wino'], ['martini', Martini, 'drink bar'],
    ],
  },
  {
    label: 'Transport i podróże',
    icons: [
      ['bus', Bus, 'autobus bus'], ['bus-front', BusFront, 'autobus komunikacja'], ['train', TrainFront, 'pociąg kolej pkp'],
      ['tram', TramFront, 'tramwaj'], ['car', Car, 'samochód auto'], ['taxi', CarTaxiFront, 'taksówka uber bolt'],
      ['fuel', Fuel, 'paliwo stacja benzyna'], ['parking', SquareParking, 'parking'], ['bike', Bike, 'rower'], ['scooter', Scooter, 'hulajnoga'],
      ['motorbike', Motorbike, 'motocykl skuter'], ['truck', Truck, 'ciężarówka przeprowadzka'], ['tractor', Tractor, 'traktor'],
      ['plane', Plane, 'samolot lot'], ['plane-takeoff', PlaneTakeoff, 'lotnisko wylot'], ['ship', Ship, 'statek prom'], ['sailboat', Sailboat, 'żaglówka'],
      ['anchor', Anchor, 'kotwica'], ['caravan', Caravan, 'przyczepa kemping'], ['map', Map, 'mapa'], ['map-pin', MapPin, 'miejsce lokalizacja'],
      ['route', Route, 'trasa podróż'], ['compass', Compass, 'kompas'], ['luggage', Luggage, 'walizka bagaż wakacje'], ['hotel', Hotel, 'hotel nocleg'],
      ['tent', Tent, 'namiot biwak'], ['mountain', Mountain, 'góry'], ['mountain-snow', MountainSnow, 'narty zima'],
      ['tree-palm', TreePalm, 'wakacje plaża'], ['umbrella', Umbrella, 'parasol ubezpieczenie'], ['globe', Globe, 'świat zagranica'],
      ['sun', Sun, 'słońce lato'], ['snowflake', Snowflake, 'zima śnieg'], ['waves', Waves, 'morze basen'],
    ],
  },
  {
    label: 'Rozrywka i hobby',
    icons: [
      ['ticket', Ticket, 'bilet koncert wydarzenie'], ['gamepad', Gamepad2, 'gry konsola'], ['joystick', Joystick, 'gry'],
      ['dices', Dices, 'planszówki kości'], ['puzzle', Puzzle, 'puzzle'], ['clapperboard', Clapperboard, 'kino film'], ['film', Film, 'film'],
      ['tv', Tv, 'telewizja streaming netflix'], ['music', Music, 'muzyka spotify'], ['guitar', Guitar, 'gitara'], ['piano', Piano, 'pianino'],
      ['mic', Mic, 'mikrofon karaoke'], ['headphones', Headphones, 'słuchawki'], ['radio', Radio, 'radio'], ['camera', Camera, 'aparat zdjęcia'],
      ['palette', Palette, 'sztuka malowanie'], ['brush', Brush, 'pędzel'], ['party-popper', PartyPopper, 'impreza'], ['trophy', Trophy, 'puchar nagroda'],
      ['medal', Medal, 'medal'], ['award', Award, 'nagroda'], ['goal', Goal, 'cel'], ['rocket', Rocket, 'rakieta'], ['swords', Swords, 'gry'],
      ['ghost', Ghost, 'halloween'], ['skull', Skull, 'czaszka'],
    ],
  },
  {
    label: 'Edukacja i technika',
    icons: [
      ['book-open', BookOpen, 'książka czytanie'], ['book', Book, 'książka'], ['library', Library, 'biblioteka'], ['newspaper', Newspaper, 'gazeta prasa'],
      ['graduation-cap', GraduationCap, 'szkoła studia nauka'], ['school', School, 'szkoła'], ['pencil', Pencil, 'ołówek'], ['backpack', Backpack, 'plecak szkoła'],
      ['laptop', Laptop, 'laptop komputer'], ['monitor', Monitor, 'monitor komputer'], ['smartphone', Smartphone, 'telefon komórka'],
      ['tablet', Tablet, 'tablet'], ['printer', Printer, 'drukarka'], ['cpu', Cpu, 'procesor sprzęt'], ['hard-drive', HardDrive, 'dysk'],
      ['wifi', Wifi, 'internet'], ['cloud', Cloud, 'chmura'], ['server', Server, 'serwer hosting'], ['code', Code, 'programowanie'], ['bot', Bot, 'ai robot'],
      ['phone', Phone, 'telefon abonament'], ['mail', Mail, 'poczta list'], ['message', MessageCircle, 'wiadomość'],
    ],
  },
  {
    label: 'Zdrowie i uroda',
    icons: [
      ['heart-pulse', HeartPulse, 'zdrowie'], ['pill', Pill, 'leki apteka'], ['syringe', Syringe, 'szczepienie'], ['stethoscope', Stethoscope, 'lekarz'],
      ['hospital', Hospital, 'szpital'], ['ambulance', Ambulance, 'pogotowie'], ['bandage', Bandage, 'plaster'], ['thermometer', Thermometer, 'termometr'],
      ['activity', Activity, 'aktywność'], ['brain', Brain, 'psycholog'], ['eye', Eye, 'okulista'], ['smile', Smile, 'dentysta uśmiech'],
      ['dumbbell', Dumbbell, 'siłownia sport'], ['volleyball', Volleyball, 'sport piłka'], ['sparkles', Sparkles, 'uroda kosmetyki'],
      ['scissors', Scissors, 'fryzjer'], ['spray-can', SprayCan, 'kosmetyki'], ['bath', Bath, 'łazienka'], ['shower', ShowerHead, 'prysznic'],
    ],
  },
  {
    label: 'Dom i rachunki',
    icons: [
      ['house', House, 'dom mieszkanie czynsz'], ['sofa', Sofa, 'meble'], ['armchair', Armchair, 'fotel meble'], ['bed', Bed, 'łóżko'],
      ['lamp', Lamp, 'lampa'], ['lightbulb', Lightbulb, 'żarówka prąd'], ['zap', Zap, 'prąd energia'], ['plug', Plug, 'gniazdko prąd'],
      ['battery', Battery, 'bateria'], ['battery-charging', BatteryCharging, 'ładowanie'], ['droplets', Droplets, 'woda'], ['droplet', Droplet, 'kropla woda'],
      ['flame', Flame, 'gaz ogrzewanie'], ['hammer', Hammer, 'remont'], ['wrench', Wrench, 'naprawa serwis'], ['drill', Drill, 'wiertarka remont'],
      ['paintbrush', Paintbrush, 'malowanie remont'], ['shovel', Shovel, 'ogród łopata'], ['key', Key, 'klucz wynajem'], ['lock', Lock, 'zamek'],
      ['door', DoorOpen, 'drzwi'], ['fence', Fence, 'płot'], ['flower', Flower, 'kwiaty'], ['flower-2', Flower2, 'kwiat'], ['sprout', Sprout, 'roślina ogród'],
      ['leaf', Leaf, 'liść eko'], ['trees', Trees, 'las'], ['tree-pine', TreePine, 'choinka święta'], ['recycle', Recycle, 'śmieci recykling'],
      ['trash', Trash2, 'śmieci wywóz'], ['repeat', Repeat, 'subskrypcja cykliczne'], ['calendar', Calendar, 'kalendarz'], ['clock', Clock, 'czas'],
      ['alarm-clock', AlarmClock, 'budzik'], ['hourglass', Hourglass, 'klepsydra'], ['bell', Bell, 'dzwonek przypomnienie'], ['file-text', FileText, 'dokument'],
      ['archive', Archive, 'archiwum'],
    ],
  },
  {
    label: 'Rodzina i zwierzęta',
    icons: [
      ['baby', Baby, 'dziecko niemowlę'], ['users', Users, 'rodzina ludzie'], ['user', User, 'osoba'], ['hand-heart', HandHeart, 'darowizna pomoc'],
      ['heart-handshake', HeartHandshake, 'wsparcie charytatywne'], ['heart', Heart, 'serce miłość'], ['star', Star, 'gwiazda ulubione'],
      ['paw-print', PawPrint, 'zwierzęta'], ['dog', Dog, 'pies'], ['cat', Cat, 'kot'], ['bird', Bird, 'ptak'], ['rabbit', Rabbit, 'królik'],
      ['turtle', Turtle, 'żółw'], ['fish-pet', Fish, 'rybki akwarium'], ['bone', Bone, 'kość pies'], ['clover', Clover, 'koniczyna szczęście'],
    ],
  },
  {
    label: 'Inne',
    icons: [
      ['church', Church, 'kościół'], ['gavel', Gavel, 'sąd prawnik'], ['shield', Shield, 'ochrona ubezpieczenie'], ['shield-check', ShieldCheck, 'ubezpieczenie'],
      ['badge-check', BadgeCheck, 'zweryfikowane'], ['flag', Flag, 'flaga'], ['factory', Factory, 'fabryka'], ['warehouse', Warehouse, 'magazyn'],
      ['hard-hat', HardHat, 'budowa'], ['construction', Construction, 'budowa'], ['cigarette', Cigarette, 'papierosy'], ['circle-help', CircleQuestionMark, 'inne pozostałe'],
    ],
  },
]

export const ICONS: Record<string, LucideIcon> = Object.fromEntries(ICON_GROUPS.flatMap((g) => g.icons.map(([k, I]) => [k, I])))

export const ICON_KEYWORDS: Record<string, string> = Object.fromEntries(
  ICON_GROUPS.flatMap((g) => g.icons.map(([k, , kw]) => [k, `${k.replace(/-/g, ' ')} ${kw} ${g.label}`.toLowerCase()])),
)

export const ICON_NAMES = Object.keys(ICONS)

const EMOJI_PREFIX = 'emoji:'

export function isEmojiIcon(name: string | undefined): name is string {
  return !!name && name.startsWith(EMOJI_PREFIX) && name.length > EMOJI_PREFIX.length
}
export function emojiOf(name: string): string {
  return name.slice(EMOJI_PREFIX.length)
}
/**
 * Zamienia wpisany tekst na ikonę-emoji: bierze pierwszy znak graficzny (z modyfikatorami).
 * Zwraca null, gdy tekst nie zawiera emoji.
 */
export function toEmojiIcon(input: string): string | null {
  const s = input.trim()
  if (!s) return null
  const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? [...new Intl.Segmenter('pl', { granularity: 'grapheme' }).segment(s)][0]?.segment
    : [...s][0]
  if (!seg || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(seg)) return null
  const v = EMOJI_PREFIX + seg
  return v.length <= 40 ? v : null
}

export function getIcon(name: string | undefined): LucideIcon {
  return (name && ICONS[name]) || CircleQuestionMark
}

/** Wyszukiwanie ikon po polskich słowach (bez polskich znaków też działa). */
export function searchIcons(query: string): string[] {
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l')
  const q = norm(query.trim())
  if (!q) return ICON_NAMES
  return ICON_NAMES.filter((k) => norm(ICON_KEYWORDS[k]).includes(q))
}

/**
 * Paleta kolorów kategorii/kont. Pierwsze 8 to zweryfikowana paleta kategoryczna
 * (bezpieczna dla daltonistów przy sąsiadujących parach), dalej odcienie dodatkowe.
 * Dowolny inny kolor można wybrać próbnikiem.
 */
export const COLORS = [
  // zweryfikowana paleta podstawowa
  '#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263',
  // czerwienie i róże
  '#7f1d1d', '#b91c1c', '#dc2626', '#f87171', '#9d174d', '#be185d', '#db2777', '#f472b6',
  // pomarańcze, żółcie i brązy
  '#9a3412', '#ea580c', '#fb923c', '#a16207', '#ca8a04', '#facc15', '#78350f', '#92400e',
  // zielenie
  '#14532d', '#15803d', '#16a34a', '#4ade80', '#3f6212', '#65a30d', '#a3e635', '#0f766e',
  // turkusy i błękity
  '#14b8a6', '#2dd4bf', '#0e7490', '#0891b2', '#22d3ee', '#0369a1', '#0ea5e9', '#38bdf8',
  // niebieskie i fiolety
  '#1e3a8a', '#1d4ed8', '#2563eb', '#4f6bed', '#60a5fa', '#4c1d95', '#6d28d9', '#7c3aed',
  '#9333ea', '#a855f7', '#c084fc', '#86198f', '#c026d3', '#e879f9',
  // szarości
  '#0f172a', '#1e293b', '#334155', '#475569', '#64748b', '#94a3b8', '#57534e', '#a8a29e',
]
