import { useState } from 'react';

interface ComponentCardProps {
  component: {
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
  };
}

export function ComponentCard({ component }: ComponentCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  // Generate iframe content with all features
  const getIframeContent = () => {
    const html = component.html_code;
    const css = component.css_code || '';
    const js = component.js_code || '';

    // Include external CSS links
    const externalCssLinks = (component.external_css_urls || [])
      .map(url => `<link rel="stylesheet" href="${url}" crossorigin="anonymous">`)
      .join('\n                  ');
    
    // Include external JS links
    const externalJsLinks = (component.external_js_urls || [])
      .map(url => `<script src="${url}" crossorigin="anonymous"></script>`)
      .join('\n                  ');
    
    // Add React CDN if React is used
    const reactCdn = component.uses_react ? `
                  <script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
                  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>` : '';
    
    // Add Framer Motion CDN if Framer is used
    const framerCdn = component.uses_framer ? `
                  <script src="https://unpkg.com/framer-motion@10/dist/framer-motion.js"></script>` : '';

    // Check if this is a complex website
    const isComplexWebsite = component.uses_react || component.uses_framer || 
                             (component.external_css_urls && component.external_css_urls.length > 0) || 
                             (component.external_js_urls && component.external_js_urls.length > 0);
    
    const bodyStyles = isComplexWebsite 
      ? 'margin: 0; padding: 0; overflow: auto;'
      : 'margin: 0; padding: 0; overflow: hidden; display: flex; align-items: center; justify-content: center; min-height: 8rem;';

    return `
              <!DOCTYPE html>
              <html${component.uses_html5 ? ' lang="en"' : ''}>
                <head>
                  ${component.uses_html5 ? '<meta charset="UTF-8">' : '<meta charset="UTF-8">'}
                  <meta name="viewport" content="width=device-width, initial-scale=1.0">
                  ${externalCssLinks}
                  ${component.use_tailwind ? '<script src="https://cdn.tailwindcss.com"></script>' : ''}
                  ${reactCdn}
                  ${framerCdn}
                  ${externalJsLinks}
                  ${component.is_embedded_css ? '' : `<style>${css}</style>`}
                </head>
                <body style="${bodyStyles}">
                  ${html}
                  ${js ? `<script>${js}</script>` : ''}
                </body>
              </html>
            `;
  };

  return (
    <div className="w-full max-w-md bg-rax-elements-background-depth-1 hover:bg-rax-elements-background-depth-2 rounded-xl border border-rax-elements-borderColor overflow-hidden transition-all duration-200 shadow-sm hover:shadow-md flex flex-col">
      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between border-b border-rax-elements-borderColor/50">
        <div className="flex-1 min-w-0 mr-4">
          <h3 className="text-rax-elements-textPrimary font-medium text-sm truncate">{component.name}</h3>
          <div className="flex items-center gap-2 mt-0.5 text-xs text-rax-elements-textSecondary">
            {component.creator && (
              <span className="truncate">by {component.creator.username}</span>
            )}
            <span className="w-1 h-1 rounded-full bg-rax-elements-borderColor" />
            <span className="font-mono text-[10px] bg-rax-elements-background-depth-2 px-1.5 py-0.5 rounded border border-rax-elements-borderColor/50">
              {component.component_code}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* Tech Badges */}
          <div className="flex -space-x-1">
            {component.uses_react && <div className="w-4 h-4 rounded-full bg-[#61DAFB] flex items-center justify-center text-[8px] text-black font-bold" title="React">R</div>}
            {component.use_tailwind && <div className="w-4 h-4 rounded-full bg-[#38B2AC] flex items-center justify-center text-[8px] text-white font-bold" title="Tailwind">T</div>}
            {component.uses_framer && <div className="w-4 h-4 rounded-full bg-[#0055FF] flex items-center justify-center text-[8px] text-white font-bold" title="Framer">F</div>}
          </div>
        </div>
      </div>

      {/* Live Preview */}
      <div className="bg-gray-50/50 dark:bg-black/20 relative group border-y border-rax-elements-borderColor/50">
        <div className="relative w-full h-[180px]">
           <iframe
            srcDoc={getIframeContent()}
            className="absolute inset-0 w-full h-full border-0 pointer-events-none"
            sandbox="allow-scripts allow-same-origin"
            title={`Preview of ${component.name}`}
          />
        </div>
        
        {/* Overlay Actions */}
        <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
            <button 
                onClick={(e) => {
                    e.stopPropagation();
                    // Copy logic could go here
                }}
                className="p-1.5 bg-white dark:bg-black/80 rounded-md shadow-sm border border-black/5 dark:border-white/10 text-rax-elements-textPrimary hover:scale-105 transition-transform"
                title="Copy Code"
            >
                <span className="i-ph:copy w-4 h-4" />
            </button>
        </div>
      </div>

      {/* Footer / Actions */}
      <div className="px-4 py-2 bg-rax-elements-background-depth-1 border-t border-rax-elements-borderColor/50 flex items-center justify-between">
         <div className="flex items-center gap-3 text-xs text-rax-elements-textSecondary">
            <div className="flex items-center gap-1 hover:text-rax-elements-textPrimary transition-colors cursor-default">
              <span className="i-ph:arrow-up w-3.5 h-3.5" />
              {component.upvotes}
            </div>
            <div className="flex items-center gap-1 hover:text-rax-elements-textPrimary transition-colors cursor-default">
              <span className="i-ph:eye w-3.5 h-3.5" />
              {component.usage_count}
            </div>
         </div>

        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="text-xs font-medium text-rax-elements-textSecondary hover:text-rax-elements-textPrimary flex items-center gap-1.5 py-1 px-2 rounded-md hover:bg-rax-elements-background-depth-2 transition-colors"
        >
          {isExpanded ? 'Hide Code' : 'View Code'}
          <span className={`i-ph:caret-down w-3 h-3 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {/* Expandable Code Section */}
      {isExpanded && (
        <div className="border-t border-rax-elements-borderColor bg-rax-elements-background-depth-1 max-h-96 overflow-y-auto modern-scrollbar">
          <div className="p-3 space-y-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] uppercase tracking-wider font-semibold text-rax-elements-textSecondary">HTML</span>
              </div>
              <pre className="text-xs font-mono bg-rax-elements-background-depth-2 p-3 rounded-lg border border-rax-elements-borderColor overflow-x-auto modern-scrollbar max-h-40 min-w-0">
                <code className="text-rax-elements-textPrimary break-all whitespace-pre-wrap">{component.html_code}</code>
              </pre>
            </div>
            {component.css_code && (
              <div className="min-w-0">
                <div className="flex items-center justify-between mb-1.5">
                   <span className="text-[10px] uppercase tracking-wider font-semibold text-rax-elements-textSecondary">CSS</span>
                </div>
                <pre className="text-xs font-mono bg-rax-elements-background-depth-2 p-3 rounded-lg border border-rax-elements-borderColor overflow-x-auto modern-scrollbar max-h-40 min-w-0">
                  <code className="text-rax-elements-textPrimary break-all whitespace-pre-wrap">{component.css_code}</code>
                </pre>
              </div>
            )}
            {component.js_code && (
              <div className="min-w-0">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-rax-elements-textSecondary">JS</span>
                </div>
                <pre className="text-xs font-mono bg-rax-elements-background-depth-2 p-3 rounded-lg border border-rax-elements-borderColor overflow-x-auto modern-scrollbar max-h-40 min-w-0">
                  <code className="text-rax-elements-textPrimary break-all whitespace-pre-wrap">{component.js_code}</code>
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

