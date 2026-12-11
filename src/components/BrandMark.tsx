import React from 'react';

interface BrandMarkProps {
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ className = 'w-8 h-8' }) => {
  return (
    <img
      src="/assets/aistudio/ArjenPlus_2c0ea34b.jpeg"
      alt="ArJen Plus"
      draggable={false}
      className={`${className} rounded-lg shrink-0 object-cover bg-white border border-slate-200/80 dark:border-white/15 shadow-xs`}
    />
  );
};
