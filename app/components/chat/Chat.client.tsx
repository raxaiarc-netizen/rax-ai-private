/**
 * Chat Client Component
 * 
 * Main chat interface for the application
 */

import { useStore } from '@nanostores/react';
import type { Message } from 'ai';
import { generateId } from 'ai';
import { useChat } from '@ai-sdk/react';
import { useAnimate } from 'framer-motion';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { cssTransition, toast, ToastContainer } from 'react-toastify';
import { useMessageParser, usePromptEnhancer, useShortcuts, useMessageValidation } from '~/lib/hooks';
import { useErrorMonitor } from '~/lib/hooks/useErrorMonitor';
import { chatId as chatIdAtom, description, projectId as projectIdAtom, useChatHistory } from '~/lib/persistence';
import { chatStore } from '~/lib/stores/chat';
import { workbenchStore } from '~/lib/stores/workbench';
import { DEFAULT_MODEL, DEFAULT_PROVIDER, PROMPT_COOKIE_KEY, PROVIDER_LIST } from '~/utils/constants';
import { cubicEasingFn } from '~/utils/easings';
import { createScopedLogger, renderLogger } from '~/utils/logger';
import { BaseChat } from './BaseChat';
import Cookies from 'js-cookie';
import { debounce } from '~/utils/debounce';
import { useSettings } from '~/lib/hooks/useSettings';
import type { ProviderInfo } from '~/types/model';
import { useSearchParams } from '@remix-run/react';
import { getTemplates, selectStarterTemplate } from '~/utils/selectStarterTemplate';
import { logStore } from '~/lib/stores/logs';
import { streamingState } from '~/lib/stores/streaming';
import { filesToArtifacts } from '~/utils/fileUtils';
import { supabaseConnection } from '~/lib/stores/supabase';
import { defaultDesignScheme, type DesignScheme } from '~/types/design-scheme';
import type { ElementInfo } from '~/components/workbench/Inspector';
import type { TextUIPart, FileUIPart, Attachment } from '@ai-sdk/ui-utils';
import { useMCPStore } from '~/lib/stores/mcp';
import type { LlmErrorAlertType } from '~/types/actions';
import { AuthDialog } from '~/components/auth/AuthDialog';
import { getSupabaseBrowserClient } from '~/lib/supabase/client';
import { setAppendMessageFunction, clearAppendMessageFunction } from '~/lib/stores/chatActions';
import {
  lastCompleteMessageInfoStore,
  chatSyncState,
  getLastCompletePart,
} from '~/lib/persistence/messagePartTracking';
import { startChatSyncWorker } from '~/lib/persistence/chatSyncWorker';
import { getFileUpdateCounter } from '~/lib/persistence/fileUpdateCounter';
import { waitForWorkbenchReady, showFullScreenLoading, setLLMStarted } from '~/lib/stores/workbenchReady';


const toastAnimation = cssTransition({
  enter: 'animated fadeInRight',
  exit: 'animated fadeOutRight',
});

const logger = createScopedLogger('Chat');

export function Chat() {
  renderLogger.trace('Chat');

  const { ready, initialMessages, storeMessageHistory, importChat, exportChat } = useChatHistory();
  const title = useStore(description);

  useEffect(() => {
    workbenchStore.setReloadedMessages(initialMessages.map((m) => m.id));
  }, [initialMessages]);

  return (
    <>
      {ready && (
        <ChatImpl
          description={title}
          initialMessages={initialMessages}
          exportChat={exportChat}
          storeMessageHistory={storeMessageHistory}
          importChat={importChat}
        />
      )}
      <ToastContainer
        closeButton={({ closeToast }) => {
          return (
            <button className="Toastify__close-button" onClick={closeToast}>
              <div className="i-ph:x" />
            </button>
          );
        }}
        icon={({ type }) => {
          switch (type) {
            case 'success': {
              return <div className="i-ph:check-bold" />;
            }
            case 'error': {
              return <div className="i-ph:warning-circle-bold" />;
            }
          }
          return undefined;
        }}
        position="bottom-right"
        pauseOnFocusLoss
        transition={toastAnimation}
        autoClose={3000}
      />
    </>
  );
}

interface ChatProps {
  initialMessages: Message[];
  storeMessageHistory: (messages: Message[]) => Promise<void>;
  importChat: (description: string, messages: Message[]) => Promise<void>;
  exportChat: () => void;
  description?: string;
}

