import { useState } from 'react';
import { classNames } from '~/utils/classNames';
import { ComponentUploadModal } from '~/components/component-library/ComponentUploadModal';

interface SelectedComponentPreviewProps {
  component: {
    id?: string;
    component_code: string;
    name: string;
    description?: string;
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
    usage_count?: number;
    upvotes?: number;
    downvotes?: number;
    creator?: {
      id?: string;
      username: string;
      avatar: string | null;
    };
  };
  onRemove: () => void;
}

export function SelectedComponentPreview({ component, onRemove }: SelectedComponentPreviewProps) {
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  const handleCardClick = () => {
    setIsPreviewOpen(true);
  };

  return (
    <>
      <div 
        onClick={handleCardClick}
        className="relative inline-flex items-center gap-3 rounded-xl border border-white/10 bg-[#1c1c1e]/80 backdrop-blur-md px-4 py-2 shadow-lg transition-all hover:bg-[#2c2c2e]/80 group animate-in fade-in slide-in-from-top-2 duration-500 w-fit max-w-full cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="i-ph:cube-duotone text-gray-400 text-lg shrink-0" />
          <span className="truncate text-sm font-medium text-gray-200">
            {component.name}
          </span>
          <span className="shrink-0 rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-mono text-gray-500 border border-white/5">
            {component.component_code}
          </span>
        </div>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-gray-400 bg-white/5 hover:bg-white/10 hover:text-gray-200 transition-colors border border-white/5"
          title="Remove component"
        >
          <span className="i-ph:x text-xs" />
        </button>
      </div>

      {/* Preview Modal */}
      <ComponentUploadModal
        isOpen={isPreviewOpen}
        onClose={() => setIsPreviewOpen(false)}
        editComponent={{
          id: component.id || component.component_code,
          component_code: component.component_code,
          name: component.name,
          description: component.description || '',
          html_code: component.html_code,
          css_code: component.css_code,
          js_code: component.js_code,
          is_embedded_css: component.is_embedded_css,
          use_tailwind: component.use_tailwind,
          uses_html5: component.uses_html5,
          external_css_urls: component.external_css_urls,
          external_js_urls: component.external_js_urls,
          uses_react: component.uses_react,
          uses_framer: component.uses_framer,
          usage_count: component.usage_count || 0,
          upvotes: component.upvotes || 0,
          downvotes: component.downvotes || 0,
          creator: component.creator,
        }}
        viewMode={true}
        onSuccess={() => {}}
      />
    </>
  );
}

