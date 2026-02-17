import type { Message, JSONValue } from 'ai';
import { Fragment, useState, useEffect } from 'react';
import { classNames } from '~/utils/classNames';
import { AssistantMessage } from './AssistantMessage';
import { UserMessage } from './UserMessage';
import { useLocation } from '@remix-run/react';
import { chatId } from '~/lib/persistence/useChatHistory';
import { toast } from 'react-toastify';
import { forwardRef } from 'react';
import type { ForwardedRef } from 'react';
import type { ProviderInfo } from '~/types/model';
import { FileActivityIndicator } from './FileActivityIndicator';

interface MessagesProps {
  id?: string;
  className?: string;
  isStreaming?: boolean;
  messages?: Message[];
  append?: (message: Message) => void;
  chatMode?: 'discuss' | 'build';
  setChatMode?: (mode: 'discuss' | 'build') => void;
  model?: string;
  provider?: ProviderInfo;
  addToolResult: ({ toolCallId, result }: { toolCallId: string; result: any }) => void;
  chatData?: JSONValue[];
}

export const Messages = forwardRef<HTMLDivElement, MessagesProps>(
  (props: MessagesProps, ref: ForwardedRef<HTMLDivElement> | undefined) => {
    const { id, isStreaming = false, messages = [], chatData = [] } = props;
    const location = useLocation();
    const [showButtons, setShowButtons] = useState(false);

    // Extract progress annotations from chatData
    const progressAnnotations = chatData.filter(
      (x) => typeof x === 'object' && (x as any).type === 'progress'
    ) as any[];

    // Generate progress text based on current stage
    const getProgressText = (): string => {
      if (progressAnnotations.length === 0) return '';

      const lastProgress = progressAnnotations[progressAnnotations.length - 1];
      if (!lastProgress) return '';

      // Only show progress before AI starts generating the actual response
      if (lastProgress.label === 'response' && lastProgress.status === 'in-progress') {
        return ''; // AI is now generating, don't show progress anymore
      }

      // Map progress stages to inline status text
      if (lastProgress.label === 'summary' && lastProgress.status === 'in-progress') {
        return '\n\n<div class="rax-progress-text">Analyzing request...</div>\n\n';
      }
      if (lastProgress.label === 'context' && lastProgress.status === 'in-progress') {
        return '\n\n<div class="rax-progress-text">Determining files to read...</div>\n\n';
      }
      if (lastProgress.label === 'context' && lastProgress.status === 'complete') {
        return '\n\n<div class="rax-progress-text">Reading files...</div>\n\n';
      }

      return '';
    };

    const progressText = getProgressText();

    // Start 15-second timer when first message appears
    useEffect(() => {
      if (messages.length > 0 && !showButtons) {
        const timer = setTimeout(() => {
          setShowButtons(true);
        }, 15000); // 15 seconds

        return () => clearTimeout(timer);
      }
    }, [messages.length, showButtons]);

    const handleRewind = (messageId: string) => {
      const searchParams = new URLSearchParams(location.search);
      searchParams.set('rewindTo', messageId);
      window.location.search = searchParams.toString();
    };

    const handleFork = async (messageId: string) => {
      // TODO: Implement cloud-based fork chat functionality
      toast.info('Fork chat feature is being migrated to cloud storage');
    };

    // Find the index of the first message that contains a development plan
    const firstDevPlanIndex = messages.findIndex((msg) => 
      msg.role === 'assistant' && msg.content.includes('Development Plan')
    );

    return (
      <div id={id} className={props.className} ref={ref}>
        {/* Show file activity indicator when streaming and no artifacts are visible */}
        <FileActivityIndicator isStreaming={isStreaming} />
        
        {messages.length > 0
          ? messages.map((message, index) => {
              const { role, content, id: messageId, annotations, parts } = message;
              const isUserMessage = role === 'user';
              const isFirst = index === 0;
              const isHidden = annotations?.includes('hidden');
              const isBeforeDevPlan = firstDevPlanIndex !== -1 && index <= firstDevPlanIndex;
              const isLastMessage = index === messages.length - 1;
              const isLastAssistantMessage = !isUserMessage && isLastMessage;

              if (isHidden) {
                return <Fragment key={index} />;
              }

              // Inject progress text into content if this is the last message and streaming
              let displayContent = content;
              if (isLastAssistantMessage && isStreaming && progressText) {
                // Append progress text (works even when content is empty)
                displayContent = content + progressText;
              }
              
              // Skip rendering if this is an empty assistant message WITHOUT progress
              // But DO show if there's progress text (to show "Analyzing request..." etc)
              if (!isUserMessage && content.length === 0 && !progressText) {
                return <Fragment key={index} />;
              }

              return (
                <div
                  key={index}
                  className={classNames('flex gap-4 py-3 w-full rounded-lg min-w-0', {
                    'mt-4': !isFirst,
                  })}
                  style={{ overflow: 'visible' }}
                >
                  <div className="grid grid-col-1 w-full min-w-0" style={{ overflow: 'visible' }}>
                    {isUserMessage ? (
                      <UserMessage content={content} parts={parts} />
                    ) : (
                      <AssistantMessage
                        content={displayContent}
                        annotations={message.annotations}
                        messageId={messageId}
                        onRewind={showButtons && !isBeforeDevPlan ? handleRewind : undefined}
                        onFork={showButtons && !isBeforeDevPlan ? handleFork : undefined}
                        append={props.append}
                        chatMode={props.chatMode}
                        setChatMode={props.setChatMode}
                        model={props.model}
                        provider={props.provider}
                        parts={parts}
                        addToolResult={props.addToolResult}
                      />
                    )}
                  </div>
                </div>
              );
            })
          : null}
        {isStreaming && (
          <div className="text-center w-full  text-rax-elements-item-contentAccent i-svg-spinners:3-dots-fade text-4xl mt-4"></div>
        )}
      </div>
    );
  },
);
