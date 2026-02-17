import { useStore } from '@nanostores/react';
import { computed } from 'nanostores';
import type { ActionState } from '~/lib/runtime/action-runner';
import { workbenchStore } from '~/lib/stores/workbench';
import { classNames } from '~/utils/classNames';
import { WORK_DIR } from '~/utils/constants';
import { WatcherCard } from './WatcherCard';
import { Check, Loader2 } from 'lucide-react';
import { createHighlighter, type BundledLanguage, type BundledTheme, type HighlighterGeneric } from 'shiki';

const highlighterOptions = {
  langs: ['shell'],
  themes: ['dark-plus'],
};

const shellHighlighter: HighlighterGeneric<BundledLanguage, BundledTheme> =
  import.meta.hot?.data.shellHighlighter ?? (await createHighlighter(highlighterOptions));

if (import.meta.hot) {
  import.meta.hot.data.shellHighlighter = shellHighlighter;
}

interface ArtifactProps {
  artifactId: string;
}

export const Artifact = ({ artifactId }: ArtifactProps) => {
  const artifacts = useStore(workbenchStore.artifacts);
  const artifact = artifacts[artifactId];
  const watcherStatus = useStore(workbenchStore.watcherStatus);

  if (!artifact) {
    return null;
  }

  const allActions = useStore(
    computed(artifact.runner.actions, (actions) => {
      return Object.values(actions).filter((action) => {
        return action.type !== 'supabase' && !(action.type === 'shell' && action.content?.includes('supabase'));
      });
    }),
  );

  const allFinished = allActions.length > 0 && allActions.every(
    (action) =>
      action.status === 'complete' ||
      action.status === 'aborted' ||
      action.status === 'failed' ||
      (action.type === 'start' && action.status === 'running')
  );

  return (
    <div className="thinking-artifact w-full">
      <div className="thinking-header">
        <div className="thinking-header-content">
          <div className="thinking-icon">
            {allFinished ? (
              <Check className="w-4 h-4 text-rax-elements-icon-success" />
            ) : (
              <Loader2 className="w-4 h-4 text-rax-elements-loader-progress animate-spin" />
            )}
          </div>
          <span className="thinking-title">
            {allFinished
              ? `Processed ${allActions.length} step${allActions.length !== 1 ? 's' : ''}`
              : allActions.length === 0
                ? 'Loading...'
                : 'Processing steps...'}
          </span>
        </div>
      </div>

      <div className="thinking-content">
        <div className="thinking-steps">
          {allActions.map((action, index) => {
            const { status, type, content } = action;
            const isLast = index === allActions.length - 1;

            return (
              <div key={`${action.type}-${index}-${action.status}`} className="thinking-step">
                <div className="thinking-timeline">
                  <div className={classNames("thinking-dot", {
                    "thinking-dot-complete": status === 'complete',
                    "thinking-dot-running": status === 'running',
                    "thinking-dot-pending": status === 'pending',
                    "thinking-dot-failed": status === 'failed' || status === 'aborted',
                  })} />
                  {!isLast && <div className="thinking-line" />}
                </div>

                <div className="thinking-step-content">
                  <div className="thinking-step-text">
                    {type === 'file' && (
                      <div className="thinking-file-action">
                        <span className="text-rax-elements-textTertiary text-sm">Write file</span>
                        <code
                          className="thinking-filename"
                          onClick={() => openArtifactInWorkbench(action.filePath)}
                        >
                          {action.filePath}
                        </code>
                      </div>
                    )}
                    
                    {type === 'shell' && (
                      <div className="thinking-shell-action">
                        <span className="text-rax-elements-textSecondary text-sm">Run command in Terminal</span>
                      </div>
                    )}
                    
                    {type === 'start' && (
                      <div
                        onClick={(e) => {
                          e.preventDefault();
                          workbenchStore.currentView.set('preview');
                        }}
                        className="thinking-start-action"
                      >
                        <span className="text-rax-elements-textSecondary text-sm">Start Application</span>
                      </div>
                    )}
                  </div>

                  {(type === 'shell' || type === 'start') && content && (
                    <div className="thinking-code-block">
                      <div
                        className="text-xs"
                        dangerouslySetInnerHTML={{
                          __html: shellHighlighter.codeToHtml(content, {
                            lang: 'shell',
                            theme: 'dark-plus',
                          }),
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        
        {watcherStatus && (
          <div className="mt-4">
            <WatcherCard status={watcherStatus} />
          </div>
        )}
      </div>
    </div>
  );
};

export function openArtifactInWorkbench(filePath: string) {
  if (workbenchStore.currentView.get() !== 'code') {
    workbenchStore.currentView.set('code');
  }
  workbenchStore.setSelectedFile(`${WORK_DIR}/${filePath}`);
}
