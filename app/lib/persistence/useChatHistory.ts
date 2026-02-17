import { useLoaderData, useNavigate, useSearchParams } from '@remix-run/react';
import { useState, useEffect, useCallback, useRef } from 'react';
import { atom } from 'nanostores';
import { generateId, type JSONValue, type Message } from 'ai';
import { toast } from 'react-toastify';
import { workbenchStore } from '~/lib/stores/workbench';
import { logStore } from '~/lib/stores/logs';
import type { FileMap } from '~/lib/stores/files';
import type { Snapshot } from './types';
import { webcontainer } from '~/lib/webcontainer';
import { detectProjectCommands, createCommandActionsString } from '~/utils/projectCommands';
import type { ContextAnnotation } from '~/types/context';
import { ChatAPI } from '~/lib/api/chatApi';

export interface IChatMetadata {
  gitBranch?: string;
  netlifySiteId?: string;
}

export interface ChatHistoryItem {
  id: string;
  urlId?: string;
  description?: string;
  messages: Message[];
  timestamp: string;
  metadata?: IChatMetadata;
}

export const chatId = atom<string | undefined>(undefined);
export const description = atom<string | undefined>(undefined);
export const chatMetadata = atom<IChatMetadata | undefined>(undefined);
export const projectId = atom<string | undefined>(undefined);

