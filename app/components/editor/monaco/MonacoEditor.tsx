import { useEffect, useRef } from 'react';
import Editor, { type Monaco, type OnMount } from '@monaco-editor/react';
import type * as monacoEditor from 'monaco-editor';
import type { Theme } from '~/types/theme';
import { BinaryContent } from '../codemirror/BinaryContent';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('MonacoEditor');

export interface EditorDocument {
  value: string;
  isBinary: boolean;
  filePath: string;
  scroll?: ScrollPosition;
}

export interface ScrollPosition {
  top?: number;
  left?: number;
  line?: number;
  column?: number;
}

export interface EditorSettings {
  fontSize?: string;
  gutterFontSize?: string;
  tabSize?: number;
}

export interface EditorUpdate {
  content: string;
  selection?: any;
}

interface Props {
  theme: Theme;
  doc?: EditorDocument;
  editable?: boolean;
  onChange?: (update: EditorUpdate) => void;
  onSave?: () => void;
  onScroll?: (position: ScrollPosition) => void;
  settings?: EditorSettings;
  className?: string;
  autoFocusOnDocumentChange?: boolean;
  onReady?: () => void;
}

export function MonacoEditor({
  theme,
  doc,
  editable = true,
  onChange,
  onSave,
  onScroll,
  settings,
  className,
  autoFocusOnDocumentChange = true,
  onReady,
}: Props) {
  const editorRef = useRef<monacoEditor.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const hasCalledReady = useRef(false);

  const handleEditorDidMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    // Call onReady callback once Monaco is fully mounted
    if (onReady && !hasCalledReady.current) {
      hasCalledReady.current = true;
      onReady();
      logger.info('Monaco Editor is ready');
    }

    // Configure Monaco themes
    monaco.editor.defineTheme('rax-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '6A9955' },
        { token: 'string', foreground: 'CE9178' },
        { token: 'keyword', foreground: '569CD6' },
        { token: 'number', foreground: 'B5CEA8' },
        { token: 'type', foreground: '4EC9B0' },
        { token: 'class', foreground: '4EC9B0' },
        { token: 'function', foreground: 'DCDCAA' },
        { token: 'variable', foreground: '9CDCFE' },
      ],
      colors: {
        'editor.background': '#1E1E1E',
        'editor.foreground': '#D4D4D4',
        'editor.lineHighlightBackground': '#2A2A2A',
        'editorCursor.foreground': '#AEAFAD',
        'editor.selectionBackground': '#264F78',
        'editor.inactiveSelectionBackground': '#3A3D41',
      },
    });

    monaco.editor.defineTheme('rax-light', {
      base: 'vs',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '008000' },
        { token: 'string', foreground: 'A31515' },
        { token: 'keyword', foreground: '0000FF' },
        { token: 'number', foreground: '098658' },
        { token: 'type', foreground: '267F99' },
        { token: 'class', foreground: '267F99' },
        { token: 'function', foreground: '795E26' },
        { token: 'variable', foreground: '001080' },
      ],
      colors: {
        'editor.background': '#FFFFFF',
        'editor.foreground': '#000000',
        'editor.lineHighlightBackground': '#F5F5F5',
        'editorCursor.foreground': '#000000',
        'editor.selectionBackground': '#ADD6FF',
        'editor.inactiveSelectionBackground': '#E5EBF1',
      },
    });

    // Set initial theme
    monaco.editor.setTheme(theme === 'dark' ? 'rax-dark' : 'rax-light');

    // Add save keyboard shortcut (Cmd+S / Ctrl+S)
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      onSave?.();
    });

    // Track scroll position
    editor.onDidScrollChange((e) => {
      if (onScroll) {
        const position = editor.getPosition();
        onScroll({
          top: e.scrollTop,
          left: e.scrollLeft,
          line: position?.lineNumber,
          column: position?.column,
        });
      }
    });

    // Restore scroll position
    if (doc?.scroll) {
      if (doc.scroll.line !== undefined) {
        editor.revealLineInCenter(doc.scroll.line);
        if (doc.scroll.column !== undefined) {
          editor.setPosition({
            lineNumber: doc.scroll.line,
            column: doc.scroll.column,
          });
        }
      }
    }

    // Auto focus if needed
    if (autoFocusOnDocumentChange) {
      editor.focus();
    }

    logger.info('Monaco Editor mounted');
  };

  const handleChange = (value: string | undefined) => {
    if (value !== undefined && editable && onChange) {
      onChange({
        content: value,
        selection: editorRef.current?.getSelection(),
      });
    }
  };

  // Update theme when it changes
  useEffect(() => {
    if (monacoRef.current && editorRef.current) {
      monacoRef.current.editor.setTheme(theme === 'dark' ? 'rax-dark' : 'rax-light');
    }
  }, [theme]);

  // Update readonly state
  useEffect(() => {
    if (editorRef.current) {
      editorRef.current.updateOptions({
        readOnly: !editable,
      });
    }
  }, [editable]);

  // Focus on document change
  useEffect(() => {
    if (autoFocusOnDocumentChange && editorRef.current && doc) {
      editorRef.current.focus();
    }
  }, [doc?.filePath, autoFocusOnDocumentChange]);

  // Handle binary files (must be after all hooks to avoid "fewer hooks" error)
  if (doc?.isBinary) {
    return <BinaryContent />;
  }

  const language = getLanguageFromPath(doc?.filePath || '');
  const fontSize = settings?.fontSize ? parseInt(settings.fontSize) : 14;
  const tabSize = settings?.tabSize ?? 2;

  return (
    <div className={className} style={{ width: '100%', height: '100%' }}>
      <Editor
        height="100%"
        language={language}
        value={doc?.value ?? ''}
        theme={theme === 'dark' ? 'rax-dark' : 'rax-light'}
        onChange={handleChange}
        onMount={handleEditorDidMount}
        options={{
          readOnly: !editable,
          fontSize,
          fontFamily: 'Menlo, Monaco, "Courier New", monospace',
          fontLigatures: true,
          lineNumbers: 'on',
          minimap: { enabled: true, maxColumn: 80 },
          scrollBeyondLastLine: false,
          wordWrap: 'on',
          automaticLayout: true,
          tabSize,
          insertSpaces: true,
          detectIndentation: true,
          folding: true,
          foldingStrategy: 'indentation',
          renderLineHighlight: 'all',
          scrollbar: {
            vertical: 'auto',
            horizontal: 'auto',
            useShadows: false,
            verticalScrollbarSize: 10,
            horizontalScrollbarSize: 10,
          },
          padding: { top: 16, bottom: 16 },
          smoothScrolling: true,
          cursorBlinking: 'smooth',
          cursorSmoothCaretAnimation: 'on',
          contextmenu: true,
          quickSuggestions: true,
          suggestOnTriggerCharacters: true,
          acceptSuggestionOnEnter: 'on',
          snippetSuggestions: 'inline',
          formatOnPaste: true,
          formatOnType: true,
          renderWhitespace: 'selection',
          renderControlCharacters: false,
          occurrencesHighlight: 'singleFile',
          selectionHighlight: true,
          bracketPairColorization: { enabled: true },
          guides: {
            bracketPairs: true,
            indentation: true,
          },
          stickyScroll: { enabled: true },
        }}
        loading={
          <div className="flex items-center justify-center h-full">
            <div className="text-rax-elements-textSecondary">Loading Monaco Editor...</div>
          </div>
        }
      />
    </div>
  );
}

