/**
 * Workbench Readiness Store
 *
 * Tracks the initialization state of workbench components:
 * - Monaco Editor
 * - Terminal (XTerm)
 * - WebContainer
 *
 * This ensures LLM responses wait until the workbench is fully ready.
 */

import { atom } from 'nanostores';

export interface WorkbenchReadyState {
  monaco: boolean;
  terminal: boolean;
  webcontainer: boolean;
  llmStarted: boolean; // Track if LLM has started responding
  isReady: boolean;
  hasBeenReadyOnce: boolean; // Once ready, subsequent messages don't need to wait
  showFullScreenLoading: boolean; // Control full-screen loading visibility
}

const initialState: WorkbenchReadyState = {
  monaco: false,
  terminal: false,
  webcontainer: false,
  llmStarted: false,
  isReady: false,
  hasBeenReadyOnce: false,
  showFullScreenLoading: false,
};

export const workbenchReadyState = atom<WorkbenchReadyState>(initialState);

/**
 * Mark Monaco editor as ready
 */
export function setMonacoReady() {
  const current = workbenchReadyState.get();
  updateReadyState({ ...current, monaco: true });
}

/**
 * Mark Terminal as ready
 */
export function setTerminalReady() {
  const current = workbenchReadyState.get();
  updateReadyState({ ...current, terminal: true });
}

/**
 * Mark WebContainer as ready
 */
export function setWebContainerReady() {
  const current = workbenchReadyState.get();
  updateReadyState({ ...current, webcontainer: true });
}

/**
 * Show full-screen loading (when user sends first message)
 */
export function showFullScreenLoading() {
  const current = workbenchReadyState.get();
  workbenchReadyState.set({ ...current, showFullScreenLoading: true, llmStarted: false });
  console.log('🔄 Full-screen loading started');
}

/**
 * Hide full-screen loading (when LLM starts responding)
 */
export function hideFullScreenLoading() {
  const current = workbenchReadyState.get();
  workbenchReadyState.set({ ...current, showFullScreenLoading: false });
  console.log('✅ Full-screen loading complete');
}

/**
 * Mark LLM as started (first token received)
 */
export function setLLMStarted() {
  const current = workbenchReadyState.get();
  updateReadyState({ ...current, llmStarted: true });
  console.log('🤖 LLM has started responding');
}

/**
 * Update ready state and compute overall readiness
 */
function updateReadyState(state: Omit<WorkbenchReadyState, 'isReady' | 'hasBeenReadyOnce'>) {
  const current = workbenchReadyState.get();
  // Workbench is ready when all components are loaded AND LLM has started responding
  const componentsReady = state.monaco && state.terminal && state.webcontainer;
  const isReady = componentsReady && state.llmStarted;

  console.log('🔍 updateReadyState called:', {
    monaco: state.monaco,
    terminal: state.terminal,
    webcontainer: state.webcontainer,
    llmStarted: state.llmStarted,
    componentsReady,
    isReady,
    showFullScreenLoading: state.showFullScreenLoading,
  });

  workbenchReadyState.set({
    ...state,
    isReady,
    hasBeenReadyOnce: current.hasBeenReadyOnce || isReady,
  });

  if (isReady && !current.isReady) {
    console.log('✅ Workbench is fully ready (all components + LLM started)');
  }

  // Auto-hide full screen loading when everything is ready
  if (isReady && state.showFullScreenLoading) {
    console.log('🎨 Auto-hiding full screen loading...');
    hideFullScreenLoading();
  }
}

/**
 * Reset readiness state (for new chats)
 */
export function resetWorkbenchReady() {
  workbenchReadyState.set(initialState);
}

/**
 * Wait for workbench to be ready (with timeout)
 * @param timeout Maximum time to wait in milliseconds (default: 10000ms)
 * @returns Promise that resolves when ready or rejects on timeout
 */
export function waitForWorkbenchReady(timeout = 10000): Promise<void> {
  return new Promise((resolve, reject) => {
    const state = workbenchReadyState.get();

    // If already ready once before, resolve immediately
    if (state.hasBeenReadyOnce) {
      resolve();
      return;
    }

    // If currently ready, resolve immediately
    if (state.isReady) {
      resolve();
      return;
    }

    const timeoutId = setTimeout(() => {
      unsubscribe();
      console.warn('⚠️ Workbench readiness timeout - proceeding anyway');
      resolve(); // Don't reject, just proceed
    }, timeout);

    const unsubscribe = workbenchReadyState.subscribe((newState) => {
      if (newState.isReady) {
        clearTimeout(timeoutId);
        unsubscribe();
        resolve();
      }
    });
  });
}
