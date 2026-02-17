import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';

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

interface ComponentDetailDialogProps {
  isOpen: boolean;
  onClose: () => void;
  component: Component | null;
  onSelect: (component: Component) => void;
}

type DeviceSize = 'mobile' | 'tablet' | 'desktop';

export const ComponentDetailDialog: React.FC<ComponentDetailDialogProps> = ({
  isOpen,
  onClose,
  component,
  onSelect,
}) => {
  const [activeTab, setActiveTab] = useState<'html' | 'css' | 'js'>('html');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [isDarkTheme, setIsDarkTheme] = useState(false);
  const [deviceSize, setDeviceSize] = useState<DeviceSize>('desktop');
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [copied, setCopied] = useState<'html' | 'css' | 'js' | null>(null);

  useEffect(() => {
    if (!component) return;

    // Reset view settings when component changes
    setDeviceSize('desktop');
    setBgColor('#ffffff');
    setIsDarkTheme(false);
    setActiveTab('html');

    if (iframeRef.current) {
      const iframe = iframeRef.current;
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(getIframeContent());
        doc.close();
      }
    }
  }, [component]);

  useEffect(() => {
    if (!component) return;

    if (iframeRef.current) {
      const iframe = iframeRef.current;
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(getIframeContent());
        doc.close();
      }
    }
  }, [bgColor, isDarkTheme, deviceSize]);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    
    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
      document.body.style.overflow = 'hidden';
    }
    
    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  if (!component) return null;

  const getIframeContent = () => {
    const html = component.html_code;
    const css = component.css_code || '';
    const js = component.js_code || '';
    const bgColorStyle = isDarkTheme ? '#000000' : bgColor;
    const textColor = isDarkTheme ? '#ffffff' : '#000000';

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
      const htmlLength = html.length;
      
      // Small UI elements (buttons, switches, loaders, etc.) - minimal or no zoom
      if (categoryName.includes('button') || 
          categoryName.includes('switch') || 
          categoryName.includes('loader') ||
          categoryName.includes('spinner') ||
          categoryName.includes('icon')) {
        return 1.0;
      }
      
      // Cards, pricing tables - moderate zoom
      if (categoryName.includes('card') || 
          categoryName.includes('pricing') ||
          categoryName.includes('feature')) {
        return 0.85;
      }
      
      // Large sections (Hero, Header, Section, Testimonials) - more zoom
      if (categoryName.includes('hero') || 
          categoryName.includes('header') || 
          categoryName.includes('section') ||
          categoryName.includes('testimonial')) {
        return 0.65;
      }
      
      // Based on HTML size
      if (htmlLength > 2000) {
        return 0.6;
      } else if (htmlLength > 1000) {
        return 0.7;
      } else if (htmlLength > 500) {
        return 0.8;
      }
      
      return 0.9;
    };
    
    const zoomLevel = calculateZoom();
    
    // For complex websites, use document flow with scrolling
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
              background-color: ${bgColorStyle};
              color: ${textColor};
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
              background-color: ${bgColorStyle};
              color: ${textColor};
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

  const copyCode = (type: 'html' | 'css' | 'js') => {
    let code = '';
    if (type === 'html') code = component.html_code;
    else if (type === 'css') code = component.css_code || '';
    else if (type === 'js') code = component.js_code || '';
    
    navigator.clipboard.writeText(code);
    setCopied(type);
    setTimeout(() => setCopied(null), 2000);
  };

  const handleSelect = () => {
    onSelect(component);
  };

  const getDeviceDimensions = () => {
    switch (deviceSize) {
      case 'mobile':
        return { width: '375px', height: '667px' };
      case 'tablet':
        return { width: '768px', height: '1024px' };
      case 'desktop':
      default:
        return { width: '100%', height: '100%' };
    }
  };

  const dimensions = getDeviceDimensions();

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 flex items-center justify-center p-4 sm:p-6"
          style={{ zIndex: 9999999999 }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          {/* Backdrop */}
          <motion.div 
            className="absolute inset-0 bg-black/60 backdrop-blur-sm" 
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />

          {/* Dialog Container */}
          <motion.div 
            className="component-detail-dialog relative w-full h-full max-w-[90vw] max-h-[90vh] flex flex-col rounded-[24px] overflow-hidden shadow-2xl ring-1 ring-white/10"
            style={{ backgroundColor: '#1c1c1e' }}
            initial={{ scale: 0.96, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 10 }}
            transition={{ type: "spring", damping: 30, stiffness: 300, mass: 0.8 }}
          >
            {/* Header */}
            <div className="relative px-6 py-4 flex items-center justify-between border-b border-white/5 bg-[#1c1c1e]/80 backdrop-blur-md z-20">
              <div className="flex items-center flex-1">
                <button
                  onClick={onClose}
                  className="group flex items-center gap-2 pr-4 pl-2 py-1.5 rounded-full hover:bg-white/5 text-white/50 hover:text-white transition-all"
                >
                  <div className="w-8 h-8 rounded-full bg-white/5 group-hover:bg-white/10 flex items-center justify-center transition-all border border-white/5">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M15 18l-6-6 6-6"/>
                    </svg>
                  </div>
                  <span className="text-sm font-medium">Back</span>
                </button>
              </div>

              <div className="flex flex-col items-center gap-0.5 flex-1">
                <h1 className="text-base font-semibold text-white/90 tracking-tight">
                  {component.name}
                </h1>
                {component.creator && (
                  <div className="flex items-center gap-1.5 opacity-50">
                    <span className="text-xs text-white">by {component.creator.username}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-4 flex-1">
                <div className="hidden sm:flex items-center gap-4 text-xs font-medium text-white/30 mr-2">
                  <div className="flex items-center gap-1.5 cursor-default" title="Usage Count">
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M2 12h5"/><path d="M22 12h-5"/><path d="M12 2v5"/><path d="M12 22v-5"/><path d="M12 7l-5 5 5 5 5-5-5-5z"/>
                    </svg>
                    {component.usage_count}
                  </div>
                  <div className="flex items-center gap-1.5 cursor-default" title="Upvotes">
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/>
                    </svg>
                    {component.upvotes}
                  </div>
                </div>

                <button
                  onClick={handleSelect}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-white text-black text-sm font-semibold hover:bg-gray-100 transition-all shadow-lg shadow-white/5 active:scale-95"
                >
                  <span>Use Component</span>
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14"/><path d="M12 5l7 7-7 7"/>
                  </svg>
                </button>
              </div>
            </div>

            {/* Content Area */}
            <div className="flex-1 flex overflow-hidden">
              {/* Preview Section */}
              <div className="flex-1 flex flex-col relative bg-[#121212]">
                {/* Floating Controls */}
                <div className="absolute top-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 p-1 rounded-full bg-[#2c2c2e]/80 backdrop-blur-xl border border-white/10 shadow-xl">
                  {(['mobile', 'tablet', 'desktop'] as const).map((size) => (
                    <button
                      key={size}
                      onClick={() => setDeviceSize(size)}
                      className={`relative px-4 py-2 rounded-full text-xs font-medium transition-all duration-300 flex items-center gap-2 ${
                        deviceSize === size 
                          ? 'text-white bg-white/15 shadow-sm ring-1 ring-white/5' 
                          : 'text-white/40 hover:text-white/80 hover:bg-white/5'
                      }`}
                    >
                      {size === 'mobile' && (
                        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>
                        </svg>
                      )}
                      {size === 'tablet' && (
                        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect width="16" height="20" x="4" y="2" rx="2" ry="2"/><line x1="12" x2="12.01" y1="18" y2="18"/>
                        </svg>
                      )}
                      {size === 'desktop' && (
                        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>
                        </svg>
                      )}
                      <span className="hidden sm:inline">{size.charAt(0).toUpperCase() + size.slice(1)}</span>
                    </button>
                  ))}
                </div>

                {/* Theme/Color Controls */}
                <div className="absolute bottom-6 right-6 z-30 flex items-center gap-3 p-2 rounded-full bg-[#2c2c2e]/80 backdrop-blur-xl border border-white/10 shadow-lg">
                  <button 
                    onClick={() => setIsDarkTheme(!isDarkTheme)}
                    className="w-8 h-8 rounded-full flex items-center justify-center transition-colors hover:bg-white/10"
                    title={isDarkTheme ? "Switch to Light Mode" : "Switch to Dark Mode"}
                  >
                    {isDarkTheme ? (
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-white">
                        <circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>
                      </svg>
                    ) : (
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-white">
                        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>
                      </svg>
                    )}
                  </button>
                  <div className="w-px h-4 bg-white/10"></div>
                  <div className="relative w-6 h-6 rounded-full overflow-hidden cursor-pointer ring-2 ring-white/10 hover:ring-white/30 transition-all">
                    <input
                      type="color"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <div className="w-full h-full" style={{ backgroundColor: bgColor }}></div>
                  </div>
                </div>

                {/* Iframe Wrapper */}
                <div 
                  className="w-full h-full overflow-auto flex items-center justify-center p-8 pt-20"
                  style={{ backgroundColor: isDarkTheme ? '#000000' : bgColor }}
                >
                  <motion.div 
                    layout
                    className="relative bg-white transition-all duration-500"
                    style={{
                      width: dimensions.width,
                      height: dimensions.height,
                      maxWidth: '100%',
                      maxHeight: '100%',
                      borderRadius: deviceSize === 'desktop' ? '4px' : '20px',
                      boxShadow: deviceSize === 'desktop' ? '0 4px 12px rgba(0,0,0,0.1)' : '0 0 0 12px #2c2c2e, 0 20px 40px rgba(0,0,0,0.4)',
                      overflow: 'hidden'
                    }}
                  >
                    <iframe
                      ref={iframeRef}
                      title={`Preview of ${component.name}`}
                      className="w-full h-full border-none bg-transparent"
                      sandbox="allow-same-origin allow-scripts"
                    />
                  </motion.div>
                </div>
              </div>

              {/* Code Panel */}
              <div className="w-[420px] flex flex-col border-l border-white/5 bg-[#1e1e1e]">
                <div className="px-5 py-4 border-b border-white/5 flex items-center justify-between bg-[#1e1e1e]">
                  <div className="flex bg-[#2c2c2e] p-1 rounded-lg border border-white/5">
                    {(['html', 'css', 'js'] as const).map((tab) => (
                      (!component.js_code && tab === 'js') ? null : (
                        <button
                          key={tab}
                          onClick={() => setActiveTab(tab)}
                          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                            activeTab === tab
                              ? 'bg-white/10 text-white shadow-sm'
                              : 'text-white/40 hover:text-white/80 hover:bg-white/5'
                          }`}
                        >
                          {tab.toUpperCase()}
                        </button>
                      )
                    ))}
                  </div>
                  
                  <button
                    onClick={() => copyCode(activeTab)}
                    className="group flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-white/50 hover:text-white hover:bg-white/5 transition-all"
                  >
                    {copied === activeTab ? (
                      <>
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-green-400">
                          <polyline points="20 6 9 17 4 12"/>
                        </svg>
                        <span className="text-green-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
                        </svg>
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="code-editor flex-1 overflow-auto bg-[#1e1e1e]">
                  <pre className="p-6 text-sm font-mono leading-relaxed" style={{ color: '#e5e7eb' }}>
                    <code style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                      {activeTab === 'html' 
                        ? component.html_code 
                        : activeTab === 'css' 
                        ? component.css_code 
                        : component.js_code || ''}
                    </code>
                  </pre>
                </div>

                <div className="px-5 py-4 border-t border-white/5 bg-[#1e1e1e]">
                  <div className="flex flex-wrap gap-2">
                    {component.category && (
                      <span className="px-2.5 py-1 bg-white/5 border border-white/5 rounded-full text-xs text-white/60 font-medium">
                        {component.category.name}
                      </span>
                    )}
                    {component.uses_html5 && (
                      <span className="px-2.5 py-1 bg-orange-500/10 border border-orange-500/20 text-orange-400 rounded-full text-xs font-medium">
                        HTML5
                      </span>
                    )}
                    {component.use_tailwind && (
                      <span className="px-2.5 py-1 bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 rounded-full text-xs font-medium">
                        Tailwind
                      </span>
                    )}
                    {component.uses_react && (
                      <span className="px-2.5 py-1 bg-blue-500/10 border border-blue-500/20 text-blue-400 rounded-full text-xs font-medium">
                        React
                      </span>
                    )}
                    {component.uses_framer && (
                      <span className="px-2.5 py-1 bg-purple-500/10 border border-purple-500/20 text-purple-400 rounded-full text-xs font-medium">
                        Framer
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
