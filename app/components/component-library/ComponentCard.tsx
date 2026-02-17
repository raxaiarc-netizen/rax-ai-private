import React, { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { BookmarkIcon } from '@heroicons/react/24/outline';
import { BookmarkIcon as BookmarkSolidIcon } from '@heroicons/react/24/solid';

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
  thumbnail_url?: string | null;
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

interface ComponentCardProps {
  component: Component;
  onSelect: (component: Component) => void;
  showActions?: boolean;
  onEdit?: (component: Component) => void;
  onDelete?: (component: Component) => void;
  currentUserId?: string | null;
}

const ComponentCardComponent: React.FC<ComponentCardProps> = ({
  component,
  onSelect,
  showActions = false,
  onEdit,
  onDelete,
  currentUserId,
}) => {
  const [isHovered, setIsHovered] = useState(false);
  const [isSaved, setIsSaved] = useState(component.is_saved || false);
  const [isSaving, setIsSaving] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  
  // Thumbnail loading states
  const [thumbnailLoaded, setThumbnailLoaded] = useState(false);
  const [thumbnailError, setThumbnailError] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  // Construct iframe content
  const getIframeContent = () => {
    const html = component.html_code || '';
    const css = component.css_code || '';
    const js = component.js_code || '';

    // Include external CSS links
    const externalCssLinks = (component.external_css_urls || [])
      .map(url => `<link rel="stylesheet" href="${url}" crossorigin="anonymous">`)
      .join('\n          ');
    
    // Include external JS links
    const externalJsLinks = (component.external_js_urls || [])
      .map(url => `<script src="${url}" crossorigin="anonymous"></script>`)
      .join('\n          ');
    
    // Add React CDN if React is used
    const reactCdn = component.uses_react ? `
          <script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
          <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>` : '';
    
    // Add Framer Motion CDN if Framer is used
    const framerCdn = component.uses_framer ? `
          <script src="https://unpkg.com/framer-motion@10/dist/framer-motion.js"></script>` : '';

    // Check if this is a complex website (has frameworks or external resources)
    const isComplexWebsite = component.uses_react || component.uses_framer || 
                             (component.external_css_urls && component.external_css_urls.length > 0) || 
                             (component.external_js_urls && component.external_js_urls.length > 0);
    
    // Calculate dynamic zoom based on component type and size
    const calculateZoom = () => {
      const categoryName = component.category?.name?.toLowerCase() || '';
      const htmlLength = html?.length || 0;
      
      // Small UI elements (buttons, switches, loaders, etc.) - minimal or no zoom
      if (categoryName.includes('button') || 
          categoryName.includes('switch') || 
          categoryName.includes('loader') ||
          categoryName.includes('spinner') ||
          categoryName.includes('icon')) {
        return 1.0; // No zoom - show at full size
      }
      
      // Cards, pricing tables - moderate zoom
      if (categoryName.includes('card') || 
          categoryName.includes('pricing') ||
          categoryName.includes('feature')) {
        return 0.8; // Slight zoom out
      }
      
      // Large sections (Hero, Header, Section, Testimonials) - more zoom
      if (categoryName.includes('hero') || 
          categoryName.includes('header') || 
          categoryName.includes('section') ||
          categoryName.includes('testimonial')) {
        return 0.55; // More zoom for large sections
      }
      
      // Based on HTML size - larger components need more zoom
      if (htmlLength > 2000) {
        return 0.5; // Large component
      } else if (htmlLength > 1000) {
        return 0.65; // Medium-large component
      } else if (htmlLength > 500) {
        return 0.8; // Medium component
      }
      
      // Default for unknown/small components
      return 0.9;
    };
    
    const zoomLevel = calculateZoom();
    
    // For complex websites, use document flow with scrolling
    // For simple components, center them for better preview
    const bodyStyles = isComplexWebsite ? `
            * {
              box-sizing: border-box;
            }
            html {
              margin: 0;
              padding: 0;
              height: 100%;
              width: 100%;
            }
            body {
              margin: 0;
              padding: 0;
              min-height: 100vh;
              width: 100vw;
              display: flex;
              align-items: center;
              justify-content: center;
              background-color: transparent;
              font-family: 'Poppins', system-ui, -apple-system, sans-serif;
              overflow: auto;
            }
            body > * {
              zoom: ${zoomLevel};
              -moz-transform: scale(${zoomLevel});
              -moz-transform-origin: center center;
            }` : `
            * {
              box-sizing: border-box;
            }
            html {
              margin: 0;
              padding: 0;
              height: 100%;
              width: 100%;
            }
            body {
              margin: 0;
              padding: 0;
              min-height: 100vh;
              width: 100vw;
              display: flex;
              align-items: center;
              justify-content: center;
              background-color: transparent;
              font-family: 'Poppins', system-ui, -apple-system, sans-serif;
              overflow: hidden;
            }
            body > * {
              zoom: ${zoomLevel};
              -moz-transform: scale(${zoomLevel});
              -moz-transform-origin: center center;
              flex-shrink: 0;
            }`;

    return `
      <!DOCTYPE html>
      <html${component.uses_html5 ? ' lang="en"' : ''} style="height: 100%;">
        <head>
          ${component.uses_html5 ? '<meta charset="UTF-8">' : ''}
          ${component.uses_html5 ? '<meta name="viewport" content="width=device-width, initial-scale=1.0">' : ''}
          ${externalCssLinks}
          ${component.use_tailwind ? '<script src="https://cdn.tailwindcss.com"></script>' : ''}
          ${reactCdn}
          ${framerCdn}
          ${externalJsLinks}
          <style>
            ${bodyStyles}
            ${!component.is_embedded_css ? css : ''}
          </style>
        </head>
        <body>
          ${html}
          ${js ? `<script>${js}</script>` : ''}
        </body>
      </html>
    `;
  };

  // Intersection Observer for lazy loading
  useEffect(() => {
    if (!cardRef.current) return;
    
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setIsVisible(true);
            observer.disconnect(); // Stop observing once visible
          }
        });
      },
      {
        rootMargin: '100px', // Start loading 100px before component is visible
        threshold: 0.01,
      }
    );

    observer.observe(cardRef.current);
    
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    // Only load iframe content if:
    // 1. No thumbnail exists
    // 2. Component is visible
    // 3. Thumbnail didn't fail to load
    if (iframeRef.current && !component.thumbnail_url && !thumbnailError && isVisible) {
      const iframe = iframeRef.current;
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(getIframeContent());
        doc.close();
      }
    }
  }, [component, isVisible, thumbnailError]);

  const handleVote = async (voteType: 'upvote' | 'downvote', e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await fetch('/api/components/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          component_id: component.id,
          vote_type: voteType,
        }),
      });
      // In a real app, you'd update the UI here
    } catch (error) {
      console.error('Error voting:', error);
    }
  };

  const handleSave = async (e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (!currentUserId) {
      // User not logged in - could show a login prompt
      alert('Please sign in to save components');
      return;
    }

    if (isSaving) return;

    setIsSaving(true);
    const endpoint = isSaved ? '/api/components/unsave' : '/api/components/save';
    
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ componentId: component.id }),
      });

      if (response.ok) {
        setIsSaved(!isSaved);
      } else {
        const data = await response.json();
        console.error('Error saving component:', data.error);
        alert(data.error || 'Failed to save component');
      }
    } catch (error) {
      console.error('Error saving component:', error);
      alert('Failed to save component. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <motion.div
      ref={cardRef}
      className="w-full rounded-xl overflow-hidden border border-black/5 dark:border-white/10 bg-white/20 dark:bg-black/20 group flex flex-col transition-all cursor-pointer hover:border-black/10 dark:hover:border-white/20 hover:-translate-y-1"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.3,
        ease: [0.16, 1, 0.3, 1]
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={() => onSelect(component)}
      style={{ 
        willChange: 'transform',
        transform: 'translateZ(0)'
      }}
    >
      {/* Preview */}
      <div className="relative overflow-hidden cursor-pointer rounded-t-xl w-full bg-neutral-100 dark:bg-neutral-800" style={{ paddingTop: '56.25%' }}>
        {component.thumbnail_url ? (
          // Display thumbnail image if available (with lazy loading and fade-in)
          <img
            src={isVisible ? component.thumbnail_url : undefined}
            alt={`Preview of ${component.name}`}
            className={`absolute inset-0 w-full h-full object-cover transition-all duration-300 ${
              thumbnailLoaded ? 'opacity-100' : 'opacity-0'
            }`}
            onLoad={() => setThumbnailLoaded(true)}
            onError={() => {
              setThumbnailError(true);
              setThumbnailLoaded(true);
            }}
            loading="lazy"
            decoding="async"
          />
        ) : thumbnailError ? (
          // Error state - show icon
          <div className="absolute inset-0 flex items-center justify-center bg-neutral-100 dark:bg-neutral-800">
            <div className="flex flex-col items-center gap-2 text-neutral-400 dark:text-neutral-600">
              <div className="i-ph:image-broken text-4xl" />
              <div className="text-xs">Preview unavailable</div>
            </div>
          </div>
        ) : isVisible ? (
          // Fall back to live iframe preview ONLY if visible and no thumbnail
          <iframe
            ref={iframeRef}
            title={`Preview of ${component.name}`}
            className="absolute inset-0 w-full h-full border-none pointer-events-none transition-transform duration-300"
            sandbox="allow-scripts allow-same-origin"
          />
        ) : (
          // Loading placeholder when not visible yet
          <div className="absolute inset-0 flex items-center justify-center bg-neutral-100 dark:bg-neutral-800">
            <div className="animate-pulse text-neutral-400 dark:text-neutral-600">
              <div className="i-ph:image text-4xl" />
            </div>
          </div>
        )}
        
        {/* Save Button */}
        {currentUserId && (
          <motion.button
            onClick={handleSave}
            disabled={isSaving}
            className={`absolute top-2 right-2 z-10 p-2 rounded-lg transition-all ${
              isSaved 
                ? 'bg-blue-500 text-white shadow-lg' 
                : 'bg-white/90 dark:bg-black/90 text-neutral-700 dark:text-neutral-300 hover:bg-white dark:hover:bg-black'
            } border border-black/5 dark:border-white/10`}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
            title={isSaved ? 'Unsave component' : 'Save component'}
          >
            {isSaved ? (
              <BookmarkSolidIcon className="w-4 h-4" />
            ) : (
              <BookmarkIcon className="w-4 h-4" />
            )}
          </motion.button>
        )}
        
        {isHovered && (
          <motion.div 
            className="absolute inset-0 bg-black/20 dark:bg-white/20 flex items-center justify-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div className="bg-accent-500 text-white px-4 py-2 rounded-lg font-medium text-sm shadow-lg">
              Select Component
            </div>
          </motion.div>
        )}
      </div>

      {/* Content */}
      <div className="p-3 bg-white/50 dark:bg-black/50 backdrop-blur-sm mt-auto">
        <div className="flex items-center justify-between mb-1.5">
          <h3 className="font-medium text-xs text-neutral-900 dark:text-neutral-100 truncate flex-1 mr-2" title={component.name}>
            {component.name}
          </h3>
        </div>

        {/* Category Tag */}
        {component.category && (
          <div className="flex flex-wrap gap-1 mb-2">
            <button className="px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 rounded text-[9px] hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors" title={component.category.name}>
              {component.category.name}
            </button>
            <button className="px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 rounded text-[9px] hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors" title={component.component_code}>
              {component.component_code}
            </button>
          </div>
        )}

        {/* Bottom Stats and Creator */}
        <div className="flex items-center justify-between">
          {/* Creator */}
          {component.creator && (
            <div className="flex items-center gap-1.5">
              <button className="bg-transparent hover:opacity-80 transition-opacity">
                <div className="flex items-center gap-1.5">
                  {component.creator.avatar ? (
                    <img
                      src={component.creator.avatar}
                      alt={component.creator.username}
                      className="w-3 h-3 text-[6px] rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-3 h-3 rounded-full bg-accent-500/20 flex items-center justify-center">
                      <div className="i-ph:user text-[6px] text-accent-500" />
                    </div>
                  )}
                  <span className="text-neutral-700 dark:text-neutral-300 truncate text-[10px]">
                    {component.creator.username}
                  </span>
                </div>
              </button>
            </div>
          )}

          {/* Stats */}
          <div className="flex items-center gap-1 text-[9px] text-neutral-400 dark:text-neutral-600">
            <div className="flex items-center gap-0.5">
              <div className="i-ph:eye h-2.5 w-2.5" />
              <span>{component.usage_count}</span>
            </div>
            <span className="opacity-50">•</span>
            <div className="flex items-center gap-0.5">
              <div className="i-ph:arrow-up-bold h-2.5 w-2.5" />
              <span>{component.upvotes}</span>
            </div>
          </div>
        </div>

        {/* Actions for My Components */}
        {showActions && (
          <div className="flex items-center gap-2 mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-700">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onEdit?.(component);
              }}
              className="flex-1 px-3 py-1.5 text-xs bg-neutral-100 dark:bg-neutral-800 hover:bg-accent-500/10 text-neutral-900 dark:text-neutral-100 rounded transition-colors"
            >
              Edit
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete?.(component);
              }}
              className="flex-1 px-3 py-1.5 text-xs bg-neutral-100 dark:bg-neutral-800 hover:bg-red-500/10 text-red-500 rounded transition-colors"
            >
              Delete
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
};

// Memoize component to prevent unnecessary re-renders
export const ComponentCard = React.memo(ComponentCardComponent, (prevProps, nextProps) => {
  // Only re-render if these specific props change
  return (
    prevProps.component.id === nextProps.component.id &&
    prevProps.component.is_saved === nextProps.component.is_saved &&
    prevProps.component.thumbnail_url === nextProps.component.thumbnail_url &&
    prevProps.currentUserId === nextProps.currentUserId &&
    prevProps.showActions === nextProps.showActions
  );
});

