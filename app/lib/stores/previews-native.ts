/**
 * Native Previews Store (Electron)
 *
 * Detects localhost dev server ports by polling common ports.
 * Replaces the WebContainer-based PreviewsStore when running in Electron.
 */

import { atom } from 'nanostores';

export interface PreviewInfo {
  port: number;
  ready: boolean;
  baseUrl: string;
}

// Common dev server ports to scan
// NOTE: Prioritize Vite ports (5173-5175) and skip 5000 (often Apple Control Center)
const DEV_SERVER_PORTS = [
  5173, 5174, 5175, // Vite (check first)
  3000, 3001, 3002, 3003,
  4000, 4173, 4200,
  // 5000, // Skip - often Apple Control Center on macOS
  6006,
  8000, 8080, 8081, 8888,
  9000, 9090,
  19000, 19001, 19006, // Expo
];

export class NativePreviewsStore {
  #availablePreviews = new Map<number, PreviewInfo>();
  #pollInterval: ReturnType<typeof setInterval> | null = null;
  #pollDelay = 1000; // Poll every 1 second (reduced from 2s for faster detection)
  #isPolling = false;

  previews = atom<PreviewInfo[]>([]);

  constructor() {
    console.log('[NativePreview] Initialized');
  }

  /**
   * Start polling for open ports
   */
  startPolling() {
    if (this.#pollInterval) return;

    console.log('[NativePreview] Starting port polling');
    this.#pollInterval = setInterval(() => this.scanPorts(), this.#pollDelay);

    // Do an initial scan immediately
    this.scanPorts();
  }

  /**
   * Stop polling
   */
  stopPolling() {
    if (this.#pollInterval) {
      clearInterval(this.#pollInterval);
      this.#pollInterval = null;
      console.log('[NativePreview] Stopped port polling');
    }
  }

  /**
   * Scan for open ports
   */
  private async scanPorts() {
    if (this.#isPolling || !window.electronAPI?.ports) return;

    this.#isPolling = true;

    try {
      const openPorts = await window.electronAPI.ports.scan(DEV_SERVER_PORTS);

      // Find new ports
      for (const port of openPorts) {
        if (!this.#availablePreviews.has(port)) {
          const baseUrl = `http://localhost:${port}`;
          const info: PreviewInfo = { port, ready: true, baseUrl };
          this.#availablePreviews.set(port, info);
          console.log('[NativePreview] New dev server detected on port:', port);
        }
      }

      // Remove closed ports
      for (const [port] of this.#availablePreviews) {
        if (!openPorts.includes(port)) {
          this.#availablePreviews.delete(port);
          console.log('[NativePreview] Dev server closed on port:', port);
        }
      }

      // Update atom
      this.previews.set(Array.from(this.#availablePreviews.values()));
    } catch (error) {
      console.error('[NativePreview] Port scan error:', error);
    } finally {
      this.#isPolling = false;
    }
  }

  /**
   * Manually add a port (e.g. when terminal output detects a server starting)
   */
  addPort(port: number) {
    if (this.#availablePreviews.has(port)) {
      console.log('[NativePreview] Port already added:', port);
      return;
    }

    const baseUrl = `http://localhost:${port}`;
    const info: PreviewInfo = { port, ready: true, baseUrl };
    this.#availablePreviews.set(port, info);

    const previewsArray = Array.from(this.#availablePreviews.values());
    this.previews.set(previewsArray);

    console.log('[NativePreview] Manually added port:', port);
    console.log('[NativePreview] Previews atom updated:', previewsArray);
    console.log('[NativePreview] Atom value check:', this.previews.get());
  }

  /**
   * Remove a port
   */
  removePort(port: number) {
    if (this.#availablePreviews.delete(port)) {
      this.previews.set(Array.from(this.#availablePreviews.values()));
      console.log('[NativePreview] Removed port:', port);
    }
  }

  /**
   * Refresh all previews (trigger iframe reload)
   */
  refreshAllPreviews() {
    const previews = this.previews.get();
    // Toggle ready to force iframe refresh
    for (const preview of previews) {
      preview.ready = false;
    }
    this.previews.set([...previews]);

    requestAnimationFrame(() => {
      for (const preview of previews) {
        preview.ready = true;
      }
      this.previews.set([...previews]);
    });
  }

  /**
   * Get preview ID from URL
   */
  getPreviewId(url: string): string | null {
    const match = url.match(/:(\d+)/);
    return match ? match[1] : null;
  }

  /**
   * Cleanup
   */
  cleanup() {
    this.stopPolling();
    this.#availablePreviews.clear();
    this.previews.set([]);
  }
}
