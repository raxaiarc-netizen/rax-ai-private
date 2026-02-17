import { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { workbenchStore } from '~/lib/stores/workbench';
import { path as pathUtils } from '~/utils/path';

export interface RouteInfo {
  path: string;
  label: string;
  file?: string;
}

/**
 * Hook to parse available routes from the project files
 * Supports various routing patterns:
 * - Next.js App Router (app directory)
 * - Next.js Pages Router (pages directory)
 * - React Router
 * - Remix routes
 * - Simple index.html
 */
export function useParseRouter(appId?: string): { routes: RouteInfo[] } {
  const files = useStore(workbenchStore.files);
  const [routes, setRoutes] = useState<RouteInfo[]>([]);

  useEffect(() => {
    const parsedRoutes: RouteInfo[] = [];
    const fileEntries = Object.entries(files);

    // Helper function to extract route from file path
    const extractRoute = (filePath: string, routingDir: string): string | null => {
      // Normalize the path
      const normalized = filePath.replace(/\\/g, '/');
      
      // Find the routing directory in the path
      const routingIndex = normalized.indexOf(`/${routingDir}/`);
      if (routingIndex === -1) return null;

      // Extract the part after the routing directory
      const afterRouting = normalized.substring(routingIndex + routingDir.length + 2);
      
      // Skip common non-route files
      if (afterRouting.match(/^(_|layout|error|loading|template|not-found)/)) {
        return null;
      }
      
      // Remove file extension and handle special files
      let routePath = afterRouting
        .replace(/\.(tsx?|jsx?|vue|svelte)$/, '')
        .replace(/\/index$/, '')
        .replace(/\/page$/, '')
        .replace(/\/route$/, '');

      // If the route path is just "home" or "index", treat it as root
      if (routePath === 'home' || routePath === 'index') {
        return '/';
      }

      // Handle dynamic routes
      routePath = routePath
        .replace(/\[\.\.\.(\w+)\]/g, ':$1*')  // [...slug] -> :slug*
        .replace(/\[(\w+)\]/g, ':$1');         // [id] -> :id

      // Ensure it starts with /
      return '/' + (routePath || '');
    };

    // Check for Next.js App Router
    const appRouterFiles = fileEntries.filter(([filePath, dirent]) => 
      dirent?.type === 'file' && 
      (filePath.includes('/app/') || filePath.includes('\\app\\')) &&
      /\/(page|layout|route)\.(tsx?|jsx?)$/.test(filePath)
    );

    if (appRouterFiles.length > 0) {
      appRouterFiles.forEach(([filePath]) => {
        const route = extractRoute(filePath, 'app');
        if (route !== null && !parsedRoutes.some(r => r.path === route)) {
          // Generate a better label
          let label = route === '/' ? 'Home' : route.split('/').filter(Boolean).pop() || route;
          // Capitalize and format label
          label = label.charAt(0).toUpperCase() + label.slice(1).replace(/-/g, ' ');
          
          parsedRoutes.push({
            path: route,
            label,
            file: filePath,
          });
        }
      });
    }

    // Check for Next.js Pages Router
    const pagesRouterFiles = fileEntries.filter(([filePath, dirent]) => 
      dirent?.type === 'file' && 
      (filePath.includes('/pages/') || filePath.includes('\\pages\\')) &&
      /\.(tsx?|jsx?)$/.test(filePath) &&
      !filePath.includes('_app.') &&
      !filePath.includes('_document.')
    );

    if (pagesRouterFiles.length > 0) {
      pagesRouterFiles.forEach(([filePath]) => {
        const route = extractRoute(filePath, 'pages');
        if (route !== null && !parsedRoutes.some(r => r.path === route)) {
          let label = route === '/' ? 'Home' : route.split('/').filter(Boolean).pop() || route;
          label = label.charAt(0).toUpperCase() + label.slice(1).replace(/-/g, ' ');
          
          parsedRoutes.push({
            path: route,
            label,
            file: filePath,
          });
        }
      });
    }

    // Check for Remix routes (app/routes directory)
    const remixRoutes = fileEntries.filter(([filePath, dirent]) =>
      dirent?.type === 'file' &&
      (filePath.includes('/routes/') || filePath.includes('\\routes\\')) &&
      /\.(tsx?|jsx?)$/.test(filePath)
    );

    if (remixRoutes.length > 0) {
      remixRoutes.forEach(([filePath]) => {
        const route = extractRoute(filePath, 'routes');
        if (route !== null && !parsedRoutes.some(r => r.path === route)) {
          let label = route === '/' ? 'Home' : route.split('/').filter(Boolean).pop() || route;
          label = label.charAt(0).toUpperCase() + label.slice(1).replace(/-/g, ' ');
          
          parsedRoutes.push({
            path: route,
            label,
            file: filePath,
          });
        }
      });
    }

    // Check for React Router or generic routing (src/pages or src/views)
    const reactRouterFiles = fileEntries.filter(([filePath, dirent]) =>
      dirent?.type === 'file' &&
      ((filePath.includes('/src/pages/') || filePath.includes('\\src\\pages\\')) ||
       (filePath.includes('/src/views/') || filePath.includes('\\src\\views\\'))) &&
      /\.(tsx?|jsx?)$/.test(filePath)
    );

    if (reactRouterFiles.length > 0) {
      reactRouterFiles.forEach(([filePath]) => {
        const route = extractRoute(filePath, 'pages') || extractRoute(filePath, 'views');
        if (route !== null && !parsedRoutes.some(r => r.path === route)) {
          let label = route === '/' ? 'Home' : route.split('/').filter(Boolean).pop() || route;
          label = label.charAt(0).toUpperCase() + label.slice(1).replace(/-/g, ' ');
          
          parsedRoutes.push({
            path: route,
            label,
            file: filePath,
          });
        }
      });
    }

    // If no routes found in any framework pattern, check for index.html or basic structure
    if (parsedRoutes.length === 0) {
      const hasIndexHtml = fileEntries.some(([filePath, dirent]) =>
        dirent?.type === 'file' && filePath.endsWith('/index.html')
      );

      if (hasIndexHtml) {
        parsedRoutes.push({
          path: '/',
          label: 'Home',
        });
      }
    }

    // Filter out routes that are just "home" if we already have root
    const hasRoot = parsedRoutes.some(r => r.path === '/');
    const filteredRoutes = parsedRoutes.filter(route => {
      // Remove /home route if we have root route - home is typically at /
      if (route.path === '/home' && hasRoot) {
        return false;
      }
      // Also filter out if the label is "Home" but path is not "/"
      if (route.label.toLowerCase() === 'home' && route.path !== '/') {
        return false;
      }
      return true;
    });

    // Sort routes by path
    filteredRoutes.sort((a, b) => {
      // Always put root route first
      if (a.path === '/') return -1;
      if (b.path === '/') return 1;
      return a.path.localeCompare(b.path);
    });

    // Always ensure we have at least the root route
    if (filteredRoutes.length === 0) {
      filteredRoutes.push({
        path: '/',
        label: 'Home',
      });
    }

    setRoutes(filteredRoutes);
  }, [files]);

  return { routes };
}
