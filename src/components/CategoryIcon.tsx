import React from 'react';
import {
  Car,
  Film,
  HeartPulse,
  Home,
  Plane,
  Receipt,
  Repeat,
  ShoppingBag,
  ShoppingBasket,
  Utensils,
} from 'lucide-react';
import { CATEGORY_COLORS, type SpendCategory } from '../lib/categories';

interface CategoryIconProps {
  category: SpendCategory;
  size?: number;
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({ category, size = 16 }) => {
  const color = CATEGORY_COLORS[category] || '#64748B';

  const renderIcon = () => {
    switch (category) {
      case 'Food & Dining':
        return <Utensils size={size} style={{ color }} aria-hidden="true" />;
      case 'Groceries':
        return <ShoppingBasket size={size} style={{ color }} aria-hidden="true" />;
      case 'Transport':
        return <Car size={size} style={{ color }} aria-hidden="true" />;
      case 'Housing & Utilities':
        return <Home size={size} style={{ color }} aria-hidden="true" />;
      case 'Shopping':
        return <ShoppingBag size={size} style={{ color }} aria-hidden="true" />;
      case 'Entertainment':
        return <Film size={size} style={{ color }} aria-hidden="true" />;
      case 'Health & Wellness':
        return <HeartPulse size={size} style={{ color }} aria-hidden="true" />;
      case 'Travel':
        return <Plane size={size} style={{ color }} aria-hidden="true" />;
      case 'Subscriptions':
        return <Repeat size={size} style={{ color }} aria-hidden="true" />;
      default:
        return <Receipt size={size} style={{ color }} aria-hidden="true" />;
    }
  };

  return (
    <span
      className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-slate-200/80"
      style={{ backgroundColor: `${color}12` }}
    >
      {renderIcon()}
    </span>
  );
};