export function useChatHistory() {
  const navigate = useNavigate();
  const { id: mixedId } = useLoaderData<{ id?: string }>();
  const [searchParams] = useSearchParams();

  const [archivedMessages, setArchivedMessages] = useState<Message[]>([]);
  const [initialMessages, setInitialMessages] = useState<Message[]>([]);
  const [ready, setReady] = useState<boolean>(false);
  const [urlId, setUrlId] = useState<string | undefined>();
  const lastSavedMessageCount = useRef<number>(0);
  const isSavingRef = useRef<boolean>(false);

  useEffect(() => {
    // Optional: Check authentication but don't block
    const checkAuthAndLoadChat = async () => {
      const isAuthenticated = await ChatAPI.isAuthenticated();
      if (!isAuthenticated) {
        console.warn('Not authenticated - some features may be limited');
      }

      if (mixedId) {
        // Load chat from cloud
        ChatAPI.getChatById(mixedId)
          .then(async (chat) => {
            // Debug: Log the chat object structure
            console.log('[useChatHistory] Loaded chat:', {
              id: chat?.id,
              hasChat: !!chat,
              hasMessages: !!chat?.messages,
              messagesIsArray: Array.isArray(chat?.messages),
              messagesLength: chat?.messages?.length,
              hasProjectId: !!chat?.project_id,
              projectId: chat?.project_id
            });

            // Check if this is a valid chat (either has messages OR is an imported project)
            const hasMessages = chat && chat.messages && chat.messages.length > 0;
            // Detect imported project: has project_id, empty messages, and source_type indicates import
            const isImportedProject = chat && chat.messages && chat.messages.length === 0 && chat.project_id;

            console.log('[useChatHistory] Validation:', { hasMessages, isImportedProject, projectId: chat.project_id });

            if (hasMessages || isImportedProject) {
              // Set chat ID first so other components can use it
              chatId.set(chat.id);

              // Try to load files from S3 if there's an associated project
              let currentProjectId = chat.project_id; // Use project_id from chat directly

              // In Electron, project_id is always reliably stored in .rax/chat.json
              // For web, fall back to localStorage for backwards compatibility
              if (!currentProjectId && !(window as any).electronAPI) {
                currentProjectId = localStorage.getItem(`project-for-chat-${chat.id}`);
              }

              // Set the project ID atom so other components can use it BEFORE loading files
              if (currentProjectId) {
                projectId.set(currentProjectId);
              }

              // Check if we're rewinding
              const rewindId = searchParams.get('rewindTo');
              const isRewinding = !!rewindId;

              // For imported projects with local_path, initialize working directory and load files
              if (isImportedProject && currentProjectId) {
                try {
                  console.log(`🔍 Validating imported project: ${currentProjectId}`);
                  const { ProjectAPI } = await import('~/lib/api/projectApi');
                  const project = await ProjectAPI.getProject(currentProjectId);

                  // Validate project exists
                  if (!project) {
                    throw new Error('Project not found');
                  }

                  // Check if this is actually an imported project (has source_type indicating import)
                  const isActuallyImported = project.source_type === 'imported-local' || project.source_type === 'imported-github';

                  if (!isActuallyImported) {
                    // This is a regular project (created through chat), not an imported one
                    // Don't try to load from local_path
                    console.log('[useChatHistory] Project is not imported, skipping native file loading');
                    // NOTE: Don't throw - continue to process messages and set ready state
                    // Files will be loaded from S3 in the regular flow below (line 174)
                  } else {
                    // For imported projects, local_path is required
                    if (!project.local_path) {
                      throw new Error('Project is missing local_path - it may have been moved or deleted. Try re-importing the project.');
                    }

                    // Validate the local path exists (Electron only)
                    if ((window as any).electronAPI?.projectImport?.validatePath) {
                      const pathExists = await (window as any).electronAPI.projectImport.validatePath(project.local_path);
                      if (!pathExists) {
                        throw new Error(`Project directory not found: ${project.local_path}\n\nPlease re-import the project or update its location.`);
                      }
                    }

                    console.log(`📂 Loading imported project from: ${project.local_path}`);
                    toast.info('Loading project files...', { autoClose: 2000 });

                    // Set working directory to the imported project's path
                    const { initializeWorkingDirectory } = await import('~/lib/runtime/factory');
                    await initializeWorkingDirectory(chat.id, project.local_path);

                    // Signal that terminal is ready for imported projects
                    const { setTerminalReady } = await import('~/lib/stores/workbenchReady');
                    setTerminalReady();

                    console.log('✅ Imported project loaded successfully');
                    toast.success('Project files loaded', { autoClose: 2000 });
                  }
                } catch (error) {
                  console.error('Failed to validate/load imported project:', error);
                  const errorMessage = error instanceof Error ? error.message : 'Unknown error';
                  toast.error(`Failed to load project: ${errorMessage}`, { autoClose: 5000 });

                  // Still allow the chat to open, but show an error state
                  // The workbench will show empty files
                }
              }

              // Load files from S3 if we have a project ID (skip during rewind — files will be replayed)
              if (hasMessages && currentProjectId && !currentProjectId.startsWith('local-') && !isRewinding) {
                try {
                  await workbenchStore.loadFilesFromCloud(currentProjectId);
                } catch (error) {
                  console.warn('Could not load files from S3, using snapshot instead:', error);
                }
              }

              // Calculate message slice point (only for chats with messages)
              if (hasMessages) {
                const endingIdx = rewindId
                  ? chat.messages.findIndex((m) => m.id === rewindId) + 1
                  : chat.messages.length;

                const filteredMessages = chat.messages.slice(0, endingIdx);

                setInitialMessages(filteredMessages);

                // If rewinding, persist the truncated messages back to the server
                // so the rewind is permanent (user doesn't lose the rewind on refresh)
                if (isRewinding && endingIdx < chat.messages.length) {
                  try {
                    console.log(`[Rewind] Persisting rewind: keeping ${endingIdx} of ${chat.messages.length} messages`);
                    await ChatAPI.updateChat(
                      chat.id,
                      filteredMessages,
                      chat.title || undefined,
                      typeof chat.metadata === 'string' ? JSON.parse(chat.metadata) : chat.metadata,
                    );

                    // Clean up the rewindTo param from URL so refresh doesn't re-rewind
                    const url = new URL(window.location.href);
                    url.searchParams.delete('rewindTo');
                    window.history.replaceState({}, '', url.toString());

                    console.log('[Rewind] Rewind persisted successfully');
                  } catch (error) {
                    console.error('[Rewind] Failed to persist rewind:', error);
                    // Continue anyway — messages are already sliced in memory
                  }

                  // Track the truncated count so subsequent saves work correctly
                  lastSavedMessageCount.current = filteredMessages.length;
                } else {
                  // Track loaded messages to prevent immediate redundant save
                  lastSavedMessageCount.current = chat.messages.length;
                }
              } else {
                // Imported project with no messages yet
                setInitialMessages([]);
                lastSavedMessageCount.current = 0;
              }

              setUrlId(chat.id);
              description.set(chat.title || undefined);
              chatId.set(chat.id);

              // Parse metadata if it's a string
              const parsedMetadata = typeof chat.metadata === 'string'
                ? JSON.parse(chat.metadata)
                : chat.metadata;
              chatMetadata.set(parsedMetadata as IChatMetadata);
            } else {
              // Only navigate away if chat is truly invalid (not found or corrupted)
              console.error('[useChatHistory] Invalid chat detected - redirecting to home', {
                chat,
                hasMessages,
                isImportedProject
              });
              navigate('/', { replace: true });
            }

            setReady(true);
          })
          .catch((error) => {
            console.error(error);
            logStore.logError('Failed to load chat from cloud', error);
            toast.error('Failed to load chat: ' + error.message);
            navigate('/', { replace: true });
          });
      } else {
        // New chat
        setReady(true);
      }
    };

    checkAuthAndLoadChat();
  }, [mixedId, navigate, searchParams]);

  const takeSnapshot = useCallback(
    (chatIdx: string, files: FileMap, _chatId?: string | undefined, chatSummary?: string) => {
      const snapshot: Snapshot = {
        chatIndex: chatIdx,
        files,
        summary: chatSummary,
      };

      // Update metadata in memory only - will be saved with the next chat save
      const currentMetadata = chatMetadata.get() || {};
      const updatedMetadata = {
        ...currentMetadata,
        snapshot,
      };
      chatMetadata.set(updatedMetadata);
    },
    [],
  );

  const restoreSnapshot = useCallback(async (id: string, snapshot?: Snapshot) => {
    const validSnapshot = snapshot || { chatIndex: '', files: {} };

    if (!validSnapshot?.files) {
      return;
    }

    const container = await webcontainer;

    if (container) {
      // WebContainer mode — write directly to virtual filesystem
      for (const [key, value] of Object.entries(validSnapshot.files)) {
        let resolvedKey = key;
        if (resolvedKey.startsWith(container.workdir)) {
          resolvedKey = resolvedKey.replace(container.workdir, '');
        }

        if (value?.type === 'folder') {
          await container.fs.mkdir(resolvedKey, { recursive: true });
        }
      }
      for (const [key, value] of Object.entries(validSnapshot.files)) {
        if (value?.type === 'file') {
          let resolvedKey = key;
          if (resolvedKey.startsWith(container.workdir)) {
            resolvedKey = resolvedKey.replace(container.workdir, '');
          }

          await container.fs.writeFile(resolvedKey, value.content, { encoding: value.isBinary ? undefined : 'utf8' });
        }
      }
    } else {
      // Native/Electron mode — update the files store directly
      // The files store uses virtual paths (/home/project/...) which matches snapshot keys
      workbenchStore.files.set(validSnapshot.files as any);
    }
  }, []);

  const storeMessageHistory = useCallback(async (messages: Message[]) => {
    if (messages.length === 0) {
      return;
    }

    const { firstArtifact } = workbenchStore;
    messages = messages.filter((m) => !m.annotations?.includes('no-store'));

    let _urlId = urlId;

    // Only use firstArtifact.id as fallback if we don't have a chatId yet
    // This prevents template artifacts from overwriting the real chat ID
    if (!urlId && firstArtifact?.id && !chatId.get()) {
      _urlId = firstArtifact.id;
      navigateChat(_urlId);
      setUrlId(_urlId);
    }

    let chatSummary: string | undefined = undefined;
    const lastMessage = messages[messages.length - 1];

    if (lastMessage.role === 'assistant') {
      const annotations = lastMessage.annotations as JSONValue[];
      const filteredAnnotations = (annotations?.filter(
        (annotation: JSONValue) =>
          annotation && typeof annotation === 'object' && Object.keys(annotation).includes('type'),
      ) || []) as { type: string; value: any } & { [key: string]: any }[];

      if (filteredAnnotations.find((annotation) => annotation.type === 'chatSummary')) {
        chatSummary = filteredAnnotations.find((annotation) => annotation.type === 'chatSummary')?.summary;
      }
    }

    takeSnapshot(messages[messages.length - 1].id, workbenchStore.files.get(), _urlId, chatSummary);

    if (!description.get() && firstArtifact?.title) {
      description.set(firstArtifact?.title);
    }

    const allMessages = [...archivedMessages, ...messages];
    const currentMessageCount = allMessages.length;

    // Skip if already saving or no new messages
    if (isSavingRef.current || currentMessageCount === lastSavedMessageCount.current) {
      return;
    }

    let finalChatId = chatId.get();

    // Create new chat if this is the first message
    // Pass the current chatId if it exists (e.g., from imported projects) to preserve project_id
    if (initialMessages.length === 0 && !finalChatId) {
      try {
        isSavingRef.current = true;
        // Pass urlId (chat ID from URL) to preserve project link for imported projects
        const newChat = await ChatAPI.createChat(
          allMessages,
          description.get() || undefined,
          chatMetadata.get(),
          urlId || undefined
        );
        finalChatId = newChat.id;
        chatId.set(finalChatId);
        lastSavedMessageCount.current = currentMessageCount;

        if (!urlId) {
          navigateChat(finalChatId);
        }
      } catch (error: any) {
        console.error('Failed to create chat:', error);
        toast.error('Failed to create chat: ' + error.message);
      } finally {
        isSavingRef.current = false;
      }
      return;
    }

    if (!finalChatId) {
      console.error('Cannot save messages, chat ID is not set.');
      toast.error('Failed to save chat messages: Chat ID missing.');
      return;
    }

    try {
      isSavingRef.current = true;
      await ChatAPI.updateChat(
        finalChatId,
        allMessages,
        description.get() || undefined,
        chatMetadata.get(),
      );
      lastSavedMessageCount.current = currentMessageCount;
      console.log('Chat saved to cloud successfully');
    } catch (error: any) {
      console.error('Failed to save chat to cloud:', error);
      toast.error('Failed to save chat: ' + error.message);
    } finally {
      isSavingRef.current = false;
    }
  }, [archivedMessages, urlId, initialMessages, takeSnapshot]);

  return {
    ready: !mixedId || ready,
    initialMessages,
    updateChatMestaData: async (metadata: IChatMetadata) => {
      const id = chatId.get();

      if (!id) {
        return;
      }

      try {
        await ChatAPI.updateChat(id, undefined, undefined, metadata);
        chatMetadata.set(metadata);
      } catch (error) {
        toast.error('Failed to update chat metadata');
        console.error(error);
      }
    },
    storeMessageHistory,
    duplicateCurrentChat: async (listItemId: string) => {
      if (!mixedId && !listItemId) {
        return;
      }

      try {
        const sourceId = mixedId || listItemId;
        const sourceChat = await ChatAPI.getChatById(sourceId);

        if (!sourceChat) {
          throw new Error('Source chat not found');
        }

        const newChat = await ChatAPI.createChat(
          sourceChat.messages,
          `${sourceChat.title || 'Untitled'} (Copy)`,
          sourceChat.metadata as IChatMetadata | undefined,
        );

        navigate(`/chat/${newChat.id}`);
        toast.success('Chat duplicated successfully');
      } catch (error) {
        toast.error('Failed to duplicate chat');
        console.log(error);
      }
    },
    importChat: async (description: string, messages: Message[], metadata?: IChatMetadata) => {
      try {
        const newChat = await ChatAPI.createChat(messages, description, metadata);
        window.location.href = `/chat/${newChat.id}`;
        toast.success('Chat imported successfully');
      } catch (error) {
        if (error instanceof Error) {
          toast.error('Failed to import chat: ' + error.message);
        } else {
          toast.error('Failed to import chat');
        }
      }
    },
    exportChat: async (id = urlId) => {
      if (!id) {
        return;
      }

      try {
        const chat = await ChatAPI.getChatById(id);

        if (!chat) {
          throw new Error('Chat not found');
        }

        const chatData = {
          messages: chat.messages,
          description: chat.title,
          exportDate: new Date().toISOString(),
        };

        const blob = new Blob([JSON.stringify(chatData, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `chat-${new Date().toISOString()}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch (error) {
        toast.error('Failed to export chat');
        console.error(error);
      }
    },
  };
}

function navigateChat(nextId: string) {
  /**
   * FIXME: Using the intended navigate function causes a rerender for <Chat /> that breaks the app.
   *
   * `navigate(`/chat/${nextId}`, { replace: true });`
   */
  const url = new URL(window.location.href);
  url.pathname = `/chat/${nextId}`;

  window.history.replaceState({}, '', url);
}
