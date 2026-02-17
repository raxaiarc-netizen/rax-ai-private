import { useStore } from '@nanostores/react';
import { motion, type HTMLMotionProps, type Variants } from 'framer-motion';
import { computed } from 'nanostores';
import { memo, useCallback, useEffect, useState, useMemo } from 'react';
import { toast } from 'react-toastify';
import { Popover, Transition } from '@headlessui/react';
import { diffLines, type Change } from 'diff';
import { getLanguageFromExtension } from '~/utils/getLanguageFromExtension';
import type { FileHistory } from '~/types/actions';
import { DiffView } from './DiffView';
import {
  type OnChangeCallback as OnEditorChange,
  type OnScrollCallback as OnEditorScroll,
} from '~/components/editor/codemirror/CodeMirrorEditor';
import { IconButton } from '~/components/ui/IconButton';
import { workbenchStore, type WorkbenchViewType } from '~/lib/stores/workbench';
import { classNames } from '~/utils/classNames';
import { cubicEasingFn } from '~/utils/easings';
import { renderLogger } from '~/utils/logger';
import { EditorPanel } from './EditorPanel';
import { Preview } from './Preview';
import { PreviewSimple } from './PreviewSimple';
import { TerminalView } from './TerminalView';
import useViewport from '~/lib/hooks';
import { setMonacoReady, setTerminalReady, setWebContainerReady } from '~/lib/stores/workbenchReady';


import { chatStore } from '~/lib/stores/chat';
import type { ElementInfo } from './Inspector';
import { useChatHistory, chatId } from '~/lib/persistence';
import { streamingState } from '~/lib/stores/streaming';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { initializeWorkingDirectory, IS_ELECTRON } from '~/lib/runtime/factory';

interface WorkspaceProps {
  chatStarted?: boolean;
  isStreaming?: boolean;
  metadata?: {
    gitUrl?: string;
  };
  updateChatMestaData?: (metadata: any) => void;
  setSelectedElement?: (element: ElementInfo | null) => void;
}

const viewTransition = { ease: cubicEasingFn };


const workbenchVariants = {
  closed: {
    width: 0,
    transition: {
      duration: 0.2,
      ease: cubicEasingFn,
    },
  },
  open: {
    width: 'var(--workbench-width)',
    transition: {
      duration: 0.2,
      ease: cubicEasingFn,
    },
  },
} satisfies Variants;

