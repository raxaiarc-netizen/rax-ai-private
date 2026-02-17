import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, type Variants } from 'framer-motion';
import { useDebounce } from 'use-debounce';
import { ComponentCard } from './ComponentCard';
import { ComponentCardSkeleton, ComponentGridSkeleton } from './ComponentCardSkeleton';
import { ComponentUploadModal } from './ComponentUploadModal';
import { CategoryTabs } from './CategoryTabs';
import { cubicEasingFn } from '~/utils/easings';

interface Component {
  id: string;
  component_code: string;
  name: string;
  description: string;
  html_code: string;
  css_code: string;
  js_code?: string;
  is_embedded_css: boolean;
  use_tailwind?: boolean;
  uses_html5?: boolean;
  external_css_urls?: string[];
  external_js_urls?: string[];
  uses_react?: boolean;
  uses_framer?: boolean;
  usage_count: number;
  upvotes: number;
  downvotes: number;
  is_saved?: boolean;
  creator?: {
    id: string;
    username: string;
    avatar: string | null;
  };
  category?: {
    id: string;
    name: string;
  } | null;
}

interface ComponentLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectComponent: (component: Component) => void;
  currentUserId?: string | null;
}

const transition = {
  duration: 0.15,
  ease: cubicEasingFn,
};

const backdropVariants = {
  closed: {
    opacity: 0,
    transition,
  },
  open: {
    opacity: 1,
    transition,
  },
} satisfies Variants;

const modalVariants = {
  closed: {
    scale: 0.96,
    opacity: 0,
    transition,
  },
  open: {
    scale: 1,
    opacity: 1,
    transition,
  },
} satisfies Variants;

