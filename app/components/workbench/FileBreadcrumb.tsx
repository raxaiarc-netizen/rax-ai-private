import { memo } from 'react';
import type { FileMap } from '~/lib/stores/files';
import { classNames } from '~/utils/classNames';
import { WORK_DIR } from '~/utils/constants';
import { renderLogger } from '~/utils/logger';

const WORK_DIR_REGEX = new RegExp(`^${WORK_DIR.split('/').slice(0, -1).join('/').replaceAll('/', '\\/')}/`);

// Helper function to get file icon based on filename or extension (same as FileTree)
function getFileIcon(fileName: string): string {
  const lowerName = fileName.toLowerCase();
  
  // Check for specific filenames first
  const filenameMap: Record<string, string> = {
    // Package managers
    'package.json': 'i-ph:cube-light',
    'package-lock.json': 'i-ph:lock-simple-light',
    'pnpm-lock.yaml': 'i-ph:lock-simple-light',
    'yarn.lock': 'i-ph:lock-simple-light',
    
    // Config files
    'tsconfig.json': 'i-ph:file-ts-light',
    'tsconfig.app.json': 'i-ph:file-ts-light',
    'tsconfig.node.json': 'i-ph:file-ts-light',
    'vite.config.ts': 'i-ph:lightning-light',
    'vite.config.js': 'i-ph:lightning-light',
    'tailwind.config.js': 'i-ph:file-css-light',
    'tailwind.config.ts': 'i-ph:file-css-light',
    'postcss.config.js': 'i-ph:file-css-light',
    'eslint.config.js': 'i-ph:check-circle-light',
    '.prettierrc': 'i-ph:check-circle-light',
    '.eslintrc': 'i-ph:check-circle-light',
    '.eslintrc.json': 'i-ph:check-circle-light',
    
    // Git files
    '.gitignore': 'i-ph:git-branch-light',
    '.gitattributes': 'i-ph:git-branch-light',
    
    // Documentation
    'readme.md': 'i-ph:file-text-light',
    'readme': 'i-ph:file-text-light',
    'license': 'i-ph:file-text-light',
    'license.md': 'i-ph:file-text-light',
    
    // Environment
    '.env': 'i-ph:key-light',
    '.env.local': 'i-ph:key-light',
    '.env.development': 'i-ph:key-light',
    '.env.production': 'i-ph:key-light',
    
    // Other
    'index.html': 'i-ph:file-html-light',
  };
  
  if (filenameMap[lowerName]) {
    return filenameMap[lowerName];
  }
  
  // Then check by extension
  const extension = lowerName.split('.').pop() || '';
  
  const extensionMap: Record<string, string> = {
    // HTML/CSS
    'html': 'i-ph:file-html-light',
    'htm': 'i-ph:file-html-light',
    'css': 'i-ph:file-css-light',
    'scss': 'i-ph:file-css-light',
    'sass': 'i-ph:file-css-light',
    'less': 'i-ph:file-css-light',
    
    // JavaScript/TypeScript
    'js': 'i-ph:file-js-light',
    'mjs': 'i-ph:file-js-light',
    'cjs': 'i-ph:file-js-light',
    'jsx': 'i-ph:file-jsx-light',
    'ts': 'i-ph:file-ts-light',
    'mts': 'i-ph:file-ts-light',
    'cts': 'i-ph:file-ts-light',
    'tsx': 'i-ph:file-tsx-light',
    
    // Data formats
    'json': 'i-ph:brackets-curly-light',
    'yaml': 'i-ph:file-light',
    'yml': 'i-ph:file-light',
    'toml': 'i-ph:file-light',
    'xml': 'i-ph:code-light',
    
    // Documentation
    'md': 'i-ph:file-text-light',
    'mdx': 'i-ph:file-text-light',
    'txt': 'i-ph:file-text-light',
    
    // Images
    'png': 'i-ph:image-light',
    'jpg': 'i-ph:image-light',
    'jpeg': 'i-ph:image-light',
    'gif': 'i-ph:image-light',
    'svg': 'i-ph:image-light',
    'webp': 'i-ph:image-light',
    'ico': 'i-ph:image-light',
    
    // Other programming languages
    'py': 'i-ph:file-py-light',
    'java': 'i-ph:file-light',
    'c': 'i-ph:file-c-light',
    'cpp': 'i-ph:file-cpp-light',
    'go': 'i-ph:file-light',
    'rs': 'i-ph:file-light',
    'php': 'i-ph:file-light',
    'rb': 'i-ph:file-light',
    
    // Shell
    'sh': 'i-ph:terminal-window-light',
    'bash': 'i-ph:terminal-window-light',
    'zsh': 'i-ph:terminal-window-light',
    
    // Archives
    'zip': 'i-ph:file-zip-light',
    'tar': 'i-ph:file-zip-light',
    'gz': 'i-ph:file-zip-light',
    '7z': 'i-ph:file-zip-light',
  };
  
  return extensionMap[extension] || 'i-ph:file-light';
}

interface FileBreadcrumbProps {
  files?: FileMap;
  pathSegments?: string[];
  onFileSelect?: (filePath: string) => void;
}

export const FileBreadcrumb = memo<FileBreadcrumbProps>(({ files, pathSegments = [], onFileSelect }) => {
  renderLogger.trace('FileBreadcrumb');

  // Disabled dropdown functionality
  // const [activeIndex, setActiveIndex] = useState<number | null>(null);
  // const contextMenuRef = useRef<HTMLDivElement | null>(null);
  // const segmentRefs = useRef<(HTMLSpanElement | null)[]>([]);

  // const handleSegmentClick = (index: number) => {
  //   setActiveIndex((prevIndex) => (prevIndex === index ? null : index));
  // };

  // useEffect(() => {
  //   const handleOutsideClick = (event: MouseEvent) => {
  //     if (
  //       activeIndex !== null &&
  //       !contextMenuRef.current?.contains(event.target as Node) &&
  //       !segmentRefs.current.some((ref) => ref?.contains(event.target as Node))
  //     ) {
  //       setActiveIndex(null);
  //     }
  //   };

  //   document.addEventListener('mousedown', handleOutsideClick);

  //   return () => {
  //     document.removeEventListener('mousedown', handleOutsideClick);
  //   };
  // }, [activeIndex]);

  if (files === undefined || pathSegments.length === 0) {
    return null;
  }

  return (
    <div className="flex">
      {pathSegments.map((segment, index) => {
        const isLast = index === pathSegments.length - 1;

        const path = pathSegments.slice(0, index).join('/');

        if (!WORK_DIR_REGEX.test(path)) {
          return null;
        }

        return (
          <div key={index} className="relative flex items-center">
            <span
              className={classNames('flex items-center gap-1.5 shrink-0', {
                'text-rax-elements-textTertiary': !isLast,
                'text-rax-elements-textPrimary font-medium': isLast,
                'pr-4': isLast,
              })}
            >
              {isLast && (
                <div 
                  className={classNames('flex-shrink-0', getFileIcon(segment))}
                  style={{ width: '16px', height: '16px' }}
                />
              )}
              {segment}
            </span>
            {index > 0 && !isLast && <span className="i-ph:caret-right inline-block mx-1" />}
          </div>
        );
      })}
    </div>
  );
});
