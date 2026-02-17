/**
 * Paginated Components List for Profile Pages
 * Loads more components as user scrolls or clicks "Load More"
 */
'use client';

import { useState } from 'react';
import { ComponentCard } from '~/components/component-library/ComponentCard';
import { ComponentCardSkeleton } from '~/components/component-library/ComponentCardSkeleton';
import { ComponentUploadModal } from '~/components/component-library/ComponentUploadModal';
import { toast } from 'react-toastify';
import { motion, AnimatePresence } from 'framer-motion';

interface Component {
  id: string;
  component_code: string;
  name: string;
  description: string | null;
  html_code: string;
  css_code: string | null;
  js_code?: string;
  is_embedded_css: boolean;
  upvotes: number;
  downvotes: number;
  created_at: string;
  usage_count: number;
  category_id: string | null;
  category?: {
    id: string;
    name: string;
  } | null;
  creator?: {
    id: string;
    username: string;
    avatar: string | null;
  };
}

interface PaginatedComponentsProps {
  username: string;
  initialComponents: any[];
  profileId: string;
  currentUserId: string | null;
  totalCount: number;
}

export function PaginatedComponents({
  username,
  initialComponents,
  profileId,
  currentUserId,
  totalCount,
}: PaginatedComponentsProps) {
  const [components, setComponents] = useState<Component[]>(initialComponents);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(initialComponents.length < totalCount);
  const [selectedComponent, setSelectedComponent] = useState<Component | null>(null);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);

  const loadMore = async () => {
    if (loading || !hasMore) return;

    setLoading(true);
    try {
      const response = await fetch(
        `/api/profile/${username}/components?page=${page + 1}&limit=20`
      );
      
      if (!response.ok) {
        throw new Error('Failed to load components');
      }

      const data = await response.json();
      
      setComponents(prev => [...prev, ...data.components]);
      setPage(prev => prev + 1);
      setHasMore(data.pagination.hasMore);
    } catch (error) {
      console.error('Error loading more components:', error);
      toast.error('Failed to load more components');
    } finally {
      setLoading(false);
    }
  };

  const handleComponentSelect = (component: any) => {
    // Ensure creator info is present
    const componentWithCreator = {
      ...component,
      creator: component.creator || {
        id: profileId,
        username: username,
        avatar: null,
      }
    };
    setSelectedComponent(componentWithCreator);
    setIsPreviewModalOpen(true);
  };

  // Calculate progress percentage
  const progress = Math.min((components.length / totalCount) * 100, 100);

  return (
    <div className="space-y-8">
      {/* Components Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        <AnimatePresence mode="popLayout">
          {components.map((component, index) => (
            <motion.div
              key={component.id}
              layout
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.3, delay: (index % 20) * 0.05 }} // Stagger effect for new items
            >
              <ComponentCard
                component={{
                  ...component,
                  creator: {
                    id: profileId,
                    username: username,
                    avatar: null,
                  }
                }}
                onSelect={handleComponentSelect}
                currentUserId={currentUserId}
              />
            </motion.div>
          ))}
          
          {/* Show skeleton cards while loading more */}
          {loading && hasMore && (
            <>
              {Array.from({ length: 8 }).map((_, index) => (
                <motion.div
                  key={`skeleton-${index}`}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: index * 0.05 }}
                >
                  <ComponentCardSkeleton />
                </motion.div>
              ))}
            </>
          )}
        </AnimatePresence>
      </div>

      {/* Load More Section */}
      {hasMore && (
        <div className="flex flex-col items-center justify-center pt-8 space-y-4">
          
          {/* Progress Indicator */}
          <div className="flex flex-col items-center space-y-2 w-full max-w-xs">
            <div className="flex justify-between w-full text-xs font-medium text-gray-500 uppercase tracking-wider">
              <span>Showing {components.length}</span>
              <span>Total {totalCount}</span>
            </div>
            <div className="w-full h-1 bg-gray-800 rounded-full overflow-hidden">
              <motion.div 
                className="h-full bg-white/50 rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${progress}%` }}
                transition={{ duration: 0.5, ease: "easeOut" }}
              />
            </div>
          </div>

          {/* Minimal Button */}
          <motion.button
            onClick={loadMore}
            disabled={loading}
            whileHover={{ scale: 1.02, backgroundColor: "rgba(255, 255, 255, 0.1)" }}
            whileTap={{ scale: 0.98 }}
            className={`
              group relative px-8 py-3 rounded-full 
              bg-white/5 hover:bg-white/10 
              border border-white/10 hover:border-white/20
              text-sm font-medium text-white 
              transition-all duration-300 backdrop-blur-sm
              disabled:opacity-50 disabled:cursor-not-allowed
              flex items-center gap-3 overflow-hidden
            `}
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Loading contents...</span>
              </>
            ) : (
              <>
                <span>Load more components</span>
                <svg 
                  className="w-4 h-4 text-gray-400 group-hover:text-white transition-colors transform group-hover:translate-y-0.5 duration-300" 
                  fill="none" 
                  stroke="currentColor" 
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </>
            )}
          </motion.button>
        </div>
      )}

      {/* No More Message */}
      {!hasMore && components.length > 0 && (
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex flex-col items-center justify-center py-12 space-y-2 text-center"
        >
          <div className="w-12 h-1 bg-gray-800 rounded-full mb-4" />
          <p className="text-sm font-medium text-gray-400">All components loaded</p>
          <p className="text-xs text-gray-600">Showing {components.length} of {totalCount}</p>
        </motion.div>
      )}

      {/* Empty State */}
      {components.length === 0 && (
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="text-center py-20 px-4"
        >
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-white/5 border border-white/10 mb-6 backdrop-blur-sm">
            <svg
              className="w-10 h-10 text-gray-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
              />
            </svg>
          </div>
          <h3 className="text-xl font-semibold text-white mb-2 tracking-tight">No components yet</h3>
          <p className="text-gray-400 max-w-sm mx-auto">This user hasn't created any components yet. Check back later for updates.</p>
        </motion.div>
      )}

      {/* Component Preview Modal */}
      <ComponentUploadModal
        isOpen={isPreviewModalOpen}
        onClose={() => setIsPreviewModalOpen(false)}
        editComponent={selectedComponent}
        viewMode={true}
        currentUserId={currentUserId}
      />
    </div>
  );
}
