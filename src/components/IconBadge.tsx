import React from 'react';
import {
  ArrowRightLeft,
  Banknote,
  BookOpen,
  Briefcase,
  Car,
  Coffee,
  Coins,
  CreditCard,
  Dumbbell,
  Film,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  Percent,
  PiggyBank,
  Plane,
  Repeat,
  Send,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Tag,
  Target,
  TrendingUp,
  Utensils,
  Wallet,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export const ICON_MAP: Record<string, LucideIcon> = {
  'shopping-cart': ShoppingCart,
  home: Home,
  car: Car,
  'heart-pulse': HeartPulse,
  smartphone: Smartphone,
  coffee: Coffee,
  'shopping-bag': ShoppingBag,
  film: Film,
  plane: Plane,
  'book-open': BookOpen,
  'trending-up': TrendingUp,
  briefcase: Briefcase,
  laptop: Laptop,
  percent: Percent,
  send: Send,
  tag: Tag,
  wallet: Wallet,
  'credit-card': CreditCard,
  banknote: Banknote,
  landmark: Landmark,
  shield: Shield,
  'piggy-bank': PiggyBank,
  target: Target,
  gift: Gift,
  zap: Zap,
  utensils: Utensils,
  repeat: Repeat,
  coins: Coins,
  'graduation-cap': GraduationCap,
  dumbbell: Dumbbell,
  wrench: Wrench,
  transfer: ArrowRightLeft,
};

export const CATEGORY_ICON_KEYS = [
  'shopping-cart',
  'home',
  'car',
  'heart-pulse',
  'smartphone',
  'coffee',
  'utensils',
  'shopping-bag',
  'film',
  'plane',
  'book-open',
  'graduation-cap',
  'trending-up',
  'briefcase',
  'laptop',
  'percent',
  'send',
  'gift',
  'dumbbell',
  'zap',
  'wrench',
  'coins',
  'tag',
];

export const ACCOUNT_ICON_KEYS = [
  'landmark',
  'credit-card',
  'banknote',
  'wallet',
  'piggy-bank',
  'shield',
  'trending-up',
  'coins',
];

export const GOAL_ICON_KEYS = [
  'target',
  'shield',
  'plane',
  'laptop',
  'car',
  'home',
  'graduation-cap',
  'gift',
  'piggy-bank',
  'landmark',
];

interface IconBadgeProps {
  name?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const IconBadge: React.FC<IconBadgeProps> = ({ name, className = 'w-4 h-4', style }) => {
  const Icon = (name && ICON_MAP[name]) || Tag;
  return <Icon className={className} style={style} />;
};
