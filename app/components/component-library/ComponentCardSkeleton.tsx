import React from 'react';
import { motion } from 'framer-motion';

/**
 * ComponentCardSkeleton - Beautiful, polished skeleton placeholder
 * Matches the exact dimensions and style of the real ComponentCard
 */
export const ComponentCardSkeleton: React.FC = () => {
  return (
    <motion.div
      className="w-full rounded-xl overflow-hidden border border-black/5 dark:border-white/10 bg-white/20 dark:bg-black/20 flex flex-col h-full"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
    >
      {/* Thumbnail Area - 16:9 Aspect Ratio */}
      <div className="relative w-full" style={{ paddingTop: '56.25%' }}>
        <div className="absolute inset-0 bg-neutral-100/80 dark:bg-white/5">
          {/* Subtle Shimmer Overlay for Thumbnail */}
          <div className="absolute inset-0 skeleton-shimmer opacity-50"></div>
          
          {/* Abstract Icon Placeholder (Optional, keeps it minimal) */}
          <div className="absolute inset-0 flex items-center justify-center opacity-10">
            <div className="w-12 h-12 rounded-full bg-neutral-400 dark:bg-neutral-500" />
          </div>

          {/* Fake Save Button */}
          <div className="absolute top-2 right-2 w-8 h-8 rounded-lg bg-white/40 dark:bg-white/10 backdrop-blur-md"></div>
        </div>
      </div>

      {/* Content Area */}
      <div className="p-3 flex flex-col gap-3 bg-white/50 dark:bg-black/50 backdrop-blur-sm flex-1">
        {/* Title Line */}
        <div className="flex items-center justify-between">
          <div className="h-3.5 w-2/3 bg-neutral-200 dark:bg-white/10 rounded-full overflow-hidden relative">
            <div className="absolute inset-0 skeleton-shimmer"></div>
          </div>
        </div>

        {/* Tags Row */}
        <div className="flex gap-1.5">
          <div className="h-4 w-12 bg-neutral-200/80 dark:bg-white/5 rounded-md overflow-hidden relative">
             <div className="absolute inset-0 skeleton-shimmer"></div>
          </div>
          <div className="h-4 w-16 bg-neutral-200/80 dark:bg-white/5 rounded-md overflow-hidden relative">
             <div className="absolute inset-0 skeleton-shimmer"></div>
          </div>
        </div>

        {/* Footer: Creator & Stats */}
        <div className="mt-auto flex items-center justify-between pt-1">
          {/* Creator Info */}
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded-full bg-neutral-200 dark:bg-white/10 overflow-hidden relative">
               <div className="absolute inset-0 skeleton-shimmer"></div>
            </div>
            <div className="h-2.5 w-20 bg-neutral-200 dark:bg-white/10 rounded-full overflow-hidden relative">
               <div className="absolute inset-0 skeleton-shimmer"></div>
            </div>
          </div>

          {/* Stats */}
          <div className="flex gap-2">
            <div className="h-2.5 w-8 bg-neutral-200/50 dark:bg-white/5 rounded-full"></div>
            <div className="h-2.5 w-8 bg-neutral-200/50 dark:bg-white/5 rounded-full"></div>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

/**
 * ComponentGridSkeleton - Shows multiple skeleton cards in a grid
 */
export const ComponentGridSkeleton: React.FC<{ count?: number }> = ({ count = 12 }) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: count }).map((_, index) => (
        <motion.div
          key={`skeleton-${index}`}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ 
            duration: 0.4, 
            delay: index * 0.05, 
            ease: [0.21, 0.47, 0.32, 0.98] 
          }}
        >
          <ComponentCardSkeleton />
        </motion.div>
      ))}
    </div>
  );
};
