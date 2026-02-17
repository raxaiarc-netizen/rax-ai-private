/**
 * Monaco Editor Web Workers Configuration
 * Sets up the worker environment for Monaco Editor to enable features like
 * TypeScript IntelliSense, JSON validation, CSS/HTML support, etc.
 */

export function setupMonacoWorkers() {
  if (typeof window === 'undefined') {
    return; // Only run in browser
  }

  // @ts-ignore - Monaco environment global
  window.MonacoEnvironment = {
    getWorker(_moduleId: any, label: string) {
      const getWorkerModule = (moduleUrl: string, label: string) => {
        return new Worker(self.MonacoEnvironment.getWorkerUrl(moduleUrl), {
          name: label,
          type: 'module',
        });
      };

      switch (label) {
        case 'json':
          return getWorkerModule('/monaco-editor/esm/vs/language/json/json.worker?worker', 'json');
        case 'css':
        case 'scss':
        case 'less':
          return getWorkerModule('/monaco-editor/esm/vs/language/css/css.worker?worker', 'css');
        case 'html':
        case 'handlebars':
        case 'razor':
          return getWorkerModule('/monaco-editor/esm/vs/language/html/html.worker?worker', 'html');
        case 'typescript':
        case 'javascript':
          return getWorkerModule('/monaco-editor/esm/vs/language/typescript/ts.worker?worker', 'typescript');
        default:
          return getWorkerModule('/monaco-editor/esm/vs/editor/editor.worker?worker', 'editor');
      }
    },
  };
}