const FileModifiedDropdown = memo(
  ({
    fileHistory,
    onSelectFile,
  }: {
    fileHistory: Record<string, FileHistory>;
    onSelectFile: (filePath: string) => void;
  }) => {
    const modifiedFiles = Object.entries(fileHistory);
    const hasChanges = modifiedFiles.length > 0;
    const [searchQuery, setSearchQuery] = useState('');

    const filteredFiles = useMemo(() => {
      return modifiedFiles.filter(([filePath]) => filePath.toLowerCase().includes(searchQuery.toLowerCase()));
    }, [modifiedFiles, searchQuery]);

    return (
      <div className="flex items-center gap-2">
        <Popover className="relative">
          {({ open }: { open: boolean }) => (
            <>
              <Popover.Button className="flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg bg-rax-elements-background-depth-2 hover:bg-rax-elements-background-depth-3 transition-colors text-rax-elements-item-contentDefault">
                <span>File Changes</span>
                {hasChanges && (
                  <span className="w-5 h-5 rounded-full bg-accent-500/20 text-accent-500 text-xs flex items-center justify-center border border-accent-500/30">
                    {modifiedFiles.length}
                  </span>
                )}
              </Popover.Button>
              <Transition
                show={open}
                enter="transition duration-100 ease-out"
                enterFrom="transform scale-95 opacity-0"
                enterTo="transform scale-100 opacity-100"
                leave="transition duration-75 ease-out"
                leaveFrom="transform scale-100 opacity-100"
                leaveTo="transform scale-95 opacity-0"
              >
                <Popover.Panel className="absolute right-0 z-20 mt-2 w-80 origin-top-right rounded-xl bg-rax-elements-background-depth-2 shadow-xl border border-rax-elements-borderColor">
                  <div className="p-2">
                    <div className="relative mx-2 mb-2">
                      <input
                        type="text"
                        placeholder="Search files..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-8 pr-3 py-1.5 text-sm rounded-lg bg-rax-elements-background-depth-1 border border-rax-elements-borderColor focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                      />
                      <div className="absolute left-2 top-1/2 -translate-y-1/2 text-rax-elements-textTertiary">
                        <div className="i-ph:magnifying-glass" />
                      </div>
                    </div>

                    <div className="max-h-60 overflow-y-auto">
                      {filteredFiles.length > 0 ? (
                        filteredFiles.map(([filePath, history]) => {
                          const extension = filePath.split('.').pop() || '';
                          const language = getLanguageFromExtension(extension);

                          return (
                            <button
                              key={filePath}
                              onClick={() => onSelectFile(filePath)}
                              className="w-full px-3 py-2 text-left rounded-md hover:bg-rax-elements-background-depth-1 transition-colors group bg-transparent"
                            >
                              <div className="flex items-center gap-2">
                                <div className="shrink-0 w-5 h-5 text-rax-elements-textTertiary">
                                  {['typescript', 'javascript', 'jsx', 'tsx'].includes(language) && (
                                    <div className="i-ph:file-js" />
                                  )}
                                  {['css', 'scss', 'less'].includes(language) && <div className="i-ph:paint-brush" />}
                                  {language === 'html' && <div className="i-ph:code" />}
                                  {language === 'json' && <div className="i-ph:brackets-curly" />}
                                  {language === 'python' && <div className="i-ph:file-text" />}
                                  {language === 'markdown' && <div className="i-ph:article" />}
                                  {['yaml', 'yml'].includes(language) && <div className="i-ph:file-text" />}
                                  {language === 'sql' && <div className="i-ph:database" />}
                                  {language === 'dockerfile' && <div className="i-ph:cube" />}
                                  {language === 'shell' && <div className="i-ph:terminal" />}
                                  {![
                                    'typescript',
                                    'javascript',
                                    'css',
                                    'html',
                                    'json',
                                    'python',
                                    'markdown',
                                    'yaml',
                                    'yml',
                                    'sql',
                                    'dockerfile',
                                    'shell',
                                    'jsx',
                                    'tsx',
                                    'scss',
                                    'less',
                                  ].includes(language) && <div className="i-ph:file-text" />}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex flex-col min-w-0">
                                      <span className="truncate text-sm font-medium text-rax-elements-textPrimary">
                                        {filePath.split('/').pop()}
                                      </span>
                                      <span className="truncate text-xs text-rax-elements-textTertiary">
                                        {filePath}
                                      </span>
                                    </div>
                                    {(() => {
                                      // Calculate diff stats
                                      const { additions, deletions } = (() => {
                                        if (!history.originalContent) {
                                          return { additions: 0, deletions: 0 };
                                        }

                                        const normalizedOriginal = history.originalContent.replace(/\r\n/g, '\n');
                                        const normalizedCurrent =
                                          history.versions[history.versions.length - 1]?.content.replace(
                                            /\r\n/g,
                                            '\n',
                                          ) || '';

                                        if (normalizedOriginal === normalizedCurrent) {
                                          return { additions: 0, deletions: 0 };
                                        }

                                        const changes = diffLines(normalizedOriginal, normalizedCurrent, {
                                          newlineIsToken: false,
                                          ignoreWhitespace: true,
                                          ignoreCase: false,
                                        });

                                        return changes.reduce(
                                          (acc: { additions: number; deletions: number }, change: Change) => {
                                            if (change.added) {
                                              acc.additions += change.value.split('\n').length;
                                            }

                                            if (change.removed) {
                                              acc.deletions += change.value.split('\n').length;
                                            }

                                            return acc;
                                          },
                                          { additions: 0, deletions: 0 },
                                        );
                                      })();

                                      const showStats = additions > 0 || deletions > 0;

                                      return (
                                        showStats && (
                                          <div className="flex items-center gap-1 text-xs shrink-0">
                                            {additions > 0 && <span className="text-green-500">+{additions}</span>}
                                            {deletions > 0 && <span className="text-red-500">-{deletions}</span>}
                                          </div>
                                        )
                                      );
                                    })()}
                                  </div>
                                </div>
                              </div>
                            </button>
                          );
                        })
                      ) : (
                        <div className="flex flex-col items-center justify-center p-4 text-center">
                          <div className="w-12 h-12 mb-2 text-rax-elements-textTertiary">
                            <div className="i-ph:file-dashed" />
                          </div>
                          <p className="text-sm font-medium text-rax-elements-textPrimary">
                            {searchQuery ? 'No matching files' : 'No modified files'}
                          </p>
                          <p className="text-xs text-rax-elements-textTertiary mt-1">
                            {searchQuery ? 'Try another search' : 'Changes will appear here as you edit'}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {hasChanges && (
                    <div className="border-t border-rax-elements-borderColor p-2">
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(filteredFiles.map(([filePath]) => filePath).join('\n'));
                          toast('File list copied to clipboard', {
                            icon: <div className="i-ph:check-circle text-accent-500" />,
                          });
                        }}
                        className="w-full flex items-center justify-center gap-2 px-3 py-1.5 text-sm rounded-lg bg-rax-elements-background-depth-1 hover:bg-rax-elements-background-depth-3 transition-colors text-rax-elements-textTertiary hover:text-rax-elements-textPrimary"
                      >
                        Copy File List
                      </button>
                    </div>
                  )}
                </Popover.Panel>
              </Transition>
            </>
          )}
        </Popover>
      </div>
    );
  },
);

