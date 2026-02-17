/**
 * Watcher Alert Component
 * 
 * Shows notifications for watcher events (errors, completion, etc.)
 */

import { AnimatePresence, motion } from 'framer-motion';
import type { WatcherAlert } from '~/types/actions';
import { classNames } from '~/utils/classNames';

interface Props {
  alert: WatcherAlert;
  clearAlert: () => void;
  postMessage?: (message: string) => void;
}

export default function WatcherAlert({ alert, clearAlert, postMessage }: Props) {
  const { type, title, description, content, terminalOutput, canRetry } = alert;

  const getIcon = () => {
    switch (type) {
      case 'success':
        return 'i-ph:check-circle-duotone';
      case 'error':
        return 'i-ph:warning-duotone';
      case 'warning':
        return 'i-ph:warning-diamond-duotone';
      case 'info':
      default:
        return 'i-ph:info-duotone';
    }
  };

  const getColor = () => {
    switch (type) {
      case 'success':
        return 'text-green-500';
      case 'error':
        return 'text-red-500';
      case 'warning':
        return 'text-yellow-500';
      case 'info':
      default:
        return 'text-blue-500';
    }
  };

  const handleRetry = () => {
    if (postMessage && terminalOutput) {
      postMessage(
        `The terminal watcher encountered an issue:\n\n\`\`\`bash\n${terminalOutput}\n\`\`\`\n\nPlease analyze and fix this issue.`
      );
      clearAlert();
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -20 }}
        transition={{ duration: 0.3 }}
        className="rounded-lg border border-rax-elements-borderColor bg-rax-elements-background-depth-2 p-4 mb-2"
      >
        <div className="flex items-start">
          {/* Icon */}
          <motion.div
            className="flex-shrink-0"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.2 }}
          >
            <div className={classNames(getIcon(), 'text-xl', getColor())} />
          </motion.div>

          {/* Content */}
          <div className="ml-3 flex-1">
            <motion.h3
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.1 }}
              className="text-sm font-medium text-rax-elements-textPrimary"
            >
              {title}
            </motion.h3>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.2 }}
              className="mt-2 text-sm text-rax-elements-textSecondary"
            >
              <p>{description}</p>

              {content && (
                <div className="text-xs text-rax-elements-textSecondary p-2 bg-rax-elements-background-depth-3 rounded mt-2">
                  {content}
                </div>
              )}

              {terminalOutput && (
                <details className="mt-3">
                  <summary className="text-xs text-rax-elements-textSecondary cursor-pointer hover:text-rax-elements-textPrimary">
                    View terminal output
                  </summary>
                  <pre className="text-xs font-mono text-rax-elements-textSecondary p-2 bg-rax-elements-background-depth-3 rounded mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap">
                    {terminalOutput}
                  </pre>
                </details>
              )}
            </motion.div>

            {/* Actions */}
            <motion.div
              className="mt-4"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
            >
              <div className="flex gap-2">
                {canRetry && postMessage && (
                  <button
                    onClick={handleRetry}
                    className={classNames(
                      'px-2 py-1.5 rounded-md text-sm font-medium',
                      'bg-rax-elements-button-primary-background',
                      'hover:bg-rax-elements-button-primary-backgroundHover',
                      'focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-rax-elements-button-primary-background',
                      'text-rax-elements-button-primary-text',
                      'flex items-center gap-1.5'
                    )}
                  >
                    <div className="i-ph:arrow-clockwise" />
                    Ask AI to Fix
                  </button>
                )}

                <button
                  onClick={clearAlert}
                  className={classNames(
                    'px-2 py-1.5 rounded-md text-sm font-medium',
                    'bg-rax-elements-button-secondary-background',
                    'hover:bg-rax-elements-button-secondary-backgroundHover',
                    'focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-rax-elements-button-secondary-background',
                    'text-rax-elements-button-secondary-text'
                  )}
                >
                  Dismiss
                </button>
              </div>
            </motion.div>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