export const ComponentLibraryModal: React.FC<ComponentLibraryModalProps> = ({
  isOpen,
  onClose,
  onSelectComponent,
  currentUserId,
}) => {
  const [components, setComponents] = useState<Component[]>([]);
  const [loading, setLoading] = useState(true); // Start with loading true to show skeleton immediately
  const [loadingMore, setLoadingMore] = useState(false); // For infinite scroll
  const [hasMore, setHasMore] = useState(true); // Whether more components exist
  const [page, setPage] = useState(0); // Current page for pagination
  const [search, setSearch] = useState('');
  const [debouncedSearch] = useDebounce(search, 300);
  const [sortBy, setSortBy] = useState<'popular' | 'recent' | 'top_rated'>('popular');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedComponent, setSelectedComponent] = useState<Component | null>(null);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [showMyComponents, setShowMyComponents] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const COMPONENTS_PER_PAGE = 15; // Load 15 at a time

  const fetchComponents = useCallback(async (pageNum: number = 0, append: boolean = false) => {
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    const startTime = Date.now();
    
    try {
      const params = new URLSearchParams();
      if (debouncedSearch) params.append('search', debouncedSearch);
      if (sortBy) params.append('sort_by', sortBy);
      if (selectedCategory) params.append('category_id', selectedCategory);
      if (showMyComponents && currentUserId) params.append('creator_id', currentUserId);
      params.append('limit', COMPONENTS_PER_PAGE.toString());
      params.append('offset', (pageNum * COMPONENTS_PER_PAGE).toString());

      console.log('Fetching components with params:', params.toString());
      console.log('Page:', pageNum, 'Append:', append);

      const response = await fetch(`/api/components/list?${params.toString()}`, {
        credentials: 'include',
      });
      const data = await response.json();

      console.log('API response:', data);
      console.log('Components count:', data.components?.length);

      if (data.components) {
        if (append) {
          // Append to existing components
          setComponents(prev => [...prev, ...data.components]);
        } else {
          // Replace components (for new search/filter)
          setComponents(data.components);
        }
        
        // Check if there are more components to load
        setHasMore(data.components.length === COMPONENTS_PER_PAGE);
        setPage(pageNum);
      } else {
        if (!append) {
          setComponents([]);
        }
        setHasMore(false);
      }
      
      // Ensure skeleton shows for at least 150ms for smooth UX (reduced from 400ms)
      const elapsed = Date.now() - startTime;
      const minDisplayTime = 150;
      if (elapsed < minDisplayTime) {
        await new Promise(resolve => setTimeout(resolve, minDisplayTime - elapsed));
      }
    } catch (error) {
      console.error('Error fetching components:', error);
      if (!append) {
        setComponents([]);
      }
      setHasMore(false);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [debouncedSearch, sortBy, selectedCategory, showMyComponents, currentUserId, COMPONENTS_PER_PAGE]);

  useEffect(() => {
    if (isOpen) {
      setLoading(true); // Show skeleton immediately when opening
      setPage(0);
      setHasMore(true);
      fetchComponents(0, false);
    } else {
      // Reset state when modal is closed
      setSelectedComponent(null);
      setIsViewModalOpen(false);
      setSearch('');
      setSelectedCategory(null);
      setShowMyComponents(false);
      setComponents([]);
      setLoading(true); // Reset to loading state for next open
      setPage(0);
      setHasMore(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]); // Only trigger on isOpen change

  // Reset and reload when filters change
  useEffect(() => {
    if (isOpen) {
      setPage(0);
      setHasMore(true);
      fetchComponents(0, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, sortBy, selectedCategory, showMyComponents]); // Removed fetchComponents from deps

  // Reset selectedComponent when category changes
  useEffect(() => {
    setSelectedComponent(null);
    setIsViewModalOpen(false);
  }, [selectedCategory]);

  // Infinite scroll handler with throttling
  useEffect(() => {
    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer || !isOpen) return;

    let isThrottled = false;
    const handleScroll = () => {
      // Throttle scroll events to every 200ms
      if (isThrottled) return;
      isThrottled = true;
      
      setTimeout(() => {
        isThrottled = false;
      }, 200);

      const { scrollTop, scrollHeight, clientHeight } = scrollContainer;
      
      // Load more when user is 200px from bottom
      const threshold = 200;
      if (scrollHeight - scrollTop - clientHeight < threshold && !loading && !loadingMore && hasMore) {
        console.log('Loading more components...');
        fetchComponents(page + 1, true);
      }
    };

    scrollContainer.addEventListener('scroll', handleScroll, { passive: true });
    return () => scrollContainer.removeEventListener('scroll', handleScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, loading, loadingMore, hasMore, page]); // Removed fetchComponents from deps

  const handleClose = useCallback(() => {
    // Reset all states before closing
    setSelectedComponent(null);
    setIsViewModalOpen(false);
    onClose();
  }, [onClose]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    },
    [handleClose],
  );

  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, handleKeyDown]);

  const handleComponentSelect = (component: Component) => {
    setSelectedComponent(component);
    setIsViewModalOpen(true);
  };

  const handleViewModalClose = () => {
    setIsViewModalOpen(false);
    setSelectedComponent(null);
  };

  const handleConfirmSelection = (component: Component) => {
    onSelectComponent(component);
    setIsViewModalOpen(false);
    setSelectedComponent(null);
    handleClose();
  };

  // Check if we're in the browser
  if (typeof document === 'undefined') {
    return null;
  }

  return (
    <>
      {/* Only render portal when modal should be visible or animating */}
      {isOpen && createPortal(
        <AnimatePresence onExitComplete={() => {
          // Ensure cleanup after animation completes
          setSelectedComponent(null);
          setIsViewModalOpen(false);
        }}>
          <motion.div
            className="dark fixed inset-0 flex items-center justify-center p-8 pointer-events-auto"
            style={{ zIndex: 999999 }}
            initial="closed"
            animate="open"
            exit="closed"
          >
            {/* Backdrop */}
            <motion.div
              className="absolute inset-0 bg-black/65"
              onClick={handleClose}
              variants={backdropVariants}
            />

            {/* Modal */}
            <motion.div
              className="relative w-full h-full rounded-2xl shadow-2xl overflow-hidden flex flex-col border"
              style={{ backgroundColor: '#171717', borderColor: 'rgba(255, 255, 255, 0.13)' }}
              variants={modalVariants}
            >
              {/* Header */}
              <div className="px-6 pt-5 pb-4">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xl font-bold text-rax-elements-textPrimary">Component Library</h2>
                  <button
                    onClick={handleClose}
                    className="p-1.5 rounded-lg transition-colors text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                    aria-label="Close"
                  >
                    <div className="i-ph:x text-lg" />
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3 p-2 bg-neutral-50/80 dark:bg-[#1A1A1A]/80 rounded-2xl border border-black/5 dark:border-white/5 shadow-sm">
                  {/* Search Bar */}
                  <div className="relative flex-grow w-full sm:w-auto">
                    <div className="i-ph:magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Search components..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 bg-white dark:bg-white/5 border border-black/5 dark:border-white/5 rounded-xl text-sm text-black dark:text-white placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/10 transition-all shadow-sm"
                      autoFocus
                    />
                  </div>

                  <div className="flex items-center gap-3 w-full sm:w-auto">
                    {/* Create Button */}
                    <button
                      onClick={() => setIsUploadModalOpen(true)}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-all shadow-sm hover:shadow hover:-translate-y-0.5 border border-transparent bg-black dark:bg-white text-white dark:text-black hover:opacity-90"
                    >
                      <div className="i-ph:plus-bold h-3.5 w-3.5" />
                      <span>Create</span>
                    </button>

                    <div className="w-px h-6 bg-black/5 dark:bg-white/10 hidden sm:block" />
                    
                    {/* Sort Toggles */}
                    <div className="flex bg-neutral-200/50 dark:bg-white/5 p-1 rounded-xl gap-1 w-full sm:w-auto">
                      {[
                        { id: 'popular', icon: 'i-ph:fire', label: 'Popular' },
                        { id: 'top_rated', icon: 'i-ph:star', label: 'Top Rated' },
                        { id: 'recent', icon: 'i-ph:clock', label: 'Recent' }
                      ].map((sort) => (
                        <button
                          key={sort.id}
                          onClick={() => setSortBy(sort.id as any)}
                          className={`
                            flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex-1 sm:flex-initial justify-center
                            ${sortBy === sort.id
                              ? 'bg-white dark:bg-white/10 text-black dark:text-white shadow-sm ring-1 ring-black/5 dark:ring-white/5'
                              : 'text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white bg-transparent'
                            }
                          `}
                        >
                          <div className={`${sort.icon} ${sortBy === sort.id ? 'text-orange-500 dark:text-orange-400' : ''} h-3.5 w-3.5 transition-colors`} />
                          <span>{sort.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Categories */}
              <CategoryTabs
                selectedCategory={selectedCategory}
                onSelectCategory={setSelectedCategory}
                currentUserId={currentUserId}
                showMyComponents={showMyComponents}
                onToggleMyComponents={setShowMyComponents}
              />

              {/* Components Grid */}
              <div 
                ref={scrollContainerRef}
                className="flex-1 overflow-y-auto px-6 pt-2 pb-6" 
                style={{ 
                  willChange: 'scroll-position',
                  transform: 'translateZ(0)',
                  WebkitOverflowScrolling: 'touch'
                } as React.CSSProperties}
              >
                {loading ? (
                  // Show beautiful skeleton grid while loading from database
                  <ComponentGridSkeleton count={6} />
                ) : components.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-64 text-rax-elements-textSecondary">
                    <div className="i-ph:package text-6xl mb-4 opacity-50" />
                    <p className="text-lg">No components found</p>
                    <p className="text-sm mt-2">Try adjusting your search or filters</p>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {components.map((component) => (
                        <ComponentCard
                          key={component.id}
                          component={component}
                          onSelect={handleComponentSelect}
                          currentUserId={currentUserId}
                        />
                      ))}
                    </div>
                    
                    {/* Loading more indicator */}
                    {loadingMore && (
                      <div className="flex justify-center items-center py-8">
                        <div className="flex items-center gap-2 text-sm text-neutral-400">
                          <div className="i-svg-spinners:90-ring-with-bg animate-spin text-lg" />
                          <span>Loading more components...</span>
                        </div>
                      </div>
                    )}
                    
                    {/* End of results message */}
                    {!hasMore && components.length > 0 && (
                      <div className="flex justify-center items-center py-8">
                        <p className="text-sm text-neutral-500">
                          That's all! No more components to load.
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        </AnimatePresence>,
        document.body
      )}
      {/* View Component Modal (Read-only or Editable based on ownership) */}
      <ComponentUploadModal
        isOpen={isViewModalOpen}
        onClose={handleViewModalClose}
        editComponent={selectedComponent}
        viewMode={true}
        currentUserId={currentUserId || undefined}
        onSelectComponent={(component) => {
          onSelectComponent(component);
          setIsViewModalOpen(false);
          handleClose(); // Close the library modal too
        }}
        onSuccess={() => {
          setIsViewModalOpen(false);
          fetchComponents(); // Refresh if user edited their own component
        }}
      />
      {/* Create New Component Modal */}
      <ComponentUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        onSuccess={() => {
          setIsUploadModalOpen(false);
          fetchComponents(); // Refresh the component list after successful upload
        }}
      />
    </>
  );
};