// Helper function to map file extensions to Monaco languages
function getLanguageFromPath(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase();

  const languageMap: Record<string, string> = {
    // JavaScript/TypeScript
    js: 'javascript',
    jsx: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    mjs: 'javascript',
    cjs: 'javascript',

    // Web
    html: 'html',
    htm: 'html',
    css: 'css',
    scss: 'scss',
    sass: 'sass',
    less: 'less',

    // Data
    json: 'json',
    jsonc: 'json',
    xml: 'xml',
    yaml: 'yaml',
    yml: 'yaml',
    toml: 'toml',

    // Other languages
    py: 'python',
    rb: 'ruby',
    go: 'go',
    rs: 'rust',
    java: 'java',
    c: 'c',
    cpp: 'cpp',
    cc: 'cpp',
    cxx: 'cpp',
    h: 'cpp',
    hpp: 'cpp',
    cs: 'csharp',
    php: 'php',
    sh: 'shell',
    bash: 'shell',
    zsh: 'shell',
    sql: 'sql',
    md: 'markdown',
    markdown: 'markdown',
    txt: 'plaintext',
    log: 'plaintext',

    // Config files
    dockerfile: 'dockerfile',
    env: 'shell',
    gitignore: 'plaintext',
    eslintrc: 'json',
    prettierrc: 'json',
  };

  return languageMap[ext || ''] || 'plaintext';
}
