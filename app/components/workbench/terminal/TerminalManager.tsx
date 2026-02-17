import { memo, useEffect, useRef } from 'react';
import type { Terminal as XTerm } from '@xterm/xterm';
import { createScopedLogger } from '~/utils/logger';
import { IS_ELECTRON } from '~/lib/runtime/factory';

const logger = createScopedLogger('TerminalManager');

interface TerminalManagerProps {
  terminal: XTerm | null;
  isActive: boolean;
  onReconnect?: () => void;
}

export const TerminalManager = memo(({ terminal, isActive }: TerminalManagerProps) => {
  // Enhanced terminal management with clipboard support and auto-focus
  const detectedPortsRef = useRef<Set<number>>(new Set());

  // Set up advanced terminal event handling
  useEffect(() => {
    if (!terminal) {
      return undefined;
    }

    const disposables: Array<{ dispose: () => void }> = [];

    // Enhanced paste handler with error handling
    const onPasteKeyDisposable = terminal.onKey((e) => {
      // Detect Ctrl+V or Cmd+V
      if ((e.domEvent.ctrlKey || e.domEvent.metaKey) && e.domEvent.key === 'v') {
        if (!isActive) {
          return;
        }

        // Read from clipboard with fallback
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard
            .readText()
            .then((text) => {
              if (text && terminal) {
                // Process multi-line paste properly
                const lines = text.split('\n');
                if (lines.length === 1) {
                  terminal.paste(text);
                } else {
                  // For multi-line paste, paste as-is and let the shell handle it
                  terminal.paste(text);
                }
                logger.debug('Clipboard content pasted successfully');
              }
            })
            .catch((err) => {
              logger.warn('Failed to read clipboard:', err);
              // Fallback: try to use document.execCommand if available
              try {
                document.execCommand('paste');
              } catch (fallbackErr) {
                logger.error('Clipboard fallback failed:', fallbackErr);
              }
            });
        }
      }
    });

    disposables.push(onPasteKeyDisposable);

    // Monitor terminal data for debugging (optional)
    const onDataDisposable = terminal.onData((data) => {
      try {
        // Capture important terminal interactions for debugging
        if (data.includes('\x03')) {
          // Ctrl+C detected
          logger.debug('Terminal: Ctrl+C pressed');
        } else if (data.includes('\x04')) {
          // Ctrl+D detected (EOF)
          logger.debug('Terminal: Ctrl+D pressed (EOF)');
        }
      } catch (error) {
        // Ignore errors in debug logging
      }
    });

    disposables.push(onDataDisposable);

    return () => {
      disposables.forEach((d) => {
        try {
          d.dispose();
        } catch (error) {
          logger.error('Error disposing terminal event:', error);
        }
      });
    };
  }, [terminal, isActive]);

  // Smart auto-focus when terminal becomes active
  useEffect(() => {
    if (isActive && terminal) {
      // Small delay to ensure DOM is ready and prevent focus conflicts
      const timeoutId = setTimeout(() => {
        try {
          terminal.focus();
          logger.debug('Terminal focused');
        } catch (error) {
          logger.error('Failed to focus terminal:', error);
        }
      }, 100);

      return () => clearTimeout(timeoutId);
    }
  }, [isActive, terminal]);

  // Handle terminal visibility changes for performance
  useEffect(() => {
    if (!terminal) {
      return;
    }

    if (!isActive) {
      // Terminal is hidden - could pause rendering for performance
      // XTerm handles this internally, but we can add custom logic if needed
      logger.debug('Terminal hidden');
    } else {
      logger.debug('Terminal visible');
    }
  }, [isActive, terminal]);

  // Auto-detect localhost URLs in terminal output (Electron mode only)
  useEffect(() => {
    if (!IS_ELECTRON || !terminal) {
      return;
    }

    logger.info('[PreviewAutoDetect] Starting URL detection polling...');

    const localhostUrlRegex = /https?:\/\/(?:localhost|127\.0\.0\.1):(\d+)/gi;

    const checkTerminalForUrls = async () => {
      try {
        const buffer = terminal.buffer.active;
        const rows = buffer.length;

        // Read the last 100 lines (or all if less)
        const linesToCheck = Math.min(rows, 100);
        const startRow = Math.max(0, rows - linesToCheck);

        let allText = '';

        for (let i = startRow; i < rows; i++) {
          const line = buffer.getLine(i);
          if (line) {
            allText += line.translateToString(true) + '\n';
          }
        }

        // Find all localhost URLs
        const matches = Array.from(allText.matchAll(localhostUrlRegex));

        for (const match of matches) {
          const port = parseInt(match[1], 10);

          // Skip if already detected
          if (detectedPortsRef.current.has(port)) {
            continue;
          }

          logger.info(`[PreviewAutoDetect] 🎯 Found dev server URL on port ${port}!`);
          detectedPortsRef.current.add(port);

          // Add to preview
          const { workbenchStore } = await import('~/lib/stores/workbench');
          workbenchStore.addNativePreviewPort(port);
          logger.info(`[PreviewAutoDetect] ✅ Added port ${port} to preview`);
        }
      } catch (error) {
        logger.error('[PreviewAutoDetect] Error checking terminal buffer:', error);
      }
    };

    // Poll every 2 seconds
    const pollInterval = setInterval(checkTerminalForUrls, 2000);

    // Do an initial check immediately
    checkTerminalForUrls();

    return () => {
      clearInterval(pollInterval);
      logger.info('[PreviewAutoDetect] Stopped URL detection');
    };
  }, [terminal]);

  return null; // This is a utility component, no UI
});

TerminalManager.displayName = 'TerminalManager';
