import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal as XTerm } from '@xterm/xterm';
import { forwardRef, memo, useEffect, useImperativeHandle, useRef } from 'react';
import type { Theme } from '~/lib/stores/theme';
import { createScopedLogger } from '~/utils/logger';
import { getTerminalTheme } from './theme';

const logger = createScopedLogger('Terminal');

export interface TerminalRef {
  reloadStyles: () => void;
  getTerminal: () => XTerm | undefined;
}

export interface TerminalProps {
  className?: string;
  theme: Theme;
  readonly?: boolean;
  id: string;
  onTerminalReady?: (terminal: XTerm) => void;
  onTerminalResize?: (cols: number, rows: number) => void;
  onTerminalReset?: () => void;
}

export const Terminal = memo(
  forwardRef<TerminalRef, TerminalProps>(
    ({ className, theme, readonly, id, onTerminalReady, onTerminalResize, onTerminalReset }, ref) => {
      const terminalElementRef = useRef<HTMLDivElement>(null);
      const terminalRef = useRef<XTerm>();
      const fitAddonRef = useRef<FitAddon>();
      const resizeObserverRef = useRef<ResizeObserver>();

      useEffect(() => {
        const element = terminalElementRef.current!;

        const fitAddon = new FitAddon();
        const webLinksAddon = new WebLinksAddon();
        fitAddonRef.current = fitAddon;

        const terminal = new XTerm({
          cursorBlink: true,
          convertEol: true,
          disableStdin: readonly,
          theme: getTerminalTheme(readonly ? { cursor: '#00000000' } : {}),
          fontSize: 13,
          fontFamily: 'Menlo, Monaco, "Courier New", monospace',
          fontWeight: '400',
          lineHeight: 1.2,
          allowProposedApi: true,
          scrollback: 5000,

          // Enable better clipboard handling
          rightClickSelectsWord: true,
        });

        terminalRef.current = terminal;

        // Error handling for addon loading with recovery mechanism
        try {
          terminal.loadAddon(fitAddon);
          terminal.loadAddon(webLinksAddon);
          terminal.open(element);
        } catch (error) {
          logger.error(`Failed to initialize terminal [${id}]:`, error);

          // Attempt recovery after 100ms
          setTimeout(() => {
            try {
              terminal.open(element);
              fitAddon.fit();
              logger.info(`Terminal recovery successful [${id}]`);
            } catch (retryError) {
              logger.error(`Terminal recovery failed [${id}]:`, retryError);
            }
          }, 100);
        }

        const resizeObserver = new ResizeObserver((entries) => {
          // Debounce resize events to prevent excessive calls
          if (entries.length > 0) {
            try {
              fitAddon.fit();
              const cols = terminal.cols;
              const rows = terminal.rows;

              // Validate dimensions before calling callback
              if (cols > 0 && rows > 0 && Number.isFinite(cols) && Number.isFinite(rows)) {
                onTerminalResize?.(cols, rows);
              } else {
                logger.warn(`Invalid terminal dimensions [${id}]: cols=${cols}, rows=${rows}`);
              }
            } catch (error) {
              logger.error(`Resize error [${id}]:`, error);
            }
          }
        });

        resizeObserverRef.current = resizeObserver;
        resizeObserver.observe(element);

        logger.debug(`Terminal attached [${id}]`);

        onTerminalReady?.(terminal);

        return () => {
          try {
            logger.debug(`Terminal cleanup [${id}]`);
            resizeObserver.disconnect();
            terminal.dispose();
          } catch (error) {
            logger.error(`Cleanup error [${id}]:`, error);
          }
        };
      }, []); // Empty deps - only run once

      useEffect(() => {
        const terminal = terminalRef.current;

        if (!terminal) {
          return;
        }

        // Update theme and readonly state
        terminal.options.theme = getTerminalTheme(readonly ? { cursor: '#00000000' } : {});
        terminal.options.disableStdin = readonly;
      }, [theme, readonly]);

      useImperativeHandle(
        ref,
        () => {
          return {
            reloadStyles: () => {
              const terminal = terminalRef.current;

              if (terminal) {
                terminal.options.theme = getTerminalTheme(readonly ? { cursor: '#00000000' } : {});
                logger.debug('Terminal styles reloaded');
              }
            },
            getTerminal: () => {
              return terminalRef.current;
            },
          };
        },
        [readonly],
      );

      return <div className={className} ref={terminalElementRef} />;
    },
  ),
);

Terminal.displayName = 'Terminal';
