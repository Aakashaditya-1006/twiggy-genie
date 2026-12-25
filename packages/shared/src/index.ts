export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
export const DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export const VEG_TYPES = ['veg', 'egg', 'nonveg'] as const;
export type Diet = typeof DIETS[number];
export type VegType = typeof VEG_TYPES[number];
export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';
