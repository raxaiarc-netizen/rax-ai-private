import { useStore } from '@nanostores/react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { workbenchStore } from '~/lib/stores/workbench';

/**
 * FileActivityIndicator shows a visual indicator when files are being created/modified
 * even if the AI doesn't output proper artifact tags.
 */
export function FileActivityIndicator({ isStreaming }: { isStreaming: boolean }) {
  const artifacts = useStore(workbenchStore.artifacts);
  const [recentActivity, setRecentActivity] = useState<string[]>([]);
  const [showIndicator, setShowIndicator] = useState(false);

  useEffect(() => {
    if (!isStreaming) {
      // Clear recent activity when streaming stops
      const timeout = setTimeout(() => {
        setRecentActivity([]);
        setShowIndicator(false);
      }, 3000);
      return () => clearTimeout(timeout);
    }
  }, [isStreaming]);

  useEffect(() => {
    // Check if there are any actions being executed
    const hasActiveActions = Object.values(artifacts).some((artifact) => {
      const actions = Object.values(artifact.runner.actions.get());
      return actions.some((action) => action.status === 'running' || action.status === 'pending');
    });

    // Check if there are file actions
    const fileActions = Object.values(artifacts).flatMap((artifact) => {
      const actions = Object.values(artifact.runner.actions.get());
      return actions
        .filter((action) => action.type === 'file' && (action.status === 'running' || action.status === 'pending'))
        .map((action) => action.filePath || 'file');
    });

    if (fileActions.length > 0 && isStreaming) {
      setRecentActivity(fileActions);
      setShowIndicator(true);
    } else if (hasActiveActions && isStreaming) {
      setShowIndicator(true);
    } else {
      setShowIndicator(false);
    }
  }, [artifacts, isStreaming]);

  // Don't show if there are already visible artifacts with actions
  const hasVisibleArtifacts = Object.keys(artifacts).length > 0;

  if (!showIndicator || !isStreaming || hasVisibleArtifacts) {
    return null;
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        className="flex items-center gap-3 px-5 py-4 bg-rax-elements-artifacts-background border border-rax-elements-borderColor rounded-2xl w-full mb-4"
      >
        <Loader2 className="w-5 h-5 text-rax-elements-loader-progress animate-spin flex-shrink-0" />
        <div className="flex-1">
          <div className="text-rax-elements-textPrimary font-medium text-sm">
            {recentActivity.length > 0 ? 'Creating files...' : 'Generating code...'}
          </div>
          {recentActivity.length > 0 && recentActivity.length <= 3 && (
            <div className="flex flex-col gap-1 mt-2">
              {recentActivity.map((file, index) => (
                <div key={index} className="flex items-center gap-2 text-xs text-rax-elements-textSecondary">
                  <FileText className="w-3 h-3" />
                  <span className="truncate">{file}</span>
                </div>
              ))}
            </div>
          )}
          {recentActivity.length > 3 && (
            <div className="text-xs text-rax-elements-textSecondary mt-1">
              {recentActivity.length} files
            </div>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
