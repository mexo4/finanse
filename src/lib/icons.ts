/** Rejestr ikon kategorii i kont (lucide-react, licencja ISC). */
import {
  Apple, Baby, Banknote, Bed, Beer, Bitcoin, BookOpen, Briefcase, Bus, Car, Cat, ChartCandlestick, ChartLine,
  CircleQuestionMark, Clapperboard, Coffee, Coins, CreditCard, CupSoda, Dog, Droplets, Dumbbell, Flame, Fuel,
  Gamepad2, Gem, Gift, Globe, GraduationCap, Hamburger, Hammer, HandCoins, HandHeart, Headphones, Heart, HeartPulse,
  House, IceCreamCone, Landmark, Laptop, Leaf, Package, PawPrint, Percent, PiggyBank, Pill, Pizza, Plane, Plug,
  Popcorn, Receipt, Repeat, Salad, Sandwich, Scissors, Shirt, ShoppingBag, ShoppingBasket, Smartphone, Sofa,
  Sparkles, Star, Stethoscope, Tag, Ticket, TrainFront, TreePalm, TrendingUp, Tv, Umbrella, Utensils, Wallet, Wifi,
  Wine, Wrench, Zap,
  type LucideIcon,
} from 'lucide-react'

export const ICONS: Record<string, LucideIcon> = {
  wallet: Wallet, banknote: Banknote, landmark: Landmark, 'piggy-bank': PiggyBank, 'credit-card': CreditCard,
  'chart-line': ChartLine, 'chart-candlestick': ChartCandlestick, coins: Coins, 'hand-coins': HandCoins,
  bitcoin: Bitcoin, gem: Gem, briefcase: Briefcase, percent: Percent, 'trending-up': TrendingUp,
  basket: ShoppingBasket, utensils: Utensils, coffee: Coffee, hamburger: Hamburger, pizza: Pizza,
  sandwich: Sandwich, salad: Salad, apple: Apple, 'cup-soda': CupSoda, 'ice-cream': IceCreamCone, beer: Beer, wine: Wine,
  bus: Bus, train: TrainFront, car: Car, fuel: Fuel, plane: Plane,
  'shopping-bag': ShoppingBag, shirt: Shirt, package: Package, tag: Tag, gift: Gift,
  ticket: Ticket, gamepad: Gamepad2, clapperboard: Clapperboard, popcorn: Popcorn, tv: Tv, headphones: Headphones,
  'book-open': BookOpen, 'graduation-cap': GraduationCap, laptop: Laptop, smartphone: Smartphone, wifi: Wifi,
  'heart-pulse': HeartPulse, pill: Pill, stethoscope: Stethoscope, dumbbell: Dumbbell, sparkles: Sparkles, scissors: Scissors,
  house: House, sofa: Sofa, bed: Bed, zap: Zap, droplets: Droplets, flame: Flame, plug: Plug,
  hammer: Hammer, wrench: Wrench, receipt: Receipt, repeat: Repeat,
  'tree-palm': TreePalm, umbrella: Umbrella, globe: Globe, leaf: Leaf,
  'hand-heart': HandHeart, heart: Heart, star: Star, baby: Baby, 'paw-print': PawPrint, dog: Dog, cat: Cat,
  'circle-help': CircleQuestionMark,
}

export const ICON_NAMES = Object.keys(ICONS)

export function getIcon(name: string | undefined): LucideIcon {
  return (name && ICONS[name]) || CircleQuestionMark
}

/**
 * Paleta kolorów kategorii/kont. Pierwsze 8 to zweryfikowana paleta kategoryczna
 * (bezpieczna dla daltonistów przy sąsiadujących parach), dalej odcienie dodatkowe.
 */
export const COLORS = [
  '#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263',
  '#4f6bed', '#14b8a6', '#a16207', '#be185d', '#64748b', '#0e7490', '#7c3aed', '#65a30d',
]
