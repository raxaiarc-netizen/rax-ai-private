import { motion, AnimatePresence } from 'framer-motion';
import { memo, useState, useEffect } from 'react';
import { classNames } from '~/utils/classNames';
import type { WatcherStatus } from '~/types/watcher';

interface WatcherCardProps {
  status: WatcherStatus;
}

const stateConfig = {
  idle: { color: 'text-gray-500', bg: 'bg-gray-500', icon: 'i-ph:circle', label: 'Idle', border: 'border-gray-500/20' },
  initializing: { color: 'text-blue-500', bg: 'bg-blue-500', icon: 'i-ph:spinner-gap', label: 'Initializing', border: 'border-blue-500/20' },
  watching: { color: 'text-blue-500', bg: 'bg-blue-500', icon: 'i-ph:eye', label: 'Watching', border: 'border-blue-500/20' },
  analyzing: { color: 'text-purple-500', bg: 'bg-purple-500', icon: 'i-ph:brain', label: 'Analyzing', border: 'border-purple-500/20' },
  executing: { color: 'text-amber-500', bg: 'bg-amber-500', icon: 'i-ph:terminal-window', label: 'Executing', border: 'border-amber-500/20' },
  success: { color: 'text-green-500', bg: 'bg-green-500', icon: 'i-ph:check-circle', label: 'Ready', border: 'border-green-500/20' },
  error: { color: 'text-red-500', bg: 'bg-red-500', icon: 'i-ph:warning-circle', label: 'Error', border: 'border-red-500/20' },
  timeout: { color: 'text-orange-500', bg: 'bg-orange-500', icon: 'i-ph:clock', label: 'Timeout', border: 'border-orange-500/20' },
  stopped: { color: 'text-gray-500', bg: 'bg-gray-500', icon: 'i-ph:stop-circle', label: 'Stopped', border: 'border-gray-500/20' },
};

