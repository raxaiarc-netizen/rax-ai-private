import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

interface Category {
  id: string;
  name: string;
  component_count: number;
}

interface CategoryTabsProps {
  selectedCategory: string | null;
  onSelectCategory: (categoryId: string | null) => void;
  currentUserId?: string | null;
  showMyComponents: boolean;
  onToggleMyComponents: (show: boolean) => void;
}

export const CategoryTabs: React.FC<CategoryTabsProps> = ({ 
  selectedCategory, 
  onSelectCategory,
  currentUserId,
  showMyComponents,
  onToggleMyComponents,
}) => {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const response = await fetch('/api/component-categories/list');
        const data = await response.json();

        if (data.categories) {
          setCategories(data.categories);
        }
      } catch (error) {
        console.error('Error fetching categories:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchCategories();
  }, []);

  if (loading) {
    return (
      <div className="px-6 pb-4">
        <div className="flex flex-wrap gap-1.5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-8 w-20 bg-neutral-100 dark:bg-white/5 rounded-xl animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="px-6 pb-4 relative z-10">
      <div className="w-full">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          {/* Category Pills */}
          <div className="flex flex-wrap gap-1 flex-1 min-w-0 items-center">
            {/* All Tab */}
            <button
              onClick={() => onSelectCategory(null)}
              className={`
                relative px-3 py-1.5 rounded-full text-xs font-medium transition-colors capitalize z-10 bg-transparent border border-white/10
                ${selectedCategory === null && !showMyComponents
                  ? 'text-white border-transparent'
                  : 'text-neutral-400 hover:text-white'
                }
              `}
            >
              {selectedCategory === null && !showMyComponents && (
                <motion.div
                  layoutId="activeTab"
                  className="absolute inset-0 bg-white dark:bg-white/10 rounded-full shadow-sm"
                  transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                  style={{ zIndex: -1 }}
                />
              )}
              All
            </button>

            {/* Category Pills */}
            {categories.map((category, index) => (
              <button
                key={category.id}
                onClick={() => {
                  onSelectCategory(category.id);
                  if (showMyComponents) onToggleMyComponents(false);
                }}
                className={`
                  relative px-3 py-1.5 rounded-full text-xs font-medium transition-colors capitalize z-10 bg-transparent border border-white/10
                  ${index >= 8 ? 'hidden sm:inline-flex' : ''}
                  ${selectedCategory === category.id && !showMyComponents
                    ? 'text-white border-transparent'
                    : 'text-neutral-400 hover:text-white'
                  }
                `}
              >
                {selectedCategory === category.id && !showMyComponents && (
                  <motion.div
                    layoutId="activeTab"
                    className="absolute inset-0 bg-white dark:bg-white/10 rounded-full shadow-sm"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                    style={{ zIndex: -1 }}
                  />
                )}
                {category.name}
                {category.component_count > 0 && (
                  <span className={`ml-1 text-[10px] ${selectedCategory === category.id && !showMyComponents ? 'opacity-100' : 'opacity-50'}`}>
                    {category.component_count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Separator */}
          <div className="w-px h-6 bg-black/10 dark:bg-white/10 mx-2 flex-shrink-0 self-center hidden sm:block" />

          {/* Action Buttons */}
          <div className="flex items-center gap-2 flex-shrink-0 relative z-20 pointer-events-auto">
            <button
              onClick={(e) => {
                e.stopPropagation();
                console.log('Mine button clicked!', { showMyComponents, currentUserId });
                onToggleMyComponents(!showMyComponents);
                // Reset category filter when toggling Mine
                if (!showMyComponents) {
                  onSelectCategory(null);
                }
              }}
              className={`
                px-3 py-1.5 rounded-full text-xs transition-all duration-200 cursor-pointer flex items-center gap-1.5 border
                ${showMyComponents
                  ? 'bg-blue-600 text-white font-medium shadow-sm ring-2 ring-blue-600/20 border-transparent'
                  : 'bg-transparent text-neutral-400 hover:text-white border-white/10'
                }
                ${!currentUserId ? 'opacity-50 cursor-not-allowed' : 'hover:scale-105 active:scale-95'}
              `}
              title={currentUserId ? "Show only my components" : "Login to see your components"}
              disabled={!currentUserId}
            >
              <div className={showMyComponents ? "i-ph:user-fill" : "i-ph:user"} />
              <span>Mine</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

