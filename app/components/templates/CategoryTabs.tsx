import React from 'react';
import type { TemplateCategory } from '~/types/template';

interface CategoryTabsProps {
  categories: TemplateCategory[];
  selectedCategory: string;
  onSelectCategory: (categoryId: string) => void;
}

export const CategoryTabs: React.FC<CategoryTabsProps> = ({
  categories,
  selectedCategory,
  onSelectCategory,
}) => {
  return (
    <div className="categories-container">
      <div className="categories-scroll">
        {categories.map((category) => (
          <button
            key={category.id}
            className={`category-tab ${selectedCategory === category.id ? 'active' : ''}`}
            onClick={() => onSelectCategory(category.id)}
          >
            {category.icon && <div className={category.icon} />}
            {category.name}
          </button>
        ))}
      </div>
    </div>
  );
};