export const WatcherCard = memo(({ status }: WatcherCardProps) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const { state, currentCommand, terminalPreview, message, progress, confidence, llmCallsUsed, tokensUsed } = status;

  // Auto-expand on error
  useEffect(() => {
    if (state === 'error') setIsExpanded(true);
  }, [state]);

  const config = stateConfig[state] || stateConfig.idle;
  const isAnimated = ['initializing', 'watching', 'analyzing', 'executing'].includes(state);
  const showProgress = progress !== undefined && progress > 0 && progress < 100;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={classNames(
        "rounded-md border bg-rax-elements-background-depth-1 overflow-hidden my-0 shadow-sm transition-colors duration-300",
        config.border
      )}
    >
      {/* Slim Header Row */}
      <div
        className="relative flex items-center justify-between px-2 py-1 cursor-pointer hover:bg-rax-elements-background-depth-2 transition-colors group"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        {/* Left: Status & Main Info */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {/* Icon */}
          <div className={classNames('flex-shrink-0 relative flex items-center justify-center w-5 h-5', config.color)}>
            <div className={classNames(
              config.icon,
              'text-lg transition-transform duration-300',
              isAnimated && state === 'initializing' ? 'animate-spin' : '',
              isAnimated && state === 'executing' ? 'group-hover:scale-110' : ''
            )} />
            {isAnimated && (
              <motion.div
                className={classNames("absolute inset-0 rounded-full", config.bg)}
                initial={{ opacity: 0.1 }}
                animate={{ opacity: [0.1, 0.4, 0.1] }}
                transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
              />
            )}
          </div>

          {/* Text Info */}
          <div className="flex flex-col min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className={classNames("text-sm font-medium whitespace-nowrap", config.color)}>
                {config.label}
              </span>

              {/* Divider */}
              <div className="h-3 w-[1px] bg-rax-elements-borderColor mx-1" />

              {/* Message / Command - Truncated */}
              <span className="text-xs text-rax-elements-textSecondary truncate font-mono">
                {currentCommand ? (
                  <span className="opacity-90 text-rax-elements-textPrimary">$ {currentCommand}</span>
                ) : (
                  <span className="opacity-75 font-sans">{message}</span>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2 ml-2 flex-shrink-0">
          {/* Confidence indicator */}
          {confidence !== undefined && confidence > 0 && (
            <div className="flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-rax-elements-background-depth-3 text-rax-elements-textTertiary border border-rax-elements-borderColor">
              <div className={classNames(
                "i-ph:lightbulb text-[9px]",
                confidence > 0.7 ? "text-green-500" : confidence > 0.4 ? "text-yellow-500" : "text-orange-500"
              )} />
              <span>{Math.round(confidence * 100)}%</span>
            </div>
          )}

          {/* Token usage indicator */}
          {tokensUsed !== undefined && tokensUsed > 0 && (
            <div className="flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-rax-elements-background-depth-3 text-rax-elements-textTertiary border border-rax-elements-borderColor">
              <div className="i-ph:coins text-[9px]" />
              <span>{tokensUsed.toLocaleString()}</span>
            </div>
          )}

          {state === 'success' && (
            <div className="flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-green-500/10 text-green-500 border border-green-500/20">
              <div className="i-ph:check-bold text-[9px]" />
              <span>Done</span>
            </div>
          )}
          <div className={classNames(
            "transform transition-transform duration-200 text-rax-elements-textTertiary",
            isExpanded ? "rotate-180" : "group-hover:translate-y-0.5"
          )}>
            <div className="i-ph:caret-down" />
          </div>
        </div>

        {/* Slim Progress Bar at Bottom */}
        {showProgress && (
          <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-rax-elements-background-depth-3">
            <motion.div
              className={classNames("h-full", config.bg)}
              initial={{ width: 0 }}
              animate={{ width: `${progress}%` }}
              transition={{ ease: "linear" }}
            />
          </div>
        )}
      </div>

      {/* Expanded Content */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="border-t border-rax-elements-borderColor bg-rax-elements-background-depth-2"
          >
            <div className="p-1 space-y-1">
              {/* Stats Row */}
              {(llmCallsUsed !== undefined || tokensUsed !== undefined || confidence !== undefined) && (
                <div className="flex gap-2 text-[10px] text-rax-elements-textSecondary bg-rax-elements-background-depth-1 p-1 rounded border border-rax-elements-borderColor">
                  {llmCallsUsed !== undefined && (
                    <div className="flex items-center gap-1.5">
                      <div className="i-ph:brain text-rax-elements-textTertiary" />
                      <span className="font-medium">{llmCallsUsed}</span>
                      <span className="opacity-70">LLM calls</span>
                    </div>
                  )}
                  {tokensUsed !== undefined && tokensUsed > 0 && (
                    <div className="flex items-center gap-1.5">
                      <div className="i-ph:coins text-rax-elements-textTertiary" />
                      <span className="font-medium">{tokensUsed.toLocaleString()}</span>
                      <span className="opacity-70">tokens</span>
                    </div>
                  )}
                  {confidence !== undefined && confidence > 0 && (
                    <div className="flex items-center gap-1.5">
                      <div className={classNames(
                        "i-ph:lightbulb",
                        confidence > 0.7 ? "text-green-500" : confidence > 0.4 ? "text-yellow-500" : "text-orange-500"
                      )} />
                      <span className="font-medium">{Math.round(confidence * 100)}%</span>
                      <span className="opacity-70">confidence</span>
                    </div>
                  )}
                </div>
              )}

              {/* Full Message if truncated */}
              {message && (
                <div className="text-xs text-rax-elements-textSecondary flex gap-2 items-start bg-rax-elements-background-depth-1 p-2 rounded border border-rax-elements-borderColor">
                  <div className="i-ph:info text-rax-elements-textTertiary mt-0.5 flex-shrink-0" />
                  <span>{message}</span>
                </div>
              )}

              {/* Terminal Output */}
              {terminalPreview && (
                <div className="mt-2">
                  <div className="flex items-center justify-between mb-1.5 px-0.5">
                    <div className="flex items-center gap-1.5">
                      <div className="i-ph:terminal-window text-rax-elements-textTertiary text-xs" />
                      <span className="text-[10px] uppercase tracking-wider text-rax-elements-textTertiary font-semibold">Terminal Output</span>
                    </div>
                  </div>
                  <div className="rounded-md border border-rax-elements-borderColor bg-[#0d1117] p-2 overflow-hidden shadow-inner">
                    <pre className="text-[10px] font-mono text-gray-300 whitespace-pre-wrap break-all max-h-40 overflow-y-auto custom-scrollbar leading-relaxed">
                      {terminalPreview}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
});

WatcherCard.displayName = 'WatcherCard';