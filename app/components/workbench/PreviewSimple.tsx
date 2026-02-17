import { memo, useEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { workbenchStore } from '~/lib/stores/workbench';

interface PreviewSimpleProps {
  testMode?: boolean;
}

export const PreviewSimple = memo(({ testMode = false }: PreviewSimpleProps) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [iframeUrl, setIframeUrl] = useState<string>('');
  const previews = useStore(workbenchStore.previews);
  const activePreview = previews[0];

  // Set iframe URL based on mode
  useEffect(() => {
    if (testMode) {
      setIframeUrl('https://rax-ai-11-1761116351470.vercel.app/');
      console.log('[PreviewSimple] Test mode');
    } else if (activePreview?.baseUrl) {
      setIframeUrl(activePreview.baseUrl);
      console.log('[PreviewSimple] Using WebContainer URL:', activePreview.baseUrl);
    } else {
      setIframeUrl('');
      console.log('[PreviewSimple] No URL available');
    }
  }, [activePreview?.baseUrl, testMode]);

  // Log when iframe loads
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    const handleLoad = () => {
      console.log('[PreviewSimple] Iframe loaded successfully');
    };

    const handleError = (e: ErrorEvent) => {
      console.error('[PreviewSimple] Iframe error:', e);
    };

    iframe.addEventListener('load', handleLoad);
    window.addEventListener('error', handleError);

    return () => {
      iframe.removeEventListener('load', handleLoad);
      window.removeEventListener('error', handleError);
    };
  }, []);

  return (
    <div className="w-full h-full bg-gray-900 flex flex-col">
      {/* Header */}
      <div className="bg-gray-800 p-2 border-b border-gray-700 text-white text-sm">
        <div className="flex items-center gap-3">
          <span className="font-semibold">Preview</span>
          
          {testMode && <span className="text-yellow-400">(Test Mode)</span>}
          
          {iframeUrl && (
            <span className="text-gray-400 text-xs truncate ml-auto max-w-md">{iframeUrl}</span>
          )}
        </div>
      </div>

      {/* Iframe Container */}
      <div className="flex-1 relative bg-white">
        {iframeUrl ? (
          <iframe
            ref={iframeRef}
            title="preview"
            src={iframeUrl}
            className="w-full h-full border-0"
            sandbox="allow-scripts allow-forms allow-popups allow-modals allow-same-origin"
            allow="cross-origin-isolated; storage-access"
            style={{
              width: '100%',
              height: '100%',
              border: 'none',
              display: 'block',
            }}
          />
        ) : (
          <div className="flex items-center justify-center h-full text-gray-500">
            <div className="text-center">
              <div className="text-2xl mb-2">📭</div>
              <div>No preview available</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});

PreviewSimple.displayName = 'PreviewSimple';
