import { memo, Fragment } from 'react';
import { Markdown } from './Markdown';
import type { JSONValue } from 'ai';
import Popover from '~/components/ui/Popover';
import { workbenchStore } from '~/lib/stores/workbench';
import { WORK_DIR } from '~/utils/constants';
import WithTooltip from '~/components/ui/Tooltip';
import type { Message } from 'ai';
import type { ProviderInfo } from '~/types/model';
import type {
  TextUIPart,
  ReasoningUIPart,
  ToolInvocationUIPart,
  SourceUIPart,
  FileUIPart,
  StepStartUIPart,
} from '@ai-sdk/ui-utils';
import { ToolInvocations } from './ToolInvocations';
import type { ToolCallAnnotation } from '~/types/context';

interface AssistantMessageProps {
  content: string;
  annotations?: JSONValue[];
  messageId?: string;
  onRewind?: (messageId: string) => void;
  onFork?: (messageId: string) => void;
  append?: (message: Message) => void;
  chatMode?: 'discuss' | 'build';
  setChatMode?: (mode: 'discuss' | 'build') => void;
  model?: string;
  provider?: ProviderInfo;
  parts:
    | (TextUIPart | ReasoningUIPart | ToolInvocationUIPart | SourceUIPart | FileUIPart | StepStartUIPart)[]
    | undefined;
  addToolResult: ({ toolCallId, result }: { toolCallId: string; result: any }) => void;
}

function openArtifactInWorkbench(filePath: string) {
  filePath = normalizedFilePath(filePath);

  if (workbenchStore.currentView.get() !== 'code') {
    workbenchStore.currentView.set('code');
  }

  workbenchStore.setSelectedFile(`${WORK_DIR}/${filePath}`);
}

function normalizedFilePath(path: string) {
  let normalizedPath = path;

  if (normalizedPath.startsWith(WORK_DIR)) {
    normalizedPath = path.replace(WORK_DIR, '');
  }

  if (normalizedPath.startsWith('/')) {
    normalizedPath = normalizedPath.slice(1);
  }

  return normalizedPath;
}

export const AssistantMessage = memo(
  ({
    content,
    annotations,
    messageId,
    onRewind,
    onFork,
    append,
    chatMode,
    setChatMode,
    model,
    provider,
    parts,
    addToolResult,
  }: AssistantMessageProps) => {
    const filteredAnnotations = (annotations?.filter(
      (annotation: JSONValue) =>
        annotation && typeof annotation === 'object' && Object.keys(annotation).includes('type'),
    ) || []) as { type: string; value: any } & { [key: string]: any }[];

    let chatSummary: string | undefined = undefined;

    if (filteredAnnotations.find((annotation) => annotation.type === 'chatSummary')) {
      chatSummary = filteredAnnotations.find((annotation) => annotation.type === 'chatSummary')?.summary;
    }

    let codeContext: string[] | undefined = undefined;

    if (filteredAnnotations.find((annotation) => annotation.type === 'codeContext')) {
      codeContext = filteredAnnotations.find((annotation) => annotation.type === 'codeContext')?.files;
    }

    const usage: {
      completionTokens: number;
      promptTokens: number;
      totalTokens: number;
    } = filteredAnnotations.find((annotation) => annotation.type === 'usage')?.value;

    const toolInvocations = parts?.filter((part) => part.type === 'tool-invocation');
    const toolCallAnnotations = filteredAnnotations.filter(
      (annotation) => annotation.type === 'toolCall',
    ) as ToolCallAnnotation[];

    return (
      <div className="message-group ai-message group">
        {/* Message Header with Avatar */}
        <div className="message-group-title">
          <div className="message-header-content">
            {/* Avatar */}
            <div className="message-avatar">
              <div className="avatar-inner">
                <img 
                  src="/favicon.png" 
                  alt="Rax AI" 
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
            
            {/* Title and Role */}
            <div className="message-title-section">
              <span className="message-name">Rax</span>
              <div className="message-divider"></div>
              <span className="message-role">AI Assistant</span>
              <span className="message-timestamp hidden group-hover:block">
                {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            
            {/* Info and Actions */}
            {(codeContext || chatSummary || usage || onRewind || onFork) && (
              <div className="message-actions">
                {(codeContext || chatSummary) && (
                  <Popover side="right" align="start" trigger={<div className="i-ph:info" />}>
                    {chatSummary && (
                      <div className="max-w-chat">
                        <div className="summary max-h-96 flex flex-col">
                          <h2 className="border border-rax-elements-borderColor rounded-md p4">Summary</h2>
                          <div style={{ zoom: 0.7 }} className="overflow-y-auto m4">
                            <Markdown>{chatSummary}</Markdown>
                          </div>
                        </div>
                        {codeContext && (
                          <div className="code-context flex flex-col p4 border border-rax-elements-borderColor rounded-md">
                            <h2>Context</h2>
                            <div className="flex gap-4 mt-4 rax" style={{ zoom: 0.6 }}>
                              {codeContext.map((x) => {
                                const normalized = normalizedFilePath(x);
                                return (
                                  <Fragment key={normalized}>
                                    <code
                                      className="bg-rax-elements-artifacts-inlineCode-background text-rax-elements-artifacts-inlineCode-text px-1.5 py-1 rounded-md text-rax-elements-item-contentAccent hover:underline cursor-pointer"
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        openArtifactInWorkbench(normalized);
                                      }}
                                    >
                                      {normalized}
                                    </code>
                                  </Fragment>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </Popover>
                )}
                {(onRewind || onFork) && messageId && (
                  <>
                    {onRewind && (
                      <WithTooltip tooltip="Revert to this message">
                        <button
                          onClick={() => onRewind(messageId)}
                          className="message-action-btn i-ph:arrow-u-up-left"
                        />
                      </WithTooltip>
                    )}
                    {onFork && (
                      <WithTooltip tooltip="Fork chat from this message">
                        <button
                          onClick={() => onFork(messageId)}
                          className="message-action-btn i-ph:git-fork"
                        />
                      </WithTooltip>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        
        {/* Message Content */}
        <div className="message-group-content">
          <div className="message-content-wrapper">
            <div style={{ overflow: 'visible', overflowWrap: 'break-word', wordWrap: 'break-word', wordBreak: 'break-word' }}>
              <Markdown append={append} chatMode={chatMode} setChatMode={setChatMode} model={model} provider={provider} html>
                {content}
              </Markdown>
            </div>
            {toolInvocations && toolInvocations.length > 0 && (
              <ToolInvocations
                toolInvocations={toolInvocations}
                toolCallAnnotations={toolCallAnnotations}
                addToolResult={addToolResult}
              />
            )}
          </div>
        </div>
      </div>
    );
  },
);
