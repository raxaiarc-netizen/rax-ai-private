/*
 * @ts-nocheck
 * Preventing TS checks with files presented in the video for a better presentation.
 */
import { MODEL_REGEX, PROVIDER_REGEX } from '~/utils/constants';
import { Markdown } from './Markdown';
import { useStore } from '@nanostores/react';
import { profileStore } from '~/lib/stores/profile';
import { ComponentCard } from './ComponentCard';
import type {
  TextUIPart,
  ReasoningUIPart,
  ToolInvocationUIPart,
  SourceUIPart,
  FileUIPart,
  StepStartUIPart,
} from '@ai-sdk/ui-utils';

interface UserMessageProps {
  content: string | Array<{ type: string; text?: string; image?: string }>;
  parts:
    | (TextUIPart | ReasoningUIPart | ToolInvocationUIPart | SourceUIPart | FileUIPart | StepStartUIPart)[]
    | undefined;
}

export function UserMessage({ content, parts }: UserMessageProps) {
  const profile = useStore(profileStore);

  // Extract images from parts - look for file parts with image mime types
  const images =
    parts?.filter(
      (part): part is FileUIPart => part.type === 'file' && 'mimeType' in part && part.mimeType.startsWith('image/'),
    ) || [];

  if (Array.isArray(content)) {
    const textItem = content.find((item) => item.type === 'text');
    const textContent = stripMetadata(textItem?.text || '');

    return (
      <div className="message-group user-message group">
        {/* Message Header with Avatar */}
        <div className="message-group-title">
          <div className="message-header-content">
            {/* Avatar */}
            <div className="message-avatar">
              <div className="avatar-inner">
                {profile?.avatar ? (
                  <img
                    src={profile.avatar}
                    alt={profile?.username || 'User'}
                    loading="eager"
                    decoding="sync"
                  />
                ) : (
                  <div className="i-ph:user-fill text-white text-xl" />
                )}
              </div>
            </div>
            
            {/* Title and Role */}
            <div className="message-title-section">
              <span className="message-name">{profile?.username || 'You'}</span>
              <div className="message-divider"></div>
              <span className="message-role">User</span>
              <span className="message-timestamp hidden group-hover:block">
                {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          </div>
        </div>
        
        {/* Message Content */}
        <div className="message-group-content">
          <div className="message-content-wrapper">
            <div className="flex flex-col gap-4 bg-accent-500/10 backdrop-blur-sm p-3 py-3 w-auto rounded-lg">
              {textContent && <Markdown html>{textContent}</Markdown>}
              {images.map((item, index) => (
                <img
                  key={index}
                  src={`data:${item.mimeType};base64,${item.data}`}
                  alt={`Image ${index + 1}`}
                  className="max-w-full h-auto rounded-lg"
                  style={{ maxHeight: '512px', objectFit: 'contain' }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const textContent = stripMetadata(content);
  const componentData = extractComponentCard(content);

  return (
    <div className="message-group user-message group">
      {/* Message Header with Avatar */}
      <div className="message-group-title">
        <div className="message-header-content">
          {/* Avatar */}
          <div className="message-avatar">
            <div className="avatar-inner">
              {profile?.avatar ? (
                <img
                  src={profile.avatar}
                  alt={profile?.username || 'User'}
                  loading="eager"
                  decoding="sync"
                />
              ) : (
                <div className="i-ph:user-fill text-white text-xl" />
              )}
            </div>
          </div>
          
          {/* Title and Role */}
          <div className="message-title-section">
            <span className="message-name">{profile?.username || 'You'}</span>
            <div className="message-divider"></div>
            <span className="message-role">User</span>
            <span className="message-timestamp hidden group-hover:block">
              {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
        </div>
      </div>
      
      {/* Message Content */}
      <div className="message-group-content">
        <div className="message-content-wrapper">
          <div className="flex flex-col bg-accent-500/10 backdrop-blur-sm px-5 p-3.5 w-auto rounded-lg">
            <div className="flex gap-3.5 mb-4">
              {images.map((item, index) => (
                <div key={index} className="relative flex rounded-lg border border-rax-elements-borderColor overflow-hidden">
                  <div className="h-16 w-16 bg-transparent outline-none">
                    <img
                      src={`data:${item.mimeType};base64,${item.data}`}
                      alt={`Image ${index + 1}`}
                      className="h-full w-full rounded-lg"
                      style={{ objectFit: 'fill' }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <Markdown html>{textContent}</Markdown>
          </div>
          {componentData && (
            <div className="w-full flex justify-start">
              <ComponentCard component={componentData} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function stripMetadata(content: string) {
  const artifactRegex = /<raxArtifact\s+[^>]*>[\s\S]*?<\/raxArtifact>/gm;
  const componentCardRegex = /<component_library_card[\s\S]*?<\/component_library_card>/gm;
  return content
    .replace(MODEL_REGEX, '')
    .replace(PROVIDER_REGEX, '')
    .replace(artifactRegex, '')
    .replace(componentCardRegex, '');
}

function extractComponentCard(content: string) {
  const componentCardRegex = /<component_library_card\s+code="([^"]+)"\s+name="([^"]+)"\s+creator="([^"]+)">\s*<html_code>([\s\S]*?)<\/html_code>\s*<css_code>([\s\S]*?)<\/css_code>\s*<is_embedded_css>([\s\S]*?)<\/is_embedded_css>(?:\s*<js_code>([\s\S]*?)<\/js_code>)?(?:\s*<use_tailwind>([\s\S]*?)<\/use_tailwind>)?(?:\s*<uses_react>([\s\S]*?)<\/uses_react>)?(?:\s*<uses_framer>([\s\S]*?)<\/uses_framer>)?(?:\s*<uses_html5>([\s\S]*?)<\/uses_html5>)?\s*<\/component_library_card>/;
  const match = content.match(componentCardRegex);
  
  if (match) {
    return {
      id: match[1],
      component_code: match[1],
      name: match[2],
      description: '',
      html_code: match[4]?.trim() || '',
      css_code: match[5]?.trim() || '',
      js_code: match[7]?.trim() || undefined,
      is_embedded_css: match[6]?.trim() === 'true',
      use_tailwind: match[8]?.trim() === 'true',
      uses_react: match[9]?.trim() === 'true',
      uses_framer: match[10]?.trim() === 'true',
      uses_html5: match[11]?.trim() === 'true',
      usage_count: 0,
      upvotes: 0,
      downvotes: 0,
      creator: {
        id: '',
        username: match[3],
        avatar: null,
      },
    };
  }
  
  return null;
}
