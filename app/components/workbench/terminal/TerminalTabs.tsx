import { useStore } from '@nanostores/react';
import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Panel, type ImperativePanelHandle } from 'react-resizable-panels';
import { IconButton } from '~/components/ui/IconButton';
import { shortcutEventEmitter } from '~/lib/hooks';
import { themeStore } from '~/lib/stores/theme';
import { workbenchStore } from '~/lib/stores/workbench';
import { classNames } from '~/utils/classNames';
import { Terminal, type TerminalRef } from './Terminal';
import { TerminalManager } from './TerminalManager';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('TerminalTabs');

const MAX_TERMINALS = 3;
export const DEFAULT_TERMINAL_SIZE = 25;

interface TerminalTabsProps {
  onTerminalReady?: () => void;
}

export const TerminalTabs = memo(({ onTerminalReady }: TerminalTabsProps) => {
  const showTerminal = useStore(workbenchStore.showTerminal);
  const theme = useStore(themeStore);

  const terminalRefs = useRef<Map<number, TerminalRef>>(new Map());
  const terminalPanelRef = useRef<ImperativePanelHandle>(null);
  const terminalToggledByShortcut = useRef(false);
  const terminalsCreated = useRef<Set<number>>(new Set([0])); // Track which terminals exist
  const hasCalledReady = useRef(false);

  const [activeTerminal, setActiveTerminal] = useState(0);
  const [terminalCount, setTerminalCount] = useState(0);

  const addTerminal = useCallback(() => {
    if (terminalCount < MAX_TERMINALS) {
      const newIndex = terminalCount + 1;
      terminalsCreated.current.add(newIndex);
      setTerminalCount(newIndex);
      setActiveTerminal(newIndex);
      logger.info(`Terminal ${newIndex} created`);
    } else {
      logger.warn(`Maximum terminals (${MAX_TERMINALS}) reached`);
    }
  }, [terminalCount]);

  const closeTerminal = useCallback(
    (index: number) => {
      if (index === 0) {
        logger.warn('Cannot close Rax terminal (primary terminal)');
        return;
      }

      const terminalRef = terminalRefs.current.get(index);

      if (terminalRef?.getTerminal) {
        const terminal = terminalRef.getTerminal();

        if (terminal) {
          workbenchStore.detachTerminal(terminal);
        }
      }

      // Remove the terminal from refs and tracking
      terminalRefs.current.delete(index);
      terminalsCreated.current.delete(index);

      // Adjust terminal count and active terminal
      setTerminalCount(terminalCount - 1);

      if (activeTerminal === index) {
        setActiveTerminal(Math.max(0, index - 1));
      } else if (activeTerminal > index) {
        setActiveTerminal(activeTerminal - 1);
      }

      logger.info(`Terminal ${index} closed`);
    },
    [activeTerminal, terminalCount],
  );

  const resetTerminal = useCallback(() => {
    const ref = terminalRefs.current.get(activeTerminal);

    if (ref?.getTerminal()) {
      const terminal = ref.getTerminal()!;

      try {
        terminal.clear();
        terminal.focus();

        if (activeTerminal === 0) {
          workbenchStore.attachRaxTerminal(terminal);
          logger.info('Rax terminal reset');
        } else {
          workbenchStore.attachTerminal(terminal);
          logger.info(`Terminal ${activeTerminal} reset`);
        }
      } catch (error) {
        logger.error('Failed to reset terminal:', error);
      }
    }
  }, [activeTerminal]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      terminalRefs.current.forEach((ref, index) => {
        if (index > 0 && ref?.getTerminal) {
          const terminal = ref.getTerminal();

          if (terminal) {
            workbenchStore.detachTerminal(terminal);
          }
        }
      });
      logger.debug('All terminals cleaned up');
    };
  }, []);

  // Panel collapse/expand management with keyboard shortcut handling
  useEffect(() => {
    const { current: terminal } = terminalPanelRef;

    if (!terminal) {
      return;
    }

    const isCollapsed = terminal.isCollapsed();

    if (!showTerminal && !isCollapsed) {
      terminal.collapse();
    } else if (showTerminal && isCollapsed) {
      terminal.resize(DEFAULT_TERMINAL_SIZE);
    }

    terminalToggledByShortcut.current = false;
  }, [showTerminal]);

  // Event listeners for shortcuts and theme changes
  useEffect(() => {
    const unsubscribeFromEventEmitter = shortcutEventEmitter.on('toggleTerminal', () => {
      terminalToggledByShortcut.current = true;
      logger.debug('Terminal toggled by shortcut');
    });

    const unsubscribeFromThemeStore = themeStore.subscribe(() => {
      terminalRefs.current.forEach((ref) => {
        ref?.reloadStyles();
      });
      logger.debug('Terminal styles reloaded for all terminals');
    });

    return () => {
      unsubscribeFromEventEmitter();
      unsubscribeFromThemeStore();
    };
  }, []);

  return (
    <Panel
      ref={terminalPanelRef}
      defaultSize={showTerminal ? DEFAULT_TERMINAL_SIZE : 0}
      minSize={10}
      collapsible
      onExpand={() => {
        if (!terminalToggledByShortcut.current) {
          workbenchStore.toggleTerminal(true);
          logger.debug('Terminal panel expanded');
        }
      }}
      onCollapse={() => {
        if (!terminalToggledByShortcut.current) {
          workbenchStore.toggleTerminal(false);
          logger.debug('Terminal panel collapsed');
        }
      }}
    >
      <div className="h-full">
        <div className="bg-rax-elements-terminals-background h-full flex flex-col">
          {/* Terminal tabs header */}
          <div className="flex items-center bg-rax-elements-background-depth-2 border-y border-rax-elements-borderColor gap-1.5 min-h-[34px] p-2">
            {Array.from({ length: terminalCount + 1 }, (_, index) => {
              const isActive = activeTerminal === index;

              if (index === 0) {
                return (
                  <button
                    key={index}
                    className={classNames(
                      'flex items-center text-sm cursor-pointer gap-1.5 px-3 py-2 h-full whitespace-nowrap rounded-full transition-colors',
                      {
                        'bg-rax-elements-terminals-buttonBackground text-rax-elements-textSecondary hover:text-rax-elements-textPrimary':
                          isActive,
                        'bg-rax-elements-background-depth-2 text-rax-elements-textSecondary hover:bg-rax-elements-terminals-buttonBackground':
                          !isActive,
                      },
                    )}
                    onClick={() => setActiveTerminal(index)}
                  >
                    <div className="i-ph:terminal-window-duotone text-lg" />
                    Rax Terminal
                  </button>
                );
              }

              return (
                <button
                  key={index}
                  className={classNames(
                    'flex items-center text-sm cursor-pointer gap-1.5 px-3 py-2 h-full whitespace-nowrap rounded-full transition-colors',
                    {
                      'bg-rax-elements-terminals-buttonBackground text-rax-elements-textPrimary': isActive,
                      'bg-rax-elements-background-depth-2 text-rax-elements-textSecondary hover:bg-rax-elements-terminals-buttonBackground':
                        !isActive,
                    },
                  )}
                  onClick={() => setActiveTerminal(index)}
                >
                  <div className="i-ph:terminal-window-duotone text-lg" />
                  Terminal {terminalCount > 1 && index}
                  <div
                    className="bg-transparent text-rax-elements-textTertiary hover:text-rax-elements-textPrimary cursor-pointer rounded p-0.5 transition-colors"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTerminal(index);
                    }}
                    role="button"
                    aria-label={`Close Terminal ${index}`}
                  >
                    <div className="i-ph:x text-xs" />
                  </div>
                </button>
              );
            })}

            {/* Add terminal button */}
            {terminalCount < MAX_TERMINALS && (
              <IconButton
                icon="i-ph:plus"
                size="md"
                onClick={addTerminal}
                title="Add Terminal"
                aria-label="Add Terminal"
              />
            )}

            {/* Reset terminal button */}
            <IconButton
              icon="i-ph:arrow-clockwise"
              title="Reset Terminal"
              size="md"
              onClick={resetTerminal}
              aria-label="Reset Terminal"
            />

            {/* Collapse terminal button */}
            <IconButton
              className="ml-auto"
              icon="i-ph:caret-down"
              title="Close Terminal Panel"
              size="md"
              onClick={() => workbenchStore.toggleTerminal(false)}
              aria-label="Close Terminal Panel"
            />
          </div>

          {/* Terminal containers */}
          <div className="flex-1 overflow-hidden">
            {Array.from(terminalsCreated.current)
              .sort()
              .map((index) => {
                const isActive = activeTerminal === index;

                return (
                  <div
                    key={`terminal-wrapper-${index}`}
                    className={classNames('h-full', {
                      hidden: !isActive,
                    })}
                  >
                    <Terminal
                      id={`terminal_${index}`}
                      className="modern-scrollbar h-full overflow-hidden"
                      ref={(ref) => {
                        if (ref) {
                          terminalRefs.current.set(index, ref);
                        }
                      }}
                      onTerminalReady={(terminal) => {
                        if (index === 0) {
                          logger.debug('Rax terminal ready');
                          workbenchStore.attachRaxTerminal(terminal);

                          // Signal workbench readiness for the primary terminal
                          if (onTerminalReady && !hasCalledReady.current) {
                            hasCalledReady.current = true;
                            onTerminalReady();
                          }
                        } else {
                          logger.debug(`Terminal ${index} ready`);
                          workbenchStore.attachTerminal(terminal);
                        }
                      }}
                      onTerminalResize={(cols, rows) => workbenchStore.onTerminalResize(cols, rows)}
                      theme={theme}
                    />
                    <TerminalManager
                      terminal={terminalRefs.current.get(index)?.getTerminal() || null}
                      isActive={isActive}
                    />
                  </div>
                );
              })}
          </div>
        </div>
      </div>
    </Panel>
  );
});

TerminalTabs.displayName = 'TerminalTabs';