export const ChatImpl = memo(
  ({ description, initialMessages, storeMessageHistory, importChat, exportChat }: ChatProps) => {
    useShortcuts();

    // ============================================================================
    // State & Refs
    // ============================================================================

    const textareaRef = useRef<HTMLTextAreaElement>(null);
    // For imported projects with no messages, we still want to show the workbench
    const currentProjectId = useStore(projectIdAtom);
    const hasImportedProject = currentProjectId && initialMessages.length === 0;

    // Initialize chatStarted - for imported projects, we need to wait for projectId to be set
    const [chatStarted, setChatStarted] = useState(() => {
      // If there are messages, always start
      if (initialMessages.length > 0) return true;

      // If there's already a projectId, it's an imported project
      if (currentProjectId) return true;

      // Otherwise, wait for projectId to be set (via useEffect below)
      return false;
    });

    const [attachments, setAttachments] = useState<{
      files: File[];
      images: string[];
    }>({ files: [], images: [] });

    // Update chatStarted and showWorkbench when projectId is loaded (for imported projects)
    // This handles the case where projectId is set after initial render
    useEffect(() => {
      if (currentProjectId && initialMessages.length === 0) {
        console.log('[Chat] Imported project detected, projectId:', currentProjectId);

        // CRITICAL: ALWAYS set chatStore.started for imported projects
        // Even if local chatStarted state is already true, we need to ensure chatStore is updated
        // because the Header component reads from chatStore.started, not local state
        const currentChatStoreStarted = chatStore.get().started;
        if (!currentChatStoreStarted) {
          console.log('[Chat] Setting chatStore.started=true for imported project');
          chatStore.setKey('started', true);
        }

        if (!chatStarted) {
          console.log('[Chat] Setting chatStarted=true for imported project');
          setChatStarted(true);
        }

        // CRITICAL: Set showWorkbench for imported projects
        // Normally this is set by artifact parsing, but imported projects have no messages
        // This enables the workbench UI, buttons (Preview/Code/Terminal), and file tree
        const currentShowWorkbench = workbenchStore.showWorkbench.get();
        if (!currentShowWorkbench) {
          console.log('[Chat] Setting showWorkbench=true for imported project');
          workbenchStore.showWorkbench.set(true);
          // Also set default view to 'code' for imported projects
          workbenchStore.currentView.set('code');
          console.log('[Chat] Workbench is now visible');
        } else {
          console.log('[Chat] Workbench already visible');
        }
      }
    }, [currentProjectId, initialMessages.length, chatStarted]);
    const [searchParams, setSearchParams] = useSearchParams();
    const [templateLoading, setTemplateLoading] = useState(false);
    const files = useStore(workbenchStore.files);
    const [designScheme, setDesignScheme] = useState<DesignScheme>(defaultDesignScheme);
    const chatId = useStore(chatIdAtom);
    const actionAlert = useStore(workbenchStore.alert);
    const deployAlert = useStore(workbenchStore.deployAlert);
    const watcherAlert = useStore(workbenchStore.watcherAlert);
    const supabaseConn = useStore(supabaseConnection);
    const selectedProject = supabaseConn.stats?.projects?.find(
      (project) => project.id === supabaseConn.selectedProjectId,
    );
    const supabaseAlert = useStore(workbenchStore.supabaseAlert);
    const { activeProviders, promptId, autoSelectTemplate, contextOptimizationEnabled } = useSettings();
    const [llmErrorAlert, setLlmErrorAlert] = useState<LlmErrorAlertType | undefined>(undefined);
    const [authToken, setAuthToken] = useState<string | null>(null);
    const [selectedApi] = useState<'claude'>('claude');
    const [model, setModel] = useState(DEFAULT_MODEL);
    const [provider, setProvider] = useState(() => {
      const anthropicProvider = PROVIDER_LIST.find((p) => p.name === 'Anthropic');
      return (anthropicProvider || DEFAULT_PROVIDER) as ProviderInfo;
    });
    const { showChat } = useStore(chatStore);
    const [animationScope, animate] = useAnimate();
    const [apiKeys, setApiKeys] = useState<Record<string, string>>({});
    const [chatMode, setChatMode] = useState<'discuss' | 'build'>('build');
    const [selectedElement, setSelectedElement] = useState<ElementInfo | null>(null);
    const [selectedComponent, setSelectedComponent] = useState<any>(null);
    const mcpSettings = useMCPStore((state) => state.settings);
    const currentChatId = useStore(chatIdAtom);
    const [showAuthDialog, setShowAuthDialog] = useState(false);
    const [pendingMessage, setPendingMessage] = useState<{ event: React.UIEvent; messageInput?: string } | null>(
      null,
    );
    const llmHasStarted = useRef(false);


    // ============================================================================
    // useChat Hook
    // ============================================================================

    const {
      messages,
      isLoading,
      input,
      handleInputChange,
      setInput,
      stop,
      append,
      setMessages,
      reload,
      error,
      data: chatData,
      setData,
      addToolResult,
    } = useChat({
      api: '/api/chat',
      headers: (() => {
        const headers: Record<string, string> = {};
        if (authToken) {
          headers['Authorization'] = `Bearer ${authToken}`;
        }
        return headers;
      })(),
      body: {
        apiKeys,
        files,
        promptId,
        contextOptimization: contextOptimizationEnabled,
        chatMode,
        designScheme,
        supabase: {
          isConnected: supabaseConn.isConnected,
          hasSelectedProject: !!selectedProject,
          credentials: {
            supabaseUrl: supabaseConn?.credentials?.supabaseUrl,
            anonKey: supabaseConn?.credentials?.anonKey,
          },
        },
        maxLLMSteps: mcpSettings.maxLLMSteps,
        sessionId: currentChatId, // NEW: Pass session ID
      },
      sendExtraMessageFields: true,
      onError: (e) => {
        setTemplateLoading(false);
        llmHasStarted.current = false;
        handleError(e, 'chat');
      },
      onResponse: (response) => {
        // Called when LLM starts responding (first token received)
        if (!llmHasStarted.current) {
          llmHasStarted.current = true;
          setLLMStarted();
          console.log('🤖 LLM response started');
        }
      },
      onFinish: (message, response) => {
        llmHasStarted.current = false;
        const usage = response.usage;
        setData(undefined);

        if (usage) {
          console.log('Token usage:', usage);
          logStore.logProvider('Chat response completed', {
            component: 'Chat',
            action: 'response',
            model,
            provider: provider.name,
            usage,
            messageLength: message.content.length,
          });
        }

        logger.debug('Finished streaming');

        // Save complete messages
        setMessages((currentMessages) => {
          const updatedMessages = currentMessages.map((msg) => (msg.id === message.id ? message : msg));

          storeMessageHistory(updatedMessages).catch((error) => {
            console.error('[onFinish] Failed to save chat:', error);
            toast.error(`Failed to save chat: ${error.message}`);
          });

          return updatedMessages;
        });
      },
      initialMessages,
      initialInput: Cookies.get(PROMPT_COOKIE_KEY) || '',
    });

    // ============================================================================
    // Error Handler
    // ============================================================================

    const handleError = useCallback(
      (error: any, context: 'chat' | 'template' | 'llmcall' = 'chat') => {
        logger.error(`${context} request failed`, error);

        stop();
        setTemplateLoading(false);

        // Map to UI alert type
        let errorType: LlmErrorAlertType['errorType'] = 'unknown';
        let title = 'Request Failed';
        let userMessage = error?.message || 'An unexpected error occurred';

        // Classify error based on message content
        if (error?.message?.includes('API key') || error?.message?.includes('unauthorized')) {
          errorType = 'authentication';
          title = 'Authentication Error';
        } else if (error?.message?.includes('rate limit') || error?.message?.includes('429')) {
          errorType = 'rate_limit';
          title = 'Rate Limit Exceeded';
        } else if (error?.message?.includes('quota') || error?.message?.includes('402')) {
          errorType = 'quota';
          title = 'Quota Exceeded';
        } else if (error?.message?.includes('network') || error?.message?.includes('timeout')) {
          errorType = 'network';
          title = 'Network Error';
        } else if (error?.message?.includes('500') || error?.message?.includes('server')) {
          errorType = 'network';
          title = 'Server Error';
        }

        logStore.logError(`${context} request failed`, error, {
          component: 'Chat',
          action: 'request',
          error: userMessage,
          context,
          errorType,
          provider: provider.name,
        });

        // Create API error alert
        setLlmErrorAlert({
          type: 'error',
          title,
          description: userMessage,
          provider: provider.name,
          errorType,
        });
        setData([]);
      },
      [provider.name, stop],
    );

    // ============================================================================
    // Send Message
    // ============================================================================

    const sendMessage = async (_event: React.UIEvent, messageInput?: string) => {
      const finalInput = messageInput || input;

      // Validate
      const { validateAndNotify } = useMessageValidation();
      if (!validateAndNotify(finalInput, attachments.files, attachments.images)) {
        return;
      }

      // Check auth
      const supabase = getSupabaseBrowserClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        setPendingMessage({ event: _event, messageInput });
        setShowAuthDialog(true);
        return;
      }

      const messageContent = messageInput || input;
      if (!messageContent?.trim()) {
        return;
      }

      if (isLoading) {
        abort();
        return;
      }

      // Proceed with normal send flow...
      let finalMessageContent = messageContent;

      // Add component library card if selected
      if (selectedComponent) {
        const componentCard = `<component_library_card code="${selectedComponent.component_code}" name="${selectedComponent.name}" creator="${selectedComponent.creator?.username || 'Unknown'}">
  <html_code>${selectedComponent.html_code}</html_code>
  <css_code>${selectedComponent.css_code || ''}</css_code>
  <is_embedded_css>${selectedComponent.is_embedded_css}</is_embedded_css>${
          selectedComponent.js_code
            ? `
  <js_code>${selectedComponent.js_code}</js_code>`
            : ''
        }${
          selectedComponent.use_tailwind
            ? `
  <use_tailwind>${selectedComponent.use_tailwind}</use_tailwind>`
            : ''
        }${
          selectedComponent.uses_react
            ? `
  <uses_react>${selectedComponent.uses_react}</uses_react>`
            : ''
        }${
          selectedComponent.uses_framer
            ? `
  <uses_framer>${selectedComponent.uses_framer}</uses_framer>`
            : ''
        }${
          selectedComponent.uses_html5
            ? `
  <uses_html5>${selectedComponent.uses_html5}</uses_html5>`
            : ''
        }
</component_library_card>`;
        finalMessageContent = messageContent + '\n\n' + componentCard;
        setSelectedComponent(null);
      }

      if (selectedElement) {
        const elementInfo = `<div class="__raxSelectedElement__" data-element='${JSON.stringify(
          selectedElement,
        )}'>${JSON.stringify(`${selectedElement.displayText}`)}</div>`;
        finalMessageContent = finalMessageContent + '\n' + elementInfo;
      }

      // Show full-screen loading for first message
      if (!chatStarted) {
        showFullScreenLoading();
      }

      runAnimation();

      // Wait for workbench to be ready before starting LLM response
      // This prevents LLM from creating files before Monaco/Terminal/WebContainer are initialized
      await waitForWorkbenchReady().catch((err) => {
        console.warn('Workbench readiness wait failed, proceeding anyway:', err);
      });

      // Handle first message with template
      if (!chatStarted) {
        setTemplateLoading(true);
        const templateResponse = await handleTemplateSelection(finalMessageContent);

        if (templateResponse) {
          const { assistantMessage } = templateResponse;

          const userMessageText = createMessageWithMetadata(finalMessageContent);
          const messageAttachments =
            attachments.files.length > 0 ? await filesToAttachments(attachments.files) : undefined;

          setMessages([
            {
              id: `${new Date().getTime()}`,
              role: 'user',
              content: userMessageText,
              parts: createMessageParts(userMessageText, attachments.images),
              experimental_attachments: messageAttachments,
            },
          ]);

          reload(messageAttachments ? { experimental_attachments: messageAttachments } : undefined);

          // Process template in background
          const installAction = `
<raxArtifact id="auto-install-${new Date().getTime()}" title="" type="bundled">
<raxAction type="shell">npm install && npm run dev</raxAction>
</raxArtifact>`;
          const modifiedAssistantMessage = assistantMessage + installAction;

          setTimeout(() => {
            const tempMessage: Message = {
              id: generateId(),
              role: 'assistant',
              content: modifiedAssistantMessage,
              createdAt: new Date(),
            };
            parseMessages([tempMessage], false);
          }, 500);

          setTemplateLoading(false);
          setInput('');
          Cookies.remove(PROMPT_COOKIE_KEY);
          setAttachments({ files: [], images: [] });
          resetEnhancer();
          textareaRef.current?.blur();

          return;
        }

        // Blank template flow
        const blankTemplateInstructions = `

---
IMPORTANT CONTEXT: Starting with a blank template.

Your task:
1. Start by saying: "I'll create [the application name/description]"
2. Create a brief development plan (2-3 bullet points maximum)
3. IMMEDIATELY implement the plan using <raxArtifact> and <raxAction> tags to create ALL necessary files
4. Include package.json with all required dependencies
5. Include shell commands to install dependencies and start the dev server
6. After completion, provide a brief summary (max 3 lines)

CRITICAL: You MUST use <raxArtifact> and <raxAction> tags for ALL code. NEVER show code in plain text.
---
`;

        const userMessageText = createMessageWithMetadata(finalMessageContent + blankTemplateInstructions);
        const messageAttachments =
          attachments.files.length > 0 ? await filesToAttachments(attachments.files) : undefined;

        setMessages([
          {
            id: `${new Date().getTime()}`,
            role: 'user',
            content: userMessageText,
            parts: createMessageParts(userMessageText, attachments.images),
            experimental_attachments: messageAttachments,
          },
        ]);

        // Workbench readiness is already waited for above, so proceed with reload
        reload(messageAttachments ? { experimental_attachments: messageAttachments } : undefined);
        setTemplateLoading(false);
        setInput('');
        Cookies.remove(PROMPT_COOKIE_KEY);
        setAttachments({ files: [], images: [] });
        resetEnhancer();
        textareaRef.current?.blur();

        return;
      }

      // Regular message flow
      if (error != null) {
        setMessages(messages.slice(0, -1));
      }

      const modifiedFiles = workbenchStore.getModifiedFiles();
      chatStore.setKey('aborted', false);

      if (modifiedFiles !== undefined) {
        const userUpdateArtifact = filesToArtifacts(modifiedFiles, `${Date.now()}`);
        const messageText = createMessageWithMetadata(`${userUpdateArtifact}${finalMessageContent}`);

        const attachmentOptions =
          attachments.files.length > 0
            ? { experimental_attachments: await filesToAttachments(attachments.files) }
            : undefined;

        // For regular messages after chat started, workbench is already ready
        // But wait anyway (will resolve immediately if hasBeenReadyOnce is true)
        await waitForWorkbenchReady().catch((err) => {
          console.warn('Workbench readiness wait failed, proceeding anyway:', err);
        });

        append(
          {
            role: 'user',
            content: messageText,
            parts: createMessageParts(messageText, attachments.images),
          },
          attachmentOptions,
        );

        workbenchStore.resetAllFileModifications();
      } else {
        const messageText = createMessageWithMetadata(finalMessageContent);

        const attachmentOptions =
          attachments.files.length > 0
            ? { experimental_attachments: await filesToAttachments(attachments.files) }
            : undefined;

        append(
          {
            role: 'user',
            content: messageText,
            parts: createMessageParts(messageText, attachments.images),
          },
          attachmentOptions,
        );
      }

      setInput('');
      Cookies.remove(PROMPT_COOKIE_KEY);
      setAttachments({ files: [], images: [] });
      resetEnhancer();
      textareaRef.current?.blur();
    };

    // ============================================================================
    // Helper Functions (retained from original)
    // ============================================================================

    const { enhancingPrompt, promptEnhanced, enhancePrompt, resetEnhancer } = usePromptEnhancer();
    const { parsedMessages, parseMessages } = useMessageParser();
    const { validateAndNotify } = useMessageValidation();

    const TEXTAREA_MAX_HEIGHT = chatStarted ? 400 : 200;

    const abort = () => {
      stop();
      chatStore.setKey('aborted', true);
      workbenchStore.abortAllActions();

      logStore.logProvider('Chat response aborted', {
        component: 'Chat',
        action: 'abort',
        model,
        provider: provider.name,
      });
    };

    const createMessageWithMetadata = (content: string): string => {
      return `[Model: ${model}]\n\n[Provider: ${provider.name}]\n\n${content}`;
    };

    const createMessageParts = (text: string, images: string[] = []): Array<TextUIPart | FileUIPart> => {
      const parts: Array<TextUIPart | FileUIPart> = [{ type: 'text', text }];

      images.forEach((imageData) => {
        const mimeType = imageData.split(';')[0].split(':')[1] || 'image/jpeg';
        parts.push({
          type: 'file',
          mimeType,
          data: imageData.replace(/^data:image\/[^;]+;base64,/, ''),
        });
      });

      return parts;
    };

    const filesToAttachments = async (files: File[]): Promise<Attachment[] | undefined> => {
      if (files.length === 0) return undefined;

      const attachments = await Promise.all(
        files.map(
          (file) =>
            new Promise<Attachment>((resolve) => {
              const reader = new FileReader();
              reader.onloadend = () => {
                resolve({
                  name: file.name,
                  contentType: file.type,
                  url: reader.result as string,
                });
              };
              reader.readAsDataURL(file);
            }),
        ),
      );

      return attachments;
    };

    const handleTemplateSelection = async (messageContent: string) => {
      if (!autoSelectTemplate) return null;

      try {
        const { template, title } = await selectStarterTemplate({
          message: messageContent,
          model,
          provider,
        });

        if (template === 'blank') return null;

        const templateResponse = await getTemplates(template, title);

        logStore.logProvider('Template imported successfully', {
          component: 'Chat',
          action: 'template_import',
          template,
          title,
        });

        return templateResponse;
      } catch (error: any) {
        console.error('Template selection failed:', error);

        logStore.logError('Template selection failed', error, {
          component: 'Chat',
          action: 'template_selection',
          model,
          provider: provider.name,
        });

        if (error.message.includes('rate limit')) {
          toast.warning('Rate limit exceeded. Skipping starter template\nContinuing with blank template');
        } else {
          toast.warning('Failed to import starter template\nContinuing with blank template');
        }
        return null;
      }
    };

    const runAnimation = async () => {
      if (chatStarted) return;

      await Promise.all([
        animate('#examples', { opacity: 0, display: 'none' }, { duration: 0.1 }),
        animate('#intro', { opacity: 0, flex: 1 }, { duration: 0.2, ease: cubicEasingFn }),
      ]);

      chatStore.setKey('started', true);
      setChatStarted(true);
    };

    // ============================================================================
    // Effects
    // ============================================================================

    // Set append function
    useEffect(() => {
      setAppendMessageFunction(append as any);
      return () => clearAppendMessageFunction();
    }, [append]);

    // Auto-fix errors
    useErrorMonitor({
      onErrorDetected: (fixPrompt) => {
        if (!isLoading) {
          logger.info('🔧 Auto-fix triggered');
          append({ role: 'user', content: fixPrompt });
        }
      },
      enabled: true,
    });

    // Handle URL prompt parameter
    useEffect(() => {
      const prompt = searchParams.get('prompt');
      if (prompt) {
        setSearchParams({});
        runAnimation();
        append({ role: 'user', content: createMessageWithMetadata(prompt) });
      }
    }, [model, provider, searchParams]);

    // Load files from cloud
    useEffect(() => {
      const loadFilesFromCloud = async () => {
        if (chatId && initialMessages.length > 0) {
          try {
            await workbenchStore.loadFilesFromCloud(chatId);
          } catch (error) {
            logger.error('Failed to load files from S3:', error);
          }
        }
      };
      loadFilesFromCloud();
    }, [chatId, initialMessages.length]);

    // Handle template loading from URL params (from template gallery)
    useEffect(() => {
      const handleTemplateFromUrl = async () => {
        const templateRepo = searchParams.get('template');
        const envData = searchParams.get('env');

        // Only load template if:
        // 1. Template and env params exist
        // 2. Chat hasn't started yet (no messages)
        // 3. Not already loading
        if (templateRepo && envData && !chatStarted && !templateLoading && messages.length === 0) {
          try {
            setTemplateLoading(true);
            
            logger.debug('Loading template from URL', { repo: templateRepo });

            // Decode env values
            const envValues = JSON.parse(atob(envData));
            const envKeys = Object.keys(envValues);

            logger.debug('Environment values decoded', { keys: envKeys });

            // Load template with env injection
            const { loadTemplateWithEnv, formatTemplateForChat } = await import('~/utils/selectStarterTemplate');
            const templateResult = await loadTemplateWithEnv(templateRepo, envValues);
            
            if (templateResult) {
              const { assistantMessage, userMessage } = await formatTemplateForChat(
                templateResult,
                templateRepo.split('/')[1] || 'Template'
              );

              // Build a comprehensive setup message for the AI
              const envConfigMessage = envKeys.length > 0 ? `

The following environment variables have been configured:
${envKeys.map(key => `- ${key}: ${key.includes('SECRET') || key.includes('KEY') || key.includes('PASSWORD') ? '[CONFIGURED]' : envValues[key]}`).join('\n')}

Please help me:
1. Review the .env file to ensure all variables are properly set
2. Explain what each environment variable is used for
3. Guide me through any additional setup steps needed
4. Show me how to verify the configuration is working
5. Suggest next steps to customize this application

Let's make sure everything is properly configured and working!` : '';

              // Run the animation (same as normal flow at line 385)
              const runAnimation = async () => {
                if (chatStarted) return;

                await Promise.all([
                  animate('#examples', { opacity: 0, display: 'none' }, { duration: 0.1 }),
                  animate('#intro', { opacity: 0, flex: 1 }, { duration: 0.2, ease: cubicEasingFn }),
                ]);

                chatStore.setKey('started', true);
                setChatStarted(true);
              };

              await runAnimation();

              // Set the user message with env config context
              const finalUserMessage = userMessage + envConfigMessage;
              const userMessageText = createMessageWithMetadata(finalUserMessage);
              const messageAttachments = undefined;
              
              setMessages([
                {
                  id: `${new Date().getTime()}`,
                  role: 'user',
                  content: userMessageText,
                  parts: createMessageParts(userMessageText, []),
                  experimental_attachments: messageAttachments,
                },
              ]);

              // Trigger reload to send the message through the AI
              reload(messageAttachments ? { experimental_attachments: messageAttachments } : undefined);

              // Process template files in background (after AI responds)
              const installAction = `
<raxArtifact id="auto-install-${new Date().getTime()}" title="" type="bundled">
<raxAction type="shell">npm install && npm run dev</raxAction>
</raxArtifact>`;
              const modifiedAssistantMessage = assistantMessage + installAction;

              setTimeout(() => {
                const tempMessage: Message = {
                  id: generateId(),
                  role: 'assistant',
                  content: modifiedAssistantMessage,
                  createdAt: new Date(),
                };
                parseMessages([tempMessage], false);
              }, 500);

              setTemplateLoading(false);
              setInput('');
              Cookies.remove(PROMPT_COOKIE_KEY);
              textareaRef.current?.blur();

              // Clear URL params
              setSearchParams({});

              logger.debug('Template loaded successfully from URL');
              toast.success(`Template loaded! Environment configured with ${envKeys.length} variable${envKeys.length !== 1 ? 's' : ''}.`);
            }
          } catch (error) {
            logger.error('Failed to load template from URL:', error);
            setTemplateLoading(false);
            toast.error('Failed to load template. Please try again.');
            
            // Clear URL params on error
            setSearchParams({});
          }
        }
      };

      handleTemplateFromUrl();
    }, [searchParams, chatStarted, templateLoading, messages.length, setSearchParams, setMessages, reload, animate, parseMessages, setInput, textareaRef]);

    // Parse messages
    useEffect(() => {
      parseMessages(messages, isLoading);

      const saveForChatId = async () => {
        if (messages.length > 0 && initialMessages.length === 0) {
          const lastMessage = messages[messages.length - 1];
          if (lastMessage.role === 'user') {
            try {
              await storeMessageHistory(messages);
            } catch (error) {
              console.error('[useEffect] Failed to create chat ID:', error);
            }
          }
        }
      };

      saveForChatId();
    }, [messages, isLoading, parseMessages, initialMessages.length, storeMessageHistory]);

    // Track message parts
    useEffect(() => {
      if (messages.length === 0) return;

      const streamStatus = isLoading ? 'streaming' : 'ready';
      const lastCompleteMessageInfo = getLastCompletePart(messages, streamStatus);

      if (lastCompleteMessageInfo === null) return;

      const currentInfo = lastCompleteMessageInfoStore.get();

      if (
        currentInfo === null ||
        lastCompleteMessageInfo.messageIndex !== currentInfo.messageIndex ||
        lastCompleteMessageInfo.partIndex !== currentInfo.partIndex
      ) {
        lastCompleteMessageInfoStore.set({
          messageIndex: lastCompleteMessageInfo.messageIndex,
          partIndex: lastCompleteMessageInfo.partIndex,
          allMessages: messages,
          hasNextPart: lastCompleteMessageInfo.hasNextPart,
        });
      }
    }, [messages, isLoading]);

    // Start sync worker
    useEffect(() => {
      const currentChatId = chatIdAtom.get();
      if (!currentChatId || initialMessages.length === 0) return;

      const lastMessage = initialMessages[initialMessages.length - 1];
      const lastPartIndex = (lastMessage?.parts?.length || 1) - 1;

      chatSyncState.set({
        lastSync: 0,
        numFailures: 0,
        started: false,
        persistedMessageInfo: {
          messageIndex: initialMessages.length - 1,
          partIndex: lastPartIndex,
        },
        savedFileUpdateCounter: getFileUpdateCounter(),
      });

      startChatSyncWorker(currentChatId);
    }, [chatId, initialMessages]);

    // Before unload protection
    useEffect(() => {
      const beforeUnloadHandler = (e: BeforeUnloadEvent) => {
        const currentState = chatSyncState.get();
        const completeMessageInfo = lastCompleteMessageInfoStore.get();
        const fileCounter = getFileUpdateCounter();

        const isChatHistoryDirty =
          currentState.persistedMessageInfo !== null &&
          completeMessageInfo !== null &&
          (currentState.persistedMessageInfo.messageIndex !== completeMessageInfo.messageIndex ||
            currentState.persistedMessageInfo.partIndex !== completeMessageInfo.partIndex ||
            completeMessageInfo.hasNextPart);

        const isFileUpdateCounterDirty =
          currentState.savedFileUpdateCounter !== null && currentState.savedFileUpdateCounter !== fileCounter;

        if (isChatHistoryDirty || isFileUpdateCounterDirty) {
          e.preventDefault();
          e.returnValue = 'You have unsaved changes. Are you sure you want to leave?';
          return e.returnValue;
        }

        return undefined;
      };

      window.addEventListener('beforeunload', beforeUnloadHandler);
      return () => window.removeEventListener('beforeunload', beforeUnloadHandler);
    }, []);

    // Textarea resize
    useEffect(() => {
      const textarea = textareaRef.current;
      if (textarea) {
        textarea.style.height = 'auto';
        const scrollHeight = textarea.scrollHeight;
        textarea.style.height = `${Math.min(scrollHeight, TEXTAREA_MAX_HEIGHT)}px`;
        textarea.style.overflowY = scrollHeight > TEXTAREA_MAX_HEIGHT ? 'auto' : 'hidden';
      }
    }, [input, textareaRef]);

    // Load API keys
    useEffect(() => {
      const storedApiKeys = Cookies.get('apiKeys');
      const keys: Record<string, string> = storedApiKeys ? JSON.parse(storedApiKeys) : {};
      setApiKeys(keys);
    }, []);

    // Auth token sync
    useEffect(() => {
      const supabase = getSupabaseBrowserClient();

      supabase.auth.getSession().then(({ data: { session } }) => {
        setAuthToken(session?.access_token || null);
      });

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        setAuthToken(session?.access_token || null);
      });

      return () => subscription.unsubscribe();
    }, []);

    useEffect(() => {
      // For imported projects with no messages, chatStore.started should still be true
      const hasImportedProject = projectIdAtom.get() && initialMessages.length === 0;
      chatStore.setKey('started', initialMessages.length > 0 || hasImportedProject);
    }, []);

    // ============================================================================
    // Handlers
    // ============================================================================

    const scrollTextArea = () => {
      const textarea = textareaRef.current;
      if (textarea) {
        textarea.scrollTop = textarea.scrollHeight;
      }
    };

    const clearApiErrorAlert = useCallback(() => {
      setLlmErrorAlert(undefined);
    }, []);

    const onTextareaChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      handleInputChange(event);
    };

    const debouncedCachePrompt = useCallback(
      debounce((event: React.ChangeEvent<HTMLTextAreaElement>) => {
        const trimmedValue = event.target.value.trim();
        Cookies.set(PROMPT_COOKIE_KEY, trimmedValue, { expires: 30 });
      }, 1000),
      [],
    );

    useEffect(() => {
      return () => debouncedCachePrompt.cancel();
    }, [debouncedCachePrompt]);

    const handleModelChange = (newModel: string) => {
      setModel(newModel);
      Cookies.set('selectedModel', newModel, { expires: 30 });
    };

    const handleProviderChange = (newProvider: ProviderInfo) => {
      setProvider(newProvider);
      Cookies.set('selectedProvider', newProvider.name, { expires: 30 });
    };

    // ============================================================================
    // Render
    // ============================================================================

    return (
      <>
        <BaseChat
          ref={animationScope}
          textareaRef={textareaRef}
          input={input}
          showChat={showChat}
          chatStarted={chatStarted}
          isStreaming={isLoading || templateLoading}
          onStreamingChange={(streaming) => {
            streamingState.set(streaming);
          }}
          enhancingPrompt={enhancingPrompt}
          promptEnhanced={promptEnhanced}
          sendMessage={sendMessage}
          model={model}
          setModel={handleModelChange}
          provider={provider}
          setProvider={handleProviderChange}
          providerList={activeProviders}
          selectedApi={selectedApi}
          handleInputChange={(e) => {
            onTextareaChange(e);
            debouncedCachePrompt(e);
          }}
          handleStop={abort}
          description={description}
          importChat={importChat}
          exportChat={exportChat}
          messages={messages.map((message, i) => {
            if (message.role === 'user') {
              return message;
            }
            return {
              ...message,
              content: parsedMessages[i] || '',
            };
          })}
          enhancePrompt={() => {
            enhancePrompt(
              input,
              (input) => {
                setInput(input);
                scrollTextArea();
              },
              model,
              provider,
              apiKeys,
            );
          }}
          uploadedFiles={attachments.files}
          setUploadedFiles={(files) => setAttachments({ ...attachments, files })}
          imageDataList={attachments.images}
          setImageDataList={(images) => setAttachments({ ...attachments, images })}
          actionAlert={actionAlert}
          clearAlert={() => workbenchStore.clearAlert()}
          supabaseAlert={supabaseAlert}
          clearSupabaseAlert={() => workbenchStore.clearSupabaseAlert()}
          deployAlert={deployAlert}
          clearDeployAlert={() => workbenchStore.clearDeployAlert()}
          watcherAlert={watcherAlert}
          clearWatcherAlert={() => workbenchStore.clearWatcherAlert()}
          llmErrorAlert={llmErrorAlert}
          clearLlmErrorAlert={clearApiErrorAlert}
          data={chatData}
          chatMode={chatMode}
          setChatMode={setChatMode}
          append={append}
          designScheme={designScheme}
          setDesignScheme={setDesignScheme}
          selectedElement={selectedElement}
          setSelectedElement={setSelectedElement}
          selectedComponent={selectedComponent}
          setSelectedComponent={setSelectedComponent}
          addToolResult={addToolResult}
        />
        <AuthDialog
          isOpen={showAuthDialog}
          onClose={() => {
            setShowAuthDialog(false);
            setPendingMessage(null);
          }}
          onSuccess={() => {
            if (pendingMessage) {
              const { event, messageInput } = pendingMessage;
              setPendingMessage(null);
              setTimeout(() => {
                sendMessage(event, messageInput);
              }, 100);
            }
          }}
        />
      </>
    );
  },
);