export const Workbench = memo(
  ({
    chatStarted,
    isStreaming,
    metadata: _metadata,
    updateChatMestaData: _updateChatMestaData,
    setSelectedElement,
  }: WorkspaceProps) => {
    renderLogger.trace('Workbench');

    const currentChatId = useStore(chatId); // Use the chatId atom from persistence

    const [fileHistory, setFileHistory] = useState<Record<string, FileHistory>>({});

    // const modifiedFiles = Array.from(useStore(workbenchStore.unsavedFiles).keys());

    const hasPreview = useStore(computed(workbenchStore.previews, (previews) => previews.length > 0));
    const showWorkbench = useStore(workbenchStore.showWorkbench);
    const selectedFile = useStore(workbenchStore.selectedFile);
    const currentDocument = useStore(workbenchStore.currentDocument);
    const unsavedFiles = useStore(workbenchStore.unsavedFiles);
    const files = useStore(workbenchStore.files);
    const selectedView = useStore(workbenchStore.currentView);
    const { showChat } = useStore(chatStore);
    const canHideChat = showWorkbench || !showChat;

    const isSmallViewport = useViewport(1024);
    const streaming = useStore(streamingState);
    const { exportChat } = useChatHistory();

    const setSelectedView = (view: WorkbenchViewType) => {
      workbenchStore.currentView.set(view);
    };

    useEffect(() => {
      workbenchStore.setDocuments(files);
    }, [files]);

    // Track WebContainer readiness
    useEffect(() => {
      if (chatStarted) {
        import('~/lib/webcontainer').then(({ webcontainer, webcontainerContext }) => {
          if (webcontainerContext.loaded) {
            setWebContainerReady();
          } else if (webcontainer) {
            webcontainer.then(() => {
              setWebContainerReady();
            });
          } else {
            // No WebContainer (Electron mode)
            setWebContainerReady();
          }
        });
      }
    }, [chatStarted]);

    // Initialize working directory and native preview polling for Electron mode
    useEffect(() => {
      if (!chatStarted || !IS_ELECTRON) {
        return;
      }

      // Ensure we have a valid chatId before initializing
      if (!currentChatId) {
        console.warn('[Workbench] Skipping initialization - waiting for valid chatId');
        return;
      }

      let cleanedUp = false;

      const initWorkbench = async () => {
        try {
          const { workingDirectoryStore } = await import('~/lib/stores/workingDirectory');

          // If already initialized (e.g., by useChatHistory for imported projects), skip
          if (workingDirectoryStore.isPathInitialized()) {
            console.log('[Workbench] Working directory already initialized, skipping');
            setTerminalReady();
            return;
          }

          // Check if this chat has a linked project — resolve its directory from the registry
          const { projectId: projectIdAtom } = await import('~/lib/persistence');
          const linkedProjectId = projectIdAtom.get();

          if (linkedProjectId) {
            console.log('[Workbench] Chat is linked to project:', linkedProjectId);

            // Ask StorageService for the actual project directory
            const projectDir = await (window as any).electronAPI?.storage?.getProjectDir?.(linkedProjectId);

            if (projectDir) {
              console.log('[Workbench] Resolved project directory from registry:', projectDir);
              await initializeWorkingDirectory(currentChatId, projectDir);

              if (cleanedUp) return;

              setTerminalReady();
              return;
            }

            // Fallback: wait briefly for useChatHistory to initialize
            await new Promise(resolve => setTimeout(resolve, 300));

            if (workingDirectoryStore.isPathInitialized()) {
              console.log('[Workbench] Working directory initialized by useChatHistory');
              setTerminalReady();
              return;
            }
          }

          // No linked project — this is a brand-new chat, use default path
          console.log('[Workbench] Initializing default working directory for chat:', currentChatId);
          await initializeWorkingDirectory(currentChatId);

          if (cleanedUp) return;

          console.log('[Workbench] Working directory initialized successfully');
          setTerminalReady();
        } catch (error) {
          console.error('[Workbench] Failed to initialize working directory:', error);
          toast.error('Failed to initialize project directory');
        }
      };

      initWorkbench();

      return () => {
        cleanedUp = true;
      };
    }, [chatStarted, currentChatId]);

    // Initialize deployment when chat starts
    useEffect(() => {
      if (chatStarted && currentChatId) {
        const initializeProject = async () => {
          try {
            // 1. Check the projectId atom first — set reliably by useChatHistory
            const { projectId: projectIdAtom } = await import('~/lib/persistence');
            let existingProjectId = projectIdAtom.get() || null;

            // 2. Fallback: check localStorage
            if (!existingProjectId) {
              existingProjectId = localStorage.getItem(`project-for-chat-${currentChatId}`);
            }

            if (existingProjectId) {
              workbenchStore.initializeProjectDeployment(existingProjectId);
              return;
            }

            // 3. No project linked yet — only create for brand-new chats (not imported ones)
            if (typeof window !== 'undefined') {
              const { getSupabaseBrowserClient } = await import('~/lib/supabase/client');
              const supabase = getSupabaseBrowserClient();
              const { data: { session } } = await supabase.auth.getSession();

              if (session) {
                const { ProjectAPI } = await import('~/lib/api/projectApi');

                // Auto-create a project for this new chat
                // IMPORTANT: StorageService.createProject uses chat_id to determine
                // the directory as ~/rax-projects/{chatId} — same as saveChat
                const project = await ProjectAPI.createProject({
                  name: `Chat Project ${new Date().toLocaleDateString()}`,
                  description: 'Auto-created from chat',
                  framework: 'react',
                  chatId: currentChatId,
                });

                // Link project ↔ chat
                try {
                  const { ChatAPI } = await import('~/lib/api/chatApi');
                  await ChatAPI.linkProjectToChat(currentChatId!, project.id);
                } catch (linkError) {
                  console.warn('Could not link project to chat (non-critical):', linkError);
                }

                projectIdAtom.set(project.id);
                localStorage.setItem(`project-for-chat-${currentChatId}`, project.id);
                workbenchStore.initializeProjectDeployment(project.id);
              } else {
                console.warn('⚠️ Not authenticated - files will not persist');
                const tempId = `local-${Date.now()}`;
                workbenchStore.initializeProjectDeployment(tempId);
              }
            }
          } catch (error) {
            console.error('Failed to initialize project:', error);
            const tempId = `local-${Date.now()}`;
            workbenchStore.initializeProjectDeployment(tempId);
          }
        };

        initializeProject();
      }
    }, [chatStarted, currentChatId]);

    const onEditorChange = useCallback<OnEditorChange>((update) => {
      workbenchStore.setCurrentDocumentContent(update.content);
    }, []);

    const onEditorScroll = useCallback<OnEditorScroll>((position) => {
      workbenchStore.setCurrentDocumentScrollPosition(position);
    }, []);

    const onFileSelect = useCallback((filePath: string | undefined) => {
      workbenchStore.setSelectedFile(filePath);
    }, []);

    const onFileSave = useCallback(() => {
      workbenchStore
        .saveCurrentDocument()
        .then(() => {
          // Explicitly refresh all previews after a file save
          workbenchStore.refreshAllPreviews();
        })
        .catch(() => {
          toast.error('Failed to update file content');
        });
    }, []);

    const onFileReset = useCallback(() => {
      workbenchStore.resetCurrentDocument();
    }, []);

    const handleSelectFile = useCallback((filePath: string) => {
      workbenchStore.setSelectedFile(filePath);
      workbenchStore.currentView.set('diff');
    }, []);

    return (
      chatStarted && (
        <div className="h-full w-full pl-0 pr-2 lg:pr-4 pb-2">
          <div
            className={classNames(
              'h-full flex flex-col bg-rax-elements-background-depth-2 border border-rax-elements-borderColor shadow-sm rounded-3xl overflow-hidden',
            )}
          >
            <div className="relative flex-1 overflow-hidden">
              <View
                initial={{ x: '-100%' }}
                animate={{
                  x: selectedView === 'terminal' ? '0%' : '-100%'
                }}
              >
                <TerminalView onTerminalReady={() => setTerminalReady()} />
              </View>
              <View
                initial={{ x: '0%' }}
                animate={{
                  x: selectedView === 'terminal' ? '100%' : selectedView === 'code' ? '0%' : '-100%'
                }}
              >
                <EditorPanel
                  editorDocument={currentDocument}
                  isStreaming={isStreaming}
                  selectedFile={selectedFile}
                  files={files}
                  unsavedFiles={unsavedFiles}
                  fileHistory={fileHistory}
                  onFileSelect={onFileSelect}
                  onEditorScroll={onEditorScroll}
                  onEditorChange={onEditorChange}
                  onFileSave={onFileSave}
                  onFileReset={onFileReset}
                  exportChat={exportChat}
                  onMonacoReady={() => setMonacoReady()}
                />
              </View>
              <View
                initial={{ x: '100%' }}
                animate={{
                  x: selectedView === 'preview' ? '0%' : '100%'
                }}
              >
                <Preview setSelectedElement={setSelectedElement} />
              </View>
            </div>
          </div>
        </div>
      )
    );
  },
);

// View component for rendering content with motion transitions
interface ViewProps extends HTMLMotionProps<'div'> {
  children: JSX.Element;
}

const View = memo(({ children, ...props }: ViewProps) => {
  return (
    <motion.div className="absolute inset-0" transition={viewTransition} {...props}>
      {children}
    </motion.div>
  );
});
