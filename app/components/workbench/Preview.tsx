import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconButton } from '~/components/ui/IconButton';
import { workbenchStore } from '~/lib/stores/workbench';
import { chatId } from '~/lib/persistence/useChatHistory';
import { chatStore } from '~/lib/stores/chat';
import { ScreenshotSelector } from './ScreenshotSelector';
import { expoUrlAtom } from '~/lib/stores/qrCodeStore';
import { ExpoQrModal } from '~/components/workbench/ExpoQrModal';
import { IPhoneMockup } from './IPhoneMockup';
import type { ElementInfo } from './Inspector';
import { Dropdown, DropdownItem } from '~/components/ui/Dropdown';
import { useParseRouter } from '~/lib/hooks/useParseRouter';
import PreviewLoadingSkeleton from './PreviewLoadingSkeleton';

type DeviceMode = 'desktop' | 'tablet' | 'mobile';

interface PreviewProps {
  setSelectedElement?: (element: ElementInfo | null) => void;
}

export const Preview = memo(({ setSelectedElement }: PreviewProps) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [activePreviewIndex, setActivePreviewIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const hasSelectedPreview = useRef(false);
  const previews = useStore(workbenchStore.previews);
  const activePreview = previews[activePreviewIndex];
  const [displayPath, setDisplayPath] = useState('/');
  const [iframeUrl, setIframeUrl] = useState<string | undefined>();

  // Debug logging
  useEffect(() => {
    console.log('[Preview] State:', {
      previewsCount: previews.length,
      activePreviewIndex,
      activePreview,
      iframeUrl,
      isReady: !!activePreview,
    });
  }, [previews, activePreviewIndex, activePreview, iframeUrl]);
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [isInspectorMode, setIsInspectorMode] = useState(false);
  const [deviceMode, setDeviceMode] = useState<DeviceMode>('desktop');
  const [widthPercent, setWidthPercent] = useState<number>(100);
  const [useDeployedVersion, setUseDeployedVersion] = useState(false);
  const [isRouteDropdownOpen, setIsRouteDropdownOpen] = useState(false);
  
  // Deployment state
  const currentChatId = useStore(chatId);
  
  // Parse available routes from project files
  const { routes: availableRoutes } = useParseRouter(currentChatId);
  const [iframeError, setIframeError] = useState(false);
  
  // Chat state
  const { showChat } = useStore(chatStore);
  const showWorkbench = useStore(workbenchStore.showWorkbench);
  const canHideChat = showWorkbench || !showChat;

  const [showDeviceFrameInPreview, setShowDeviceFrameInPreview] = useState(false);
  const expoUrl = useStore(expoUrlAtom);
  const [isExpoQrModalOpen, setIsExpoQrModalOpen] = useState(false);
  
  // Check if terminal has commands running
  const terminalState = useStore(workbenchStore.raxTerminal.executionState);
  const isTerminalActive = terminalState?.active ?? false;

  // Always use local preview in the main iframe
  const previewUrl = activePreview?.baseUrl;
  const isReady = !!activePreview;

  useEffect(() => {
    console.log('[Preview] previewUrl changed:', { previewUrl, activePreview: activePreview?.baseUrl });
    
    if (!previewUrl) {
      setIframeUrl(undefined);
      setDisplayPath('/');
      return;
    }

    setIframeUrl(previewUrl);
    setDisplayPath('/');
  }, [previewUrl]);

  // Handle iframe errors
  const handleIframeError = useCallback(() => {
    console.error('[Preview] Iframe failed to load');
    setIframeError(true);
  }, []);

  // Reset error state when URL changes
  useEffect(() => {
    setIframeError(false);
  }, [iframeUrl]);

  // Monitor iframe for errors or blank pages and fallback to root
  useEffect(() => {
    if (!iframeRef.current) return;

    const handleIframeLoad = () => {
      try {
        const iframe = iframeRef.current;
        if (!iframe || !iframe.contentWindow) return;

        // Check if the page is blank/empty
        // NOTE: Skip this check in Electron mode - cross-origin iframes can't be inspected
        // and external dev servers need more time to load
        if (typeof window !== 'undefined' && !(window as any).electronAPI) {
          setTimeout(() => {
            try {
              const iframeDoc = iframe.contentWindow?.document;
              if (iframeDoc && iframeDoc.body && iframeDoc.body.children.length === 0) {
                // Empty page detected, redirect to root
                console.warn('[Preview] Empty page detected, redirecting to /');
                if (previewUrl) {
                  setIframeUrl(previewUrl);
                  setDisplayPath('/');
                }
              }
            } catch (e) {
              // Cross-origin iframe, can't check content
            }
          }, 500);
        }
      } catch (e) {
        // Ignore cross-origin errors
      }
    };

    const iframe = iframeRef.current;
    iframe.addEventListener('load', handleIframeLoad);

    return () => {
      iframe.removeEventListener('load', handleIframeLoad);
    };
  }, [iframeUrl, previewUrl]);

  // Auto-reload effect removed - always using local preview

  const findMinPortIndex = useCallback(
    (minIndex: number, preview: { port: number }, index: number, array: { port: number }[]) => {
      return preview.port < array[minIndex].port ? index : minIndex;
    },
    [],
  );

  useEffect(() => {
    if (previews.length > 1 && !hasSelectedPreview.current) {
      const minPortIndex = previews.reduce(findMinPortIndex, 0);
      setActivePreviewIndex(minPortIndex);
    }
  }, [previews, findMinPortIndex]);

  const reloadPreview = () => {
    if (iframeRef.current) {
      iframeRef.current.src = iframeRef.current.src;
    }
  };

  const toggleFullscreen = async () => {
    if (!isFullscreen && containerRef.current) {
      await containerRef.current.requestFullscreen();
    } else if (document.fullscreenElement) {
      await document.exitFullscreen();
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleDeviceMode = () => {
    if (deviceMode === 'desktop') {
      setDeviceMode('tablet');
      setWidthPercent(50); // Tablet width
      setShowDeviceFrameInPreview(false); // Disable frame for tablet
    } else if (deviceMode === 'tablet') {
      setDeviceMode('mobile');
      setWidthPercent(37.5); // Mobile width
      // Keep frame setting as is for mobile
    } else {
      setDeviceMode('desktop');
      setWidthPercent(100); // Desktop width (full)
      setShowDeviceFrameInPreview(false); // Disable frame for desktop
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data.type === 'INSPECTOR_READY') {
        if (iframeRef.current?.contentWindow) {
          iframeRef.current.contentWindow.postMessage(
            {
              type: 'INSPECTOR_ACTIVATE',
              active: isInspectorMode,
            },
            '*',
          );
        }
      } else if (event.data.type === 'INSPECTOR_CLICK') {
        const element = event.data.elementInfo;

        navigator.clipboard.writeText(element.displayText).then(() => {
          setSelectedElement?.(element);
        });
      }
    };

    window.addEventListener('message', handleMessage);

    return () => window.removeEventListener('message', handleMessage);
  }, [isInspectorMode]);

  const toggleInspectorMode = () => {
    const newInspectorMode = !isInspectorMode;
    setIsInspectorMode(newInspectorMode);

    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        {
          type: 'INSPECTOR_ACTIVATE',
          active: newInspectorMode,
        },
        '*',
      );
    }
  };

  return (
    <div ref={containerRef} className={`w-full h-full flex flex-col relative`}>
      {/* Browser toolbar - at top */}
      <div className="bg-rax-elements-background-depth-2 p-2 flex items-center justify-between gap-2 sticky top-0 z-50 border-t border-rax-elements-borderColor relative">
        <div className="flex items-center gap-2">
          <IconButton
            icon={showChat ? 'i-ph:caret-double-left' : 'i-ph:caret-double-right'}
            onClick={() => {
              if (canHideChat) {
                chatStore.setKey('showChat', !showChat);
              }
            }}
            disabled={!canHideChat}
            title={showChat ? 'Hide Chat' : 'Show Chat'}
          />
          <IconButton
            icon="i-ph:selection"
            onClick={() => setIsSelectionMode(!isSelectionMode)}
            className={isSelectionMode ? 'bg-rax-elements-background-depth-3' : ''}
          />
        </div>

        {/* Centered Address Bar */}
        <div className="absolute w-full max-w-[240px] sm:max-w-[280px] left-1/2 -translate-x-1/2 group flex items-center justify-between bg-rax-elements-preview-addressBar-background border border-rax-elements-borderColor text-rax-elements-preview-addressBar-text rounded-full h-8 pl-3 pr-1 py-1 hover:bg-rax-elements-preview-addressBar-backgroundHover hover:focus-within:bg-rax-elements-preview-addressBar-backgroundActive focus-within:bg-rax-elements-preview-addressBar-backgroundActive focus-within-border-rax-elements-borderColorActive focus-within:text-rax-elements-preview-addressBar-textActive">
          <Dropdown
            trigger={
              <div className="flex-1 flex items-center cursor-pointer min-w-0">
                <input
                  title="URL Path"
                  ref={inputRef}
                  className="w-full bg-transparent outline-none text-xs cursor-pointer"
                  type="text"
                  value={displayPath}
                  onChange={(event) => {
                    setDisplayPath(event.target.value);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && previewUrl) {
                      let targetPath = displayPath.trim();

                      if (!targetPath.startsWith('/')) {
                        targetPath = '/' + targetPath;
                      }

                      const fullUrl = previewUrl + targetPath;
                      setIframeUrl(fullUrl);
                      setDisplayPath(targetPath);

                      if (inputRef.current) {
                        inputRef.current.blur();
                      }
                      setIsRouteDropdownOpen(false);
                    }
                  }}
                  onClick={() => setIsRouteDropdownOpen(true)}
                  disabled={!isReady}
                  readOnly={false}
                />
              </div>
            }
            align="start"
            sideOffset={8}
            open={isRouteDropdownOpen}
            onOpenChange={setIsRouteDropdownOpen}
          >
            {availableRoutes.length > 0 ? (
              availableRoutes.map((route) => (
                <DropdownItem
                  key={route.path}
                  onSelect={() => {
                    if (previewUrl) {
                      const fullUrl = previewUrl + route.path;
                      setIframeUrl(fullUrl);
                      setDisplayPath(route.path);
                      setIsRouteDropdownOpen(false);
                    }
                  }}
                >
                  <div className="flex justify-between items-center w-full gap-4">
                    <span className="font-medium">{route.label}</span>
                    <span className="text-xs opacity-60">{route.path}</span>
                  </div>
                </DropdownItem>
              ))
            ) : (
              <DropdownItem onSelect={() => {}}>
                <span className="text-xs opacity-60">No routes found</span>
              </DropdownItem>
            )}
          </Dropdown>
          <div className="flex items-center gap-0.5 ml-1 shrink-0">
            <button
              onClick={() => setIsRouteDropdownOpen(!isRouteDropdownOpen)}
              className="flex items-center justify-center bg-transparent rounded-md disabled:cursor-not-allowed enabled:hover:text-rax-elements-item-contentActive enabled:hover:bg-rax-elements-item-backgroundActive p-1 text-rax-elements-textSecondary transition-colors"
              title="Show Routes"
            >
              <div className="i-ph:caret-down text-md opacity-60" />
            </button>
            <button
              onClick={reloadPreview}
              className="flex items-center justify-center bg-transparent rounded-md disabled:cursor-not-allowed enabled:hover:text-rax-elements-item-contentActive enabled:hover:bg-rax-elements-item-backgroundActive p-1 text-rax-elements-textSecondary transition-colors"
              title="Reload Preview"
            >
              <div className="i-ph:arrow-clockwise text-md" />
            </button>
            <button
              onClick={toggleDeviceMode}
              className="flex items-center justify-center bg-transparent rounded-md disabled:cursor-not-allowed enabled:hover:text-rax-elements-item-contentActive enabled:hover:bg-rax-elements-item-backgroundActive p-1 text-rax-elements-textSecondary transition-colors"
              title={
                deviceMode === 'desktop'
                  ? 'Desktop Mode'
                  : deviceMode === 'tablet'
                    ? 'Tablet Mode'
                    : 'Mobile Mode'
              }
            >
              <div
                className={
                  deviceMode === 'desktop'
                    ? 'i-ph:monitor text-md'
                    : deviceMode === 'tablet'
                      ? 'i-ph:device-tablet text-md'
                      : 'i-ph:device-mobile text-md'
                }
              />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {expoUrl && <IconButton icon="i-ph:qr-code" onClick={() => setIsExpoQrModalOpen(true)} title="Show QR" />}

          <ExpoQrModal open={isExpoQrModalOpen} onClose={() => setIsExpoQrModalOpen(false)} />

          {deviceMode === 'mobile' && (
            <IconButton
              icon={showDeviceFrameInPreview ? 'i-ph:device-mobile' : 'i-ph:device-mobile-slash'}
              onClick={() => setShowDeviceFrameInPreview(!showDeviceFrameInPreview)}
              title={showDeviceFrameInPreview ? 'Hide Device Frame' : 'Show Device Frame'}
            />
          )}
          
          <IconButton
            icon="i-ph:cursor-click"
            onClick={toggleInspectorMode}
            className={
              isInspectorMode ? 'bg-rax-elements-background-depth-3 !text-rax-elements-item-contentAccent' : ''
            }
            title={isInspectorMode ? 'Disable Element Inspector' : 'Enable Element Inspector'}
          />
          <IconButton
            icon={isFullscreen ? 'i-ph:arrows-in' : 'i-ph:arrows-out'}
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
          />
        </div>
      </div>

      <div className="flex-1 flex justify-center items-center overflow-auto">
        <div
          style={{
            width: deviceMode !== 'desktop' ? (showDeviceFrameInPreview ? '100%' : `${widthPercent}%`) : '100%',
            height: '100%',
            overflow: 'auto',
            background: 'var(--rax-elements-background-depth-1)',
            position: 'relative',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            transition: 'width 0.3s cubic-bezier(0.4, 0.0, 0.2, 1)',
          }}
        >
          {isReady ? (
            <>
              {iframeError ? (
                <div className="flex flex-col w-full h-full justify-center items-center bg-rax-elements-background-depth-1 text-rax-elements-textPrimary gap-4 p-8">
                  <div className="i-ph:warning-circle text-6xl text-rax-elements-textTertiary" />
                  <div className="text-xl font-medium">Preview Error</div>
                  <div className="text-sm text-rax-elements-textSecondary text-center max-w-md">
                    The preview failed to load. This may be due to compilation errors or the dev server not running.
                  </div>
                  <button
                    onClick={() => {
                      setIframeError(false);
                      workbenchStore.refreshAllPreviews();
                    }}
                    className="px-4 py-2 bg-rax-elements-button-primary-background hover:bg-rax-elements-button-primary-backgroundHover text-rax-elements-button-primary-text rounded-lg transition-colors"
                  >
                    Retry
                  </button>
                </div>
              ) : deviceMode === 'mobile' && showDeviceFrameInPreview ? (
                <IPhoneMockup>
                  <iframe
                    ref={iframeRef}
                    title="preview"
                    style={{
                      border: 'none',
                      width: '100%',
                      height: '100%',
                      background: 'white',
                      display: 'block',
                    }}
                    src={iframeUrl}
                    onError={handleIframeError}
                  />
                </IPhoneMockup>
              ) : (
                <iframe
                  ref={iframeRef}
                  title="preview"
                  className="border-none w-full h-full bg-rax-elements-background-depth-1 rounded-3xl"
                  src={iframeUrl}
                  onError={handleIframeError}
                />
              )}
              {!iframeError && (
                <ScreenshotSelector
                  isSelectionMode={isSelectionMode}
                  setIsSelectionMode={setIsSelectionMode}
                  containerRef={iframeRef}
                />
              )}
            </>
          ) : (
            <div className="flex flex-col w-full h-full justify-center items-center bg-rax-elements-background-depth-1 text-rax-elements-textPrimary gap-4">
              <PreviewLoadingSkeleton />
            </div>
          )}

        </div>
      </div>
    </div>
  );
});
