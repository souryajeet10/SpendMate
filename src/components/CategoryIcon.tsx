import React from 'react';
import {
  ArrowDownLeft,
  Briefcase,
  Car,
  Film,
  HeartPulse,
  Home,
  Landmark,
  Plane,
  Receipt,
  Repeat,
  RotateCcw,
  ShoppingBag,
  ShoppingBasket,
  TrendingUp,
  Utensils,
} from 'lucide-react';
import { CATEGORY_COLORS, type SpendCategory } from '../lib/categories';

interface CategoryIconProps {
  category: SpendCategory;
  size?: number;
  variant?: 'circle' | 'square';
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({
  category,
  size = 18,
  variant = 'circle',
}) => {
  const color = CATEGORY_COLORS[category] || '#F97316';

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
      case 'Salary & Wages':
        return <Landmark size={size} style={{ color }} aria-hidden="true" />;
      case 'Freelance & Business':
        return <Briefcase size={size} style={{ color }} aria-hidden="true" />;
      case 'Investments & Interest':
        return <TrendingUp size={size} style={{ color }} aria-hidden="true" />;
      case 'Cashback & Refunds':
        return <RotateCcw size={size} style={{ color }} aria-hidden="true" />;
      case 'Gifts & Transfers':
        return <ArrowDownLeft size={size} style={{ color }} aria-hidden="true" />;
      default:
        return <Receipt size={size} style={{ color }} aria-hidden="true" />;
    }
  };

  return (
    <span
      className={`w-10 h-10 flex items-center justify-center shrink-0 ${
        variant === 'circle' ? 'rounded-full' : 'rounded-xl'
      }`}
      style={{ backgroundColor: `${color}18` }}
    >
      {renderIcon()}
    </span>
  );
};
