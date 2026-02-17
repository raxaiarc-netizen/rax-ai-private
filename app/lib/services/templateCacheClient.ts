/**
 * Client-side template cache for instant page loads.
 * This module provides a simple in-memory cache that persists across
 * route navigations so that the templates page loads instantly.
 *
 * Templates are prefetched when the home page loads, so by the time
 * the user clicks "Browse Templates", data is already available.
 */
import type { Template } from '~/types/template';

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const STALE_AFTER_MS = 2 * 60 * 1000; // Consider stale after 2 minutes (background refresh)

interface CachedTemplates {
    data: Template[];
    timestamp: number;
}

let cached: CachedTemplates | null = null;

export const templateCache = {
    get(): Template[] | null {
        if (!cached) return null;

        const age = Date.now() - cached.timestamp;
        if (age > CACHE_TTL_MS) {
            cached = null;
            return null;
        }

        return cached.data;
    },

    set(templates: Template[]): void {
        cached = {
            data: templates,
            timestamp: Date.now(),
        };
    },

    isStale(): boolean {
        if (!cached) return true;
        return Date.now() - cached.timestamp > STALE_AFTER_MS;
    },

    clear(): void {
        cached = null;
    },
};

let prefetchPromise: Promise<void> | null = null;

/**
 * Prefetch templates in the background.
 * Call this on the home page so templates are ready when user navigates.
 * Safe to call multiple times — only the first call triggers a fetch.
 */
export function prefetchTemplates(): void {
    // Skip during SSR
    if (typeof window === 'undefined') return;

    // Already have fresh data
    if (cached && !templateCache.isStale()) return;

    // Already fetching
    if (prefetchPromise) return;

    prefetchPromise = (async () => {
        try {
            const url = new URL(`${window.location.origin}/api/templates/list`);
            const response = await fetch(url.toString());
            const data = (await response.json()) as any;

            if (data.templates && Array.isArray(data.templates)) {
                templateCache.set(data.templates);
            }
        } catch (err) {
            console.warn('[templateCacheClient] Prefetch failed:', err);
        } finally {
            prefetchPromise = null;
        }
    })();
}
