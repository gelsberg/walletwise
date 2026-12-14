import {
  Bus,
  Circle,
  Clapperboard,
  Ellipsis,
  Gift,
  GraduationCap,
  HeartHandshake,
  HeartPulse,
  Home,
  Landmark,
  type LucideIcon,
  Plane,
  Repeat,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Tag,
  Target,
  TrendingUp,
  Utensils,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const ICONS: Record<string, LucideIcon> = {
  home: Home,
  'shopping-basket': ShoppingBasket,
  bus: Bus,
  zap: Zap,
  smartphone: Smartphone,
  landmark: Landmark,
  'heart-handshake': HeartHandshake,
  'heart-pulse': HeartPulse,
  'graduation-cap': GraduationCap,
  repeat: Repeat,
  utensils: Utensils,
  clapperboard: Clapperboard,
  'shopping-bag': ShoppingBag,
  plane: Plane,
  gift: Gift,
  ellipsis: Ellipsis,
  'shield-check': ShieldCheck,
  target: Target,
  'trending-up': TrendingUp,
  tag: Tag,
};

/** Category identity is carried by the icon + name on one warm coral tile, not by per-category colours. */
export function CategoryIcon({ icon, className, size = 'md' }: { icon?: string; className?: string; size?: 'sm' | 'md' }) {
  const Icon = (icon && ICONS[icon]) || Circle;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-coral-soft text-coral-text',
        size === 'md' ? 'size-9 [&_svg]:size-4' : 'size-7 [&_svg]:size-3.5',
        className,
      )}
      aria-hidden
    >
      <Icon />
    </span>
  );
}
