import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'react-toastify';
import { compressImage } from '~/utils/imageCompression';

interface Category {
  id: string;
  name: string;
}

interface ComponentUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  editComponent?: any;
  viewMode?: boolean; // New prop for read-only viewing
  currentUserId?: string; // To determine if user can edit
  onSelectComponent?: (component: any) => void; // New prop for selecting component from library
}

export const ComponentUploadModal: React.FC<ComponentUploadModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  editComponent,
  viewMode = false,
  currentUserId,
  onSelectComponent,
}) => {
  // Determine if this component is editable
  const isEditable = !viewMode && (!editComponent || editComponent.creator_id === currentUserId || editComponent.creator?.id === currentUserId);
  const [fullComponent, setFullComponent] = useState<any>(null); // Store full component data with code
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [htmlCode, setHtmlCode] = useState('');
  const [cssCode, setCssCode] = useState('');
  const [jsCode, setJsCode] = useState('');
  const [isEmbeddedCss, setIsEmbeddedCss] = useState(true);
  const [useTailwind, setUseTailwind] = useState(false);
  const [usesHtml5, setUsesHtml5] = useState(false);
  const [externalCssUrls, setExternalCssUrls] = useState<string[]>([]);
  const [externalJsUrls, setExternalJsUrls] = useState<string[]>([]);
  const [usesReact, setUsesReact] = useState(false);
  const [usesFramer, setUsesFramer] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const fullscreenIframeRef = useRef<HTMLIFrameElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Thumbnail states
  const [thumbnailUrl, setThumbnailUrl] = useState<string>('');
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState<string>('');
  const [uploadingThumbnail, setUploadingThumbnail] = useState(false);
  const [capturingScreenshot, setCapturingScreenshot] = useState(false);
  const [captureMode, setCaptureMode] = useState(false);
  const [autoGenerating, setAutoGenerating] = useState(false);

  const [activeTab, setActiveTab] = useState<'details' | 'html' | 'css' | 'js'>('details');
  const [previewWidth, setPreviewWidth] = useState('100%');
  const [previewDarkMode, setPreviewDarkMode] = useState(false);
  const [previewBgColor, setPreviewBgColor] = useState('#e8e8e8');
  const [preferredTheme, setPreferredTheme] = useState<'light' | 'dark'>('light'); // Save theme preference

  // Auto-detect HTML5 features
  const detectHtml5Features = (html: string): boolean => {
    if (!html) return false;
    
    const htmlLower = html.toLowerCase();
    
    // HTML5 semantic tags
    const html5SemanticTags = [
      '<article', '<section', '<nav', '<header', '<footer', '<aside',
      '<main', '<figure', '<figcaption', '<time', '<mark', '<details',
      '<summary', '<dialog', '<meter', '<progress'
    ];
    
    // HTML5 form input types
    const html5InputTypes = [
      'type="email"', 'type="url"', 'type="number"', 'type="range"',
      'type="date"', 'type="time"', 'type="datetime-local"',
      'type="month"', 'type="week"', 'type="color"', 'type="search"',
      'type="tel"'
    ];
    
    // HTML5 media and graphics
    const html5MediaTags = [
      '<video', '<audio', '<canvas', '<svg', '<source', '<track'
    ];
    
    // HTML5 attributes
    const html5Attributes = [
      'placeholder=', 'required', 'pattern=', 'data-', 'contenteditable=',
      'draggable=', 'spellcheck=', 'autocomplete=', 'autofocus',
      'download=', 'hidden'
    ];
    
    // Check for any HTML5 features
    const hasSemanticTags = html5SemanticTags.some(tag => htmlLower.includes(tag));
    const hasInputTypes = html5InputTypes.some(type => htmlLower.includes(type));
    const hasMediaTags = html5MediaTags.some(tag => htmlLower.includes(tag));
    const hasAttributes = html5Attributes.some(attr => htmlLower.includes(attr));
    
    return hasSemanticTags || hasInputTypes || hasMediaTags || hasAttributes;
  };

  // Auto-detect React usage
  const detectReactUsage = (html: string, js: string): boolean => {
    if (!html && !js) return false;
    
    const combined = (html + js).toLowerCase();
    
    // React patterns
    const reactPatterns = [
      'react.', 'reactdom.', 'usestate', 'useeffect', 'useref',
      'classname=', 'onclick=', 'onchange=', 'jsx', 'createelement'
    ];
    
    return reactPatterns.some(pattern => combined.includes(pattern));
  };

  // Auto-detect Framer Motion usage
  const detectFramerUsage = (html: string, js: string): boolean => {
    if (!html && !js) return false;
    
    const combined = (html + js).toLowerCase();
    
    // Framer patterns
    const framerPatterns = [
      'framer-motion', 'motion.', 'animate=', 'initial=', 
      'transition=', 'variants=', 'framer'
    ];
    
    return framerPatterns.some(pattern => combined.includes(pattern));
  };

  // Auto-detect Tailwind CSS usage
  const detectTailwindUsage = (html: string, css: string): boolean => {
    if (!html && !css) return false;
    
    const combined = html + css;
    
    // Common Tailwind utility patterns
    const tailwindPatterns = [
      // Layout & Display
      /\b(flex|grid|block|inline|hidden)\b/,
      /\b(flex-row|flex-col|grid-cols-\d+)\b/,
      
      // Spacing
      /\b[mp][xytblr]?-\d+\b/, // margin/padding utilities like mx-4, p-2, mt-8
      /\bgap-\d+\b/,
      /\bspace-[xy]-\d+\b/,
      
      // Sizing
      /\b[wh]-(\d+|full|screen|auto|fit)\b/, // width/height utilities
      /\bmax-[wh]-\w+\b/,
      /\bmin-[wh]-\w+\b/,
      
      // Colors
      /\b(bg|text|border)-(red|blue|green|yellow|purple|pink|gray|black|white|indigo|cyan|orange|teal|lime|amber|emerald|sky|violet|fuchsia|rose|slate|zinc|neutral|stone)-\d{2,3}\b/,
      /\b(bg|text|border)-\w+\/\d+\b/, // opacity variants like bg-black/50
      
      // Typography
      /\btext-(xs|sm|base|lg|xl|\dxl)\b/,
      /\bfont-(thin|light|normal|medium|semibold|bold|extrabold|black)\b/,
      /\b(tracking|leading)-\w+\b/,
      
      // Borders & Rounded
      /\brounded(-\w+)?\b/,
      /\bborder(-[tblr])?(-\d+)?\b/,
      
      // Effects
      /\bshadow(-\w+)?\b/,
      /\bopacity-\d+\b/,
      /\bhover:\w+/,
      /\btransition(-\w+)?\b/,
      
      // Positioning
      /\b(absolute|relative|fixed|sticky)\b/,
      /\b(top|right|bottom|left|inset)-\w+\b/,
      
      // Tailwind-specific
      /\btailwind\b/i,
      /cdn\.tailwindcss\.com/i,
    ];
    
    // Check if multiple Tailwind patterns are present
    const matchCount = tailwindPatterns.filter(pattern => pattern.test(combined)).length;
    
    // Require at least 3 different Tailwind patterns to confirm it's using Tailwind
    return matchCount >= 3;
  };

  // Extract external URLs from HTML
  const extractExternalUrls = (html: string) => {
    if (!html) return { cssUrls: [], jsUrls: [] };
    
    const cssUrls: string[] = [];
    const jsUrls: string[] = [];
    
    // Extract CSS URLs
    const cssRegex = /<link[^>]+href=["']([^"']+\.css[^"']*)["']/gi;
    let match;
    while ((match = cssRegex.exec(html)) !== null) {
      if (match[1] && !cssUrls.includes(match[1])) {
        cssUrls.push(match[1]);
      }
    }
    
    // Extract JS URLs
    const jsRegex = /<script[^>]+src=["']([^"']+\.(?:js|mjs)[^"']*)["']/gi;
    while ((match = jsRegex.exec(html)) !== null) {
      if (match[1] && !jsUrls.includes(match[1])) {
        jsUrls.push(match[1]);
      }
    }
    
    return { cssUrls, jsUrls };
  };

  useEffect(() => {
    if (isOpen) {
      fetchCategories();
      
      // Populate form if editing/viewing
      if (editComponent) {
        // If html_code is missing, fetch the full component data
        // (List API doesn't include html_code/css_code for performance)
        if (!editComponent.html_code && editComponent.component_code) {
          console.log('Fetching full component data for:', editComponent.component_code);
          setLoading(true);
          fetch(`/api/components/get/${editComponent.component_code}`, {
            credentials: 'include',
          })
            .then(res => res.json())
            .then(data => {
              if (data.component) {
                const fetchedComponent = data.component;
                setFullComponent(fetchedComponent); // Store full component data
                setName(fetchedComponent.name);
                setDescription(fetchedComponent.description || '');
                setCategoryId(fetchedComponent.category_id || '');
                setHtmlCode(fetchedComponent.html_code || '');
                setCssCode(fetchedComponent.css_code || '');
                setJsCode(fetchedComponent.js_code || '');
                setIsEmbeddedCss(fetchedComponent.is_embedded_css);
                setUseTailwind(fetchedComponent.use_tailwind || false);
                setUsesHtml5(fetchedComponent.uses_html5 || false);
                setExternalCssUrls(fetchedComponent.external_css_urls || []);
                setExternalJsUrls(fetchedComponent.external_js_urls || []);
                setUsesReact(fetchedComponent.uses_react || false);
                setUsesFramer(fetchedComponent.uses_framer || false);
                setThumbnailUrl(fetchedComponent.thumbnail_url || '');
                setThumbnailPreview(fetchedComponent.thumbnail_url || '');
                
                // Load preferred theme
                const theme = fetchedComponent.preferred_theme || 'light';
                setPreferredTheme(theme);
                setPreviewDarkMode(theme === 'dark');
                setPreviewBgColor(theme === 'dark' ? '#121212' : '#e8e8e8');
              }
            })
            .catch(error => {
              console.error('Error fetching full component:', error);
              toast.error('Failed to load component details');
            })
            .finally(() => {
              setLoading(false);
            });
        } else {
          // Component already has full data
          setFullComponent(editComponent); // Store full component data
          setName(editComponent.name);
          setDescription(editComponent.description || '');
          setCategoryId(editComponent.category_id || '');
          setHtmlCode(editComponent.html_code || '');
          setCssCode(editComponent.css_code || '');
          setJsCode(editComponent.js_code || '');
          setIsEmbeddedCss(editComponent.is_embedded_css);
          setUseTailwind(editComponent.use_tailwind || false);
          setUsesHtml5(editComponent.uses_html5 || false);
          setExternalCssUrls(editComponent.external_css_urls || []);
          setExternalJsUrls(editComponent.external_js_urls || []);
          setUsesReact(editComponent.uses_react || false);
          setUsesFramer(editComponent.uses_framer || false);
          setThumbnailUrl(editComponent.thumbnail_url || '');
          setThumbnailPreview(editComponent.thumbnail_url || '');
          
          // Load preferred theme
          const theme = (editComponent as any).preferred_theme || 'light';
          setPreferredTheme(theme);
          setPreviewDarkMode(theme === 'dark');
          setPreviewBgColor(theme === 'dark' ? '#121212' : '#e8e8e8');
        }
      }
    } else {
      // Reset form when closed
      setFullComponent(null);
      setName('');
      setDescription('');
      setCategoryId('');
      setHtmlCode('');
      setCssCode('');
      setJsCode('');
      setIsEmbeddedCss(true);
      setUseTailwind(false);
      setUsesHtml5(false);
      setExternalCssUrls([]);
      setExternalJsUrls([]);
      setUsesReact(false);
      setUsesFramer(false);
      setIsFullscreen(false);
      setThumbnailUrl('');
      setThumbnailFile(null);
      setThumbnailPreview('');
    }
  }, [isOpen, editComponent]);

  // Auto-detect features when HTML/JS/CSS code changes
  useEffect(() => {
    if (htmlCode || jsCode || cssCode) {
      const hasHtml5 = detectHtml5Features(htmlCode);
      setUsesHtml5(hasHtml5);
      
      const hasReact = detectReactUsage(htmlCode, jsCode);
      setUsesReact(hasReact);
      
      const hasFramer = detectFramerUsage(htmlCode, jsCode);
      setUsesFramer(hasFramer);
      
      const hasTailwind = detectTailwindUsage(htmlCode, cssCode);
      setUseTailwind(hasTailwind);
      
      // Extract external URLs
      const { cssUrls, jsUrls } = extractExternalUrls(htmlCode);
      if (cssUrls.length > 0) setExternalCssUrls(cssUrls);
      if (jsUrls.length > 0) setExternalJsUrls(jsUrls);
    } else {
      setUsesHtml5(false);
      setUsesReact(false);
      setUsesFramer(false);
      setUseTailwind(false);
    }
  }, [htmlCode, jsCode, cssCode]);

  const fetchCategories = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/component-categories/list', {
        credentials: 'include',
      });
      const data = await response.json();
      if (data.categories) {
        setCategories(data.categories);
      } else {
        setCategories([]); // Ensure categories is always an array
      }
    } catch (error) {
      console.error('Error fetching categories:', error);
      setCategories([]); // Ensure categories is always an array on error
    } finally {
      setLoading(false);
    }
  };

  // Handle file selection for thumbnail
  const handleThumbnailFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    // Validate file type
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
    if (!validTypes.includes(file.type)) {
      toast.error('Invalid file type. Only JPEG, PNG, WebP, and GIF are allowed.');
      return;
    }

    // Validate file size (max 10MB for initial upload, will be compressed)
    const maxSize = 10 * 1024 * 1024; // 10MB
    if (file.size > maxSize) {
      toast.error('File size too large. Maximum 10MB allowed.');
      return;
    }

    try {
      // Compress the image to max 800KB with YouTube-quality settings (1920x1080, 92% quality)
      const compressedDataUrl = await compressImage(file, 800, 1920, 1080);
      
      // Set the compressed image
      setThumbnailPreview(compressedDataUrl);
      setThumbnailFile(null); // Clear file since we're using data URL now
    } catch (error) {
      console.error('Error compressing image:', error);
      toast.error('Failed to process image. Please try another file.');
    }
  };

  // Upload thumbnail file or data URL
  const uploadThumbnailFile = async (componentId?: string): Promise<string | null> => {
    // If we have a data URL preview (from compression), use the screenshot upload endpoint
    if (thumbnailPreview && thumbnailPreview.startsWith('data:image')) {
      return uploadScreenshot(componentId);
    }
    
    // Otherwise, if we have an original file (shouldn't happen after compression), upload it
    if (!thumbnailFile) {
      return thumbnailUrl || null;
    }

    setUploadingThumbnail(true);
    try {
      const formData = new FormData();
      formData.append('file', thumbnailFile);
      if (componentId) {
        formData.append('componentId', componentId);
      }

      const response = await fetch('/api/components/upload-thumbnail', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });

      const data = await response.json();

      if (response.ok && data.thumbnailUrl) {
        return data.thumbnailUrl;
      } else {
        toast.error(data.error || 'Failed to upload thumbnail');
        return null;
      }
    } catch (error) {
      console.error('Error uploading thumbnail:', error);
      toast.error('Failed to upload thumbnail');
      return null;
    } finally {
      setUploadingThumbnail(false);
    }
  };

  // Enter capture mode - open fullscreen preview
  const captureScreenshot = () => {
    // Open fullscreen preview in capture mode
    setIsFullscreen(true);
    setCaptureMode(true);
    
    toast.info('Scroll to find the perfect frame, then click the capture button', { autoClose: 4000 });
  };

  // Actually capture the screenshot using native Screen Capture API
  const performCapture = async () => {
    setCapturingScreenshot(true);
    
    try {
      // Check if Screen Capture API is supported
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        toast.error('Screen capture is not supported in your browser');
        setCapturingScreenshot(false);
        return;
      }

      toast.info('Select the preview window/tab when prompted', { autoClose: 3000 });

      // Request screen capture permission
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        } as MediaTrackConstraints,
        audio: false,
      });

      // Create video element to capture frame
      const video = document.createElement('video');
      video.srcObject = stream;
      video.autoplay = true;
      video.muted = true;

      // Wait for video to be ready
      await new Promise<void>((resolve) => {
        video.onloadedmetadata = () => {
          video.play();
          resolve();
        };
      });

      // Wait a bit for first frame to render
      await new Promise(resolve => setTimeout(resolve, 500));

      // Create canvas and capture the frame
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not get canvas context');
      }

      // Draw the video frame to canvas
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      // Convert to data URL
      const imageData = canvas.toDataURL('image/png', 0.95);

      // Stop all tracks to end screen sharing
      stream.getTracks().forEach(track => track.stop());

      // Clean up
      video.srcObject = null;

      // Compress the captured screenshot to YouTube-quality (800KB max, 1920x1080, 92% quality)
      const compressedImageData = await compressImage(imageData, 800, 1920, 1080);

      // Close fullscreen and set the compressed screenshot
      setIsFullscreen(false);
      setCaptureMode(false);
      setThumbnailPreview(compressedImageData);
      setThumbnailFile(null);
      
      setCapturingScreenshot(false);
      toast.success('Screenshot captured!');

    } catch (error: any) {
      console.error('Error capturing screenshot:', error);
      setCapturingScreenshot(false);
      
      // Handle different error cases
      if (error.name === 'NotAllowedError') {
        toast.info('Screen capture was cancelled. Try again or upload a file instead.');
      } else if (error.name === 'NotSupportedError') {
        toast.error('Screen capture is not supported in your browser');
      } else {
        toast.error('Failed to capture screenshot. Try uploading a file instead.');
      }
    }
  };

  // Upload screenshot
  const uploadScreenshot = async (componentId?: string): Promise<string | null> => {
    if (!thumbnailPreview || !thumbnailPreview.startsWith('data:image')) {
      return thumbnailUrl || null;
    }

    setUploadingThumbnail(true);
    try {
      const response = await fetch('/api/components/capture-screenshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          imageData: thumbnailPreview,
          componentId: componentId,
        }),
      });

      const data = await response.json();

      if (response.ok && data.thumbnailUrl) {
        return data.thumbnailUrl;
      } else {
        toast.error(data.error || 'Failed to upload screenshot');
        return null;
      }
    } catch (error) {
      console.error('Error uploading screenshot:', error);
      toast.error('Failed to upload screenshot');
      return null;
    } finally {
      setUploadingThumbnail(false);
    }
  };

  // Auto-generate component metadata using AI
  const handleAutoGenerate = async () => {
    if (!htmlCode.trim()) {
      toast.error('Please add HTML code first');
      return;
    }

    setAutoGenerating(true);
    try {
      const response = await fetch('/api/components/auto-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          html_code: htmlCode,
          css_code: cssCode,
          js_code: jsCode,
        }),
      });

      const data = await response.json();

      if (response.ok) {
        // Set the generated data
        if (data.name) {
          setName(data.name);
        }
        if (data.description) {
          setDescription(data.description);
        }
        if (data.category) {
          // Find matching category by name
          const matchingCategory = categories.find(
            cat => cat.name.toLowerCase() === data.category.toLowerCase()
          );
          if (matchingCategory) {
            setCategoryId(matchingCategory.id);
          }
        }
        toast.success('Metadata generated successfully!');
      } else {
        toast.error(data.error || 'Failed to generate metadata');
      }
    } catch (error) {
      console.error('Error auto-generating:', error);
      toast.error('Failed to generate metadata');
    } finally {
      setAutoGenerating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validation
    if (!name.trim() || name.length < 3 || name.length > 100) {
      toast.error('Name must be between 3 and 100 characters');
      return;
    }

    if (!htmlCode.trim()) {
      toast.error('HTML code is required');
      return;
    }

    setSubmitting(true);

    try {
      // Upload thumbnail if needed (it's already compressed)
      let finalThumbnailUrl = thumbnailUrl;
      if (thumbnailPreview && thumbnailPreview.startsWith('data:image')) {
        const uploadedUrl = await uploadScreenshot(editComponent?.id);
        if (uploadedUrl) {
          finalThumbnailUrl = uploadedUrl;
        }
      } else if (thumbnailFile) {
        // Fallback for any non-compressed files (shouldn't happen)
        const uploadedUrl = await uploadThumbnailFile(editComponent?.id);
        if (uploadedUrl) {
          finalThumbnailUrl = uploadedUrl;
        }
      }

      // Create or update component
      const endpoint = editComponent 
        ? `/api/components/update/${editComponent.id}`
        : '/api/components/create';
      
      const method = editComponent ? 'PATCH' : 'POST';

      const response = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include', // Ensure cookies are sent with the request
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          category_id: categoryId || null,
          html_code: htmlCode,
          css_code: cssCode || null,
          js_code: jsCode || null,
          is_embedded_css: isEmbeddedCss,
          use_tailwind: useTailwind,
          uses_html5: usesHtml5,
          external_css_urls: (externalCssUrls?.length || 0) > 0 ? externalCssUrls : null,
          external_js_urls: (externalJsUrls?.length || 0) > 0 ? externalJsUrls : null,
          uses_react: usesReact,
          uses_framer: usesFramer,
          thumbnail_url: finalThumbnailUrl || null,
          preferred_theme: preferredTheme, // Save the preferred theme
        }),
      });

      const data = await response.json();

      if (response.ok) {
        toast.success(editComponent ? 'Component updated!' : 'Component created!');
        onSuccess?.();
        onClose();
      } else {
        toast.error(data.error || 'Failed to save component');
      }
    } catch (error) {
      console.error('Error saving component:', error);
      toast.error('Failed to save component');
    } finally {
      setSubmitting(false);
    }
  };

  // Function to toggle theme and update HTML code
  const handleThemeToggle = (isDark: boolean) => {
    setPreviewDarkMode(isDark);
    setPreferredTheme(isDark ? 'dark' : 'light');
    
    // Update background color
    if (isDark) {
      if (previewBgColor === '#e8e8e8' || previewBgColor === '#ffffff') {
        setPreviewBgColor('#121212');
      }
    } else {
      if (previewBgColor === '#121212' || previewBgColor === '#000000') {
        setPreviewBgColor('#e8e8e8');
      }
    }
    
    // If editing and has Tailwind or is full HTML, update the code
    if (isEditable && htmlCode) {
      // Check if it's a full HTML document
      const isFullDocument = /^\s*<!DOCTYPE\s+html/i.test(htmlCode) || /^\s*<html/i.test(htmlCode);
      
      if (isFullDocument) {
        // Update HTML tag with dark class
        let updatedHtml = htmlCode;
        
        // Handle class attribute for dark mode on html tag
        if (updatedHtml.includes('<html')) {
          updatedHtml = updatedHtml.replace(
            /<html([^>]*)>/i,
            (match, attrs) => {
              let newAttrs = attrs;
              
              if (attrs.includes('class=')) {
                // Modify existing class attribute
                if (isDark) {
                  // Add dark class if not present
                  newAttrs = attrs.replace(/class="([^"]*)"/, (m: string, classes: string) => {
                    const classList = classes.trim().split(/\s+/);
                    if (!classList.includes('dark')) {
                      classList.push('dark');
                    }
                    return `class="${classList.join(' ')}"`;
                  });
                } else {
                  // Remove dark class if present
                  newAttrs = attrs.replace(/class="([^"]*)"/, (m: string, classes: string) => {
                    const classList = classes.trim().split(/\s+/).filter((c: string) => c !== 'dark');
                    return classList.length > 0 ? `class="${classList.join(' ')}"` : '';
                  });
                }
              } else if (isDark) {
                // Add class attribute with dark
                newAttrs = attrs + ' class="dark"';
              }
              
              return `<html${newAttrs}>`;
            }
          );
          
          setHtmlCode(updatedHtml);
        }
      } else if (useTailwind) {
        // For Tailwind snippets, we can add a wrapper div with dark class
        // Check if there's already a root element with classes
        const hasRootElement = /^<(\w+)([^>]*)>/i.test(htmlCode.trim());
        
        if (hasRootElement && htmlCode.trim().match(/^<(\w+)([^>]*)\s+class=/i)) {
          // Root element has classes, modify them
          let updatedHtml = htmlCode;
          updatedHtml = updatedHtml.replace(
            /^(<\w+[^>]*\s+class=")([^"]*)/i,
            (match, prefix, classes) => {
              const classList = classes.trim().split(/\s+/);
              if (isDark) {
                if (!classList.includes('dark')) {
                  classList.unshift('dark');
                }
              } else {
                const index = classList.indexOf('dark');
                if (index > -1) {
                  classList.splice(index, 1);
                }
              }
              return prefix + classList.join(' ');
            }
          );
          setHtmlCode(updatedHtml);
        }
      }
    }
  };

  // Color theme transformation mappings
  const colorMappings = {
    // Tailwind text colors
    'text-slate-50': 'text-slate-950',
    'text-slate-100': 'text-slate-900',
    'text-slate-200': 'text-slate-800',
    'text-slate-300': 'text-slate-700',
    'text-slate-400': 'text-slate-600',
    'text-white': 'text-black',
    'text-gray-50': 'text-gray-950',
    'text-gray-100': 'text-gray-900',
    'text-gray-200': 'text-gray-800',
    'text-gray-300': 'text-gray-700',
    'text-gray-400': 'text-gray-600',
    
    // Tailwind background colors
    'bg-slate-900': 'bg-slate-100',
    'bg-slate-950': 'bg-slate-50',
    'bg-slate-800': 'bg-slate-200',
    'bg-slate-700': 'bg-slate-300',
    'bg-slate-600': 'bg-slate-400',
    'bg-black': 'bg-white',
    'bg-gray-900': 'bg-gray-100',
    'bg-gray-950': 'bg-gray-50',
    'bg-gray-800': 'bg-gray-200',
    'bg-gray-700': 'bg-gray-300',
    'bg-gray-600': 'bg-gray-400',
    
    // Tailwind gradients
    'from-slate-900': 'from-slate-100',
    'to-slate-900': 'to-slate-100',
    'via-slate-900': 'via-slate-100',
    'from-slate-950': 'from-slate-50',
    'to-slate-950': 'to-slate-50',
    'via-slate-950': 'via-slate-50',
    'from-slate-900/70': 'from-slate-100/70',
    'to-slate-900/70': 'to-slate-100/70',
    
    // Tailwind borders
    'border-white/10': 'border-black/10',
    'border-white/20': 'border-black/20',
    'border-white/30': 'border-black/30',
    'border-white': 'border-black',
    'border-slate-700': 'border-slate-300',
    'border-slate-800': 'border-slate-200',
    
    // CSS hex colors (common dark theme colors)
    '#0f172a': '#f8fafc', // slate-950 → slate-50
    '#1e293b': '#e2e8f0', // slate-900 → slate-100
    '#334155': '#cbd5e1', // slate-700 → slate-300
    '#64748b': '#475569', // slate-500 → slate-600
    '#000000': '#ffffff',
    '#111111': '#eeeeee',
    '#1a1a1a': '#e6e6e6',
    '#222222': '#dddddd',
    
    // Ring colors
    'ring-white/10': 'ring-black/10',
    'ring-white/20': 'ring-black/20',
    
    // Shadow colors (simplified - keeping shadow but changing glow/tint)
    'shadow-slate-900': 'shadow-slate-100',
    'shadow-slate-950': 'shadow-slate-50',
  };

  // Create reverse mapping (light → dark)
  const reverseColorMappings = Object.fromEntries(
    Object.entries(colorMappings).map(([dark, light]) => [light, dark])
  );

  // Transform colors in code based on preview mode
  const transformColors = (code: string, isDarkMode: boolean): string => {
    if (!code) return code;
    
    const mappings = isDarkMode ? colorMappings : reverseColorMappings;
    let transformed = code;
    
    // Sort by length (longest first) to avoid partial replacements
    const sortedMappings = Object.entries(mappings).sort(
      ([a], [b]) => b.length - a.length
    );
    
    for (const [from, to] of sortedMappings) {
      // For Tailwind classes, match whole words with word boundaries
      if (from.startsWith('text-') || from.startsWith('bg-') || 
          from.startsWith('border-') || from.startsWith('from-') || 
          from.startsWith('to-') || from.startsWith('via-') || 
          from.startsWith('ring-') || from.startsWith('shadow-')) {
        // Match class in class attribute or className
        const regex = new RegExp(`\\b${from.replace(/\//g, '\\/')}\\b`, 'g');
        transformed = transformed.replace(regex, to);
      } else {
        // For hex colors and other CSS values
        const regex = new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        transformed = transformed.replace(regex, to);
      }
    }
    
    return transformed;
  };

  // Generate preview content
  const getPreviewContent = () => {
    // Transform colors based on preview mode (inverted because we're transforming TO the mode)
    // When previewDarkMode is false (light mode), transform dark colors to light
    // When previewDarkMode is true (dark mode), transform light colors to dark (or keep dark as is)
    const transformedHtmlCode = transformColors(htmlCode, !previewDarkMode);
    const transformedCssCode = transformColors(cssCode, !previewDarkMode);
    
    // Check if htmlCode is a full HTML document
    const isFullDocument = /^\s*<!DOCTYPE\s+html/i.test(htmlCode) || /^\s*<html/i.test(htmlCode);
    
    if (isFullDocument) {
      // For full HTML documents, handle dark mode and background
      let modifiedHtml = transformedHtmlCode;
      
      // Handle dark mode class on html tag
      modifiedHtml = modifiedHtml.replace(
        /<html([^>]*)>/i,
        (match, attrs) => {
          let newAttrs = attrs;
          
          // Handle class attribute for dark mode
          if (attrs.includes('class=')) {
            if (previewDarkMode) {
              // Add dark class if not present
              newAttrs = attrs.replace(/class="([^"]*)"/, (m, classes) => {
                const classList = classes.trim().split(/\s+/);
                if (!classList.includes('dark')) {
                  classList.push('dark');
                }
                return `class="${classList.join(' ')}"`;
              });
            } else {
              // Remove dark class if present
              newAttrs = attrs.replace(/class="([^"]*)"/, (m, classes) => {
                const classList = classes.trim().split(/\s+/).filter(c => c !== 'dark');
                return classList.length > 0 ? `class="${classList.join(' ')}"` : '';
              });
            }
          } else if (previewDarkMode) {
            // Add class attribute with dark
            newAttrs = attrs + ' class="dark"';
          }
          
          return `<html${newAttrs}>`;
        }
      );
      
      // Remove external stylesheet links that reference local files (style.css, main.css, etc.)
      // but keep external CDN links (https://)
      modifiedHtml = modifiedHtml.replace(
        /<link[^>]*rel=["']stylesheet["'][^>]*href=["'](?!https?:\/\/)[^"']*["'][^>]*>/gi,
        ''
      );
      
      // Inject our CSS from the database into the document
      if (!isEmbeddedCss && cssCode) {
        const cssInjection = `
        <style id="__preview-component-css">
          ${cssCode}
        </style>
      `;
        
        // Try to inject into <head> before </head>
        if (modifiedHtml.includes('</head>')) {
          modifiedHtml = modifiedHtml.replace('</head>', `${cssInjection}</head>`);
        } else if (modifiedHtml.includes('<head>')) {
          modifiedHtml = modifiedHtml.replace('<head>', `<head>${cssInjection}`);
        } else {
          // No head tag, create one
          modifiedHtml = modifiedHtml.replace(/<html([^>]*)>/i, `<html$1><head>${cssInjection}</head>`);
        }
      }
      
      // Prepare base styles for transparent background
      const baseStyles = `
        <style id="__preview-injected-styles">
          html, body {
            background-color: transparent !important;
          }
        </style>
      `;
      
      // Inject styles (replace if already exists, otherwise add)
      if (modifiedHtml.includes('__preview-injected-styles')) {
        modifiedHtml = modifiedHtml.replace(
          /<style id="__preview-injected-styles">[\s\S]*?<\/style>/,
          baseStyles
        );
      } else {
        if (modifiedHtml.includes('</head>')) {
          modifiedHtml = modifiedHtml.replace('</head>', `${baseStyles}</head>`);
        } else if (modifiedHtml.includes('<head>')) {
          modifiedHtml = modifiedHtml.replace('<head>', `<head>${baseStyles}`);
        } else {
          modifiedHtml = modifiedHtml.replace(/<html([^>]*)>/i, `<html$1><head>${baseStyles}</head>`);
        }
      }
      
      return modifiedHtml;
    }
    
    // For component snippets, wrap in full HTML structure
    // Include external CSS links
    const externalCssLinks = (externalCssUrls || [])
      .map(url => `<link rel="stylesheet" href="${url}" crossorigin="anonymous">`)
      .join('\n          ');
    
    // Include external JS links
    const externalJsLinks = (externalJsUrls || [])
      .map(url => `<script src="${url}" crossorigin="anonymous"></script>`)
      .join('\n          ');
    
    // Add React CDN if React is detected
    const reactCdn = usesReact ? `
          <script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
          <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>` : '';
    
    // Add Framer Motion CDN if Framer is detected
    const framerCdn = usesFramer ? `
          <script src="https://unpkg.com/framer-motion@10/dist/framer-motion.js"></script>` : '';
    
    // Check if this is a complex website (has frameworks or external resources)
    const isComplexWebsite = usesReact || usesFramer || (externalCssUrls?.length || 0) > 0 || (externalJsUrls?.length || 0) > 0;
    
    // For complex websites, don't center content - let it flow naturally with scrolling
    // For simple components, center them for better preview
    const bodyStyles = isComplexWebsite ? `
            html, body {
              margin: 0;
              padding: 0;
              min-height: 100%;
              width: 100%;
              overflow: auto;
              background-color: transparent;
              font-family: 'Poppins', system-ui, -apple-system, sans-serif;
            }
            body {
              display: block;
            }` : `
            html, body {
              margin: 0;
              padding: 0;
              width: 100%;
              background-color: transparent;
            }
            html {
              height: 100%;
            }
            body {
              min-height: 100vh;
              display: flex;
              align-items: center;
              justify-content: center;
              font-family: 'Poppins', system-ui, -apple-system, sans-serif;
            }
            body > * {
              flex-shrink: 0;
            }`;
    
    return `
      <!DOCTYPE html>
      <html${usesHtml5 ? ' lang="en"' : ''} class="${previewDarkMode ? 'dark' : ''}" style="height: 100%;">
        <head>
          ${usesHtml5 ? '<meta charset="UTF-8">' : ''}
          ${usesHtml5 ? '<meta name="viewport" content="width=device-width, initial-scale=1.0">' : ''}
          ${externalCssLinks}
          ${useTailwind ? `<script src="https://cdn.tailwindcss.com"></script>
          <script>
            tailwind.config = {
              darkMode: 'class',
              theme: {
                extend: {},
              },
            }
          </script>` : ''}
          ${reactCdn}
          ${framerCdn}
          ${externalJsLinks}
          <style>
            ${bodyStyles}
            ${!isEmbeddedCss ? transformedCssCode : ''}
          </style>
        </head>
        <body>
          ${transformedHtmlCode}
          ${jsCode ? `<script>${jsCode}</script>` : ''}
        </body>
      </html>
    `;
  };

  // Update preview
  useEffect(() => {
    const updateIframe = (iframe: HTMLIFrameElement | null) => {
      if (iframe && htmlCode) {
        const doc = iframe.contentDocument || iframe.contentWindow?.document;
        
        if (doc) {
          doc.open();
          doc.write(getPreviewContent());
          doc.close();
        }
      }
    };

    updateIframe(iframeRef.current);
    if (isFullscreen) {
      updateIframe(fullscreenIframeRef.current);
    }
  }, [htmlCode, cssCode, jsCode, isEmbeddedCss, useTailwind, previewDarkMode, previewBgColor]);

  // Update fullscreen iframe when opening
  useEffect(() => {
    if (isFullscreen && fullscreenIframeRef.current && htmlCode) {
      const doc = fullscreenIframeRef.current.contentDocument || fullscreenIframeRef.current.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(getPreviewContent());
        doc.close();
      }
    }
  }, [isFullscreen]);

  // Check if we're in the browser
  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 flex items-center justify-center overflow-hidden"
          style={{ zIndex: 99999999 }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          {/* Backdrop */}
          <motion.div
            className="absolute inset-0 bg-black/60 backdrop-blur-md"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />

          {/* Modal Container */}
          <motion.div
            className="relative w-full h-full max-w-[95vw] max-h-[95vh] bg-[#1c1c1e] rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-white/10 ring-1 ring-black/5"
            initial={{ scale: 0.95, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 20 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
          >
            {/* Header */}
            <div className="flex-none flex items-center justify-between px-6 py-4 border-b border-white/5 bg-[#1c1c1e]/80 backdrop-blur-sm z-20">
              <div className="flex items-center gap-4">
                <button
                  onClick={onClose}
                  className="p-2 bg-transparent hover:bg-transparent rounded-full transition-colors group"
                >
                  <div className="i-ph:arrow-left text-xl text-gray-400 group-hover:text-white" />
                </button>
                <div className="flex flex-col">
                  <h2 className="text-lg font-semibold text-white tracking-tight">
                    {viewMode ? (editComponent?.name || 'Component Preview') : (editComponent ? 'Edit Component' : 'New Component')}
                  </h2>
                  {viewMode && editComponent?.creator && (
                    <p className="text-xs text-gray-400">
                      by {editComponent.creator.username || editComponent.creator_username}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3">
                {viewMode && editComponent && (
                  <div className="flex items-center gap-3 text-xs text-gray-400">
                    <span className="flex items-center gap-1">
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/>
                      </svg>
                      {editComponent.upvotes || 0}
                    </span>
                    <span className="flex items-center gap-1">
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M2 12h5"/><path d="M22 12h-5"/><path d="M12 2v5"/><path d="M12 22v-5"/><path d="M12 7l-5 5 5 5 5-5-5-5z"/>
                      </svg>
                      {editComponent.usage_count || 0}
                    </span>
                  </div>
                )}
                {/* Select Component Button - Shows in view mode when onSelectComponent is provided */}
                {viewMode && onSelectComponent && fullComponent && (
                  <button
                    onClick={() => {
                      onSelectComponent(fullComponent);
                      onClose();
                    }}
                    className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-full text-sm font-medium shadow-lg shadow-blue-600/20 transition-all transform active:scale-95 flex items-center gap-2"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                    Select Component
                  </button>
                )}
                {isEditable && (
                  <button
                    onClick={handleSubmit}
                    disabled={submitting}
                    className="px-6 py-2 bg-white hover:bg-gray-100 text-black rounded-full text-sm font-medium shadow-lg shadow-white/10 transition-all transform active:scale-95 flex items-center gap-2"
                  >
                    {submitting && <div className="i-svg-spinners:90-ring-with-bg animate-spin" />}
                    {submitting ? 'Saving...' : 'Save Component'}
                  </button>
                )}
              </div>
            </div>

            {/* Main Content Area */}
            <div className="flex-1 flex overflow-hidden">
              
              {/* Left Panel: Configuration & Code */}
              <div className="w-[45%] flex flex-col border-r border-white/5 bg-[#1c1c1e]">
                {/* Tabs / Navigation */}
                <div className="flex-none px-6 pt-6 pb-2">
                  <div className="flex p-1 bg-transparent rounded-xl border border-white/5">
                    {['details', 'html', 'css', 'js'].map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setActiveTab(tab as any)}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition-all uppercase tracking-wide ${
                          activeTab === tab
                            ? 'bg-white/10 text-white shadow-sm'
                            : 'bg-transparent text-gray-500 hover:text-gray-300'
                        }`}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Scrollable Content */}
                <div className="flex-1 overflow-y-auto px-6 py-4">
                  
                  {/* Details Tab */}
                  {activeTab === 'details' && (
                    <motion.div 
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="space-y-6"
                    >
                      {/* Auto-Generate Banner */}
                      {isEditable && htmlCode && (
                        <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-blue-500/10 via-purple-500/10 to-pink-500/10 border border-blue-500/20 p-4">
                          <div className="flex items-start gap-3">
                            <div className="flex-shrink-0 mt-0.5">
                              <div className="w-8 h-8 rounded-lg bg-blue-500/20 flex items-center justify-center">
                                <div className="i-ph:sparkle-fill text-blue-400" />
                              </div>
                            </div>
                            <div className="flex-1">
                              <h4 className="text-sm font-semibold text-white mb-1">AI-Powered Metadata</h4>
                              <p className="text-xs text-gray-400 mb-3">
                                Let AI analyze your component and generate a name, description, and category automatically.
                              </p>
                              <button
                                type="button"
                                onClick={handleAutoGenerate}
                                disabled={autoGenerating || !htmlCode.trim()}
                                className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-600/50 text-white rounded-lg text-sm font-medium transition-all shadow-lg shadow-blue-600/20 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {autoGenerating ? (
                                  <>
                                    <div className="i-svg-spinners:90-ring-with-bg animate-spin" />
                                    Generating...
                                  </>
                                ) : (
                                  <>
                                    <div className="i-ph:magic-wand-fill" />
                                    Auto-Generate
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                          {/* Decorative gradient overlay */}
                          <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-blue-500/20 to-purple-500/20 rounded-full blur-3xl -z-10" />
                        </div>
                      )}

                      <div className="space-y-4">
                        <div className="space-y-2">
                          <label className="text-xs font-medium text-gray-400 uppercase tracking-wider ml-1">Component Name</label>
                          <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-600 focus:outline-none focus:ring-1 focus:ring-white/20 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                            placeholder="e.g. Hero Section"
                            autoFocus={isEditable}
                            readOnly={!isEditable}
                            disabled={!isEditable}
                          />
                        </div>

                        <div className="space-y-2">
                          <label className="text-xs font-medium text-gray-400 uppercase tracking-wider ml-1">Description</label>
                          <textarea
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-600 focus:outline-none focus:ring-1 focus:ring-white/20 transition-all resize-none h-24 disabled:opacity-60 disabled:cursor-not-allowed"
                            placeholder="Describe usage and features..."
                            readOnly={!isEditable}
                            disabled={!isEditable}
                          />
                        </div>

                        <div className="space-y-2">
                          <label className="text-xs font-medium text-gray-400 uppercase tracking-wider ml-1">Category</label>
                          <div className="relative">
                            <select
                              value={categoryId}
                              onChange={(e) => setCategoryId(e.target.value)}
                              className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-white/20 appearance-none disabled:opacity-60 disabled:cursor-not-allowed"
                              disabled={!isEditable}
                            >
                              <option value="" className="bg-[#1c1c1e]">Select category</option>
                              {categories?.filter(cat => cat && cat.id).map((cat, idx) => (
                                <option key={cat.id || `cat-${idx}`} value={cat.id} className="bg-[#1c1c1e]">{cat.name}</option>
                              ))}
                            </select>
                            <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-gray-500">
                              <div className="i-ph:caret-down-bold" />
                            </div>
                          </div>
                        </div>

                        {isEditable && (
                          <div className="pt-6 border-t border-white/5 space-y-4">
                            <h3 className="text-sm font-medium text-white">Component Thumbnail</h3>
                            <p className="text-xs text-gray-400">Upload a preview image or capture from the component preview</p>
                            
                            {/* Thumbnail Preview */}
                            {thumbnailPreview && (
                              <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-white/10 bg-white/5">
                                <img 
                                  src={thumbnailPreview} 
                                  alt="Thumbnail preview" 
                                  className="w-full h-full object-cover"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setThumbnailPreview('');
                                    setThumbnailFile(null);
                                    setThumbnailUrl('');
                                  }}
                                  className="absolute top-2 right-2 p-1.5 bg-red-500 hover:bg-red-600 rounded-lg transition-colors"
                                  title="Remove thumbnail"
                                >
                                  <div className="i-ph:x text-white text-sm" />
                                </button>
                              </div>
                            )}

                            {/* Upload Options */}
                            <div className="grid grid-cols-2 gap-3">
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={uploadingThumbnail || capturingScreenshot}
                                className="p-3 border border-white/10 rounded-xl text-sm font-medium transition-all bg-white/5 hover:bg-white/10 text-white flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                <div className="i-ph:upload text-lg" />
                                Upload File
                              </button>
                              <button
                                type="button"
                                onClick={captureScreenshot}
                                disabled={uploadingThumbnail || capturingScreenshot}
                                className="p-3 border border-white/10 rounded-xl text-sm font-medium transition-all bg-white/5 hover:bg-white/10 text-white flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                title="Capture a screenshot of the preview window"
                              >
                                {capturingScreenshot ? (
                                  <>
                                    <div className="i-svg-spinners:90-ring-with-bg animate-spin text-lg" />
                                    Capturing...
                                  </>
                                ) : (
                                  <>
                                    <div className="i-ph:camera text-lg" />
                                    Capture Screenshot
                                  </>
                                )}
                              </button>
                            </div>

                            {/* Hidden file input */}
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept="image/jpeg,image/jpg,image/png,image/webp,image/gif"
                              onChange={handleThumbnailFileChange}
                              className="hidden"
                            />

                            {uploadingThumbnail && (
                              <div className="flex items-center gap-2 text-xs text-blue-400">
                                <div className="i-svg-spinners:90-ring-with-bg animate-spin" />
                                Uploading thumbnail...
                              </div>
                            )}
                          </div>
                        )}

                        {isEditable && (
                          <div className="pt-6 border-t border-white/5 space-y-4">
                            <h3 className="text-sm font-medium text-white">CSS Configuration</h3>
                            
                            <div className="grid grid-cols-2 gap-3">
                              <button
                                type="button"
                                onClick={() => setIsEmbeddedCss(true)}
                                className={`p-3 border rounded-xl text-sm font-medium transition-all ${
                                  isEmbeddedCss ? 'bg-white text-black border-transparent' : 'bg-transparent border-white/10 text-gray-400 hover:text-white'
                                }`}
                              >
                                Inline Styles
                              </button>
                              <button
                                type="button"
                                onClick={() => setIsEmbeddedCss(false)}
                                className={`p-3 border rounded-xl text-sm font-medium transition-all ${
                                  !isEmbeddedCss ? 'bg-white text-black border-transparent' : 'bg-transparent border-white/10 text-gray-400 hover:text-white'
                                }`}
                              >
                                Separate CSS
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Auto-Detected Frameworks & Resources */}
                        {(usesReact || usesFramer || usesHtml5 || useTailwind || (externalCssUrls?.length || 0) > 0 || (externalJsUrls?.length || 0) > 0) && (
                          <div className="pt-4 border-t border-white/5">
                            <h3 className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">Auto-Detected</h3>
                            <div className="flex flex-wrap gap-2">
                              {usesHtml5 && (
                                <div className="px-3 py-1.5 bg-orange-500/10 text-orange-400 border border-orange-500/20 rounded-lg text-xs font-medium flex items-center gap-1.5">
                                  <div className="i-ph:html-logo" />
                                  HTML5
                                </div>
                              )}
                              {useTailwind && (
                                <div className="px-3 py-1.5 bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 rounded-lg text-xs font-medium flex items-center gap-1.5">
                                  <div className="i-ph:wind" />
                                  Tailwind CSS
                                </div>
                              )}
                              {usesReact && (
                                <div className="px-3 py-1.5 bg-blue-500/10 text-blue-400 border border-blue-500/20 rounded-lg text-xs font-medium flex items-center gap-1.5">
                                  <div className="i-ph:atom" />
                                  React
                                </div>
                              )}
                              {usesFramer && (
                                <div className="px-3 py-1.5 bg-purple-500/10 text-purple-400 border border-purple-500/20 rounded-lg text-xs font-medium flex items-center gap-1.5">
                                  <div className="i-ph:lightning" />
                                  Framer Motion
                                </div>
                              )}
                              {((externalCssUrls?.length || 0) > 0 || (externalJsUrls?.length || 0) > 0) && (
                                <div className="px-3 py-1.5 bg-green-500/10 text-green-400 border border-green-500/20 rounded-lg text-xs font-medium flex items-center gap-1.5">
                                  <div className="i-ph:link" />
                                  External Resources ({(externalCssUrls?.length || 0) + (externalJsUrls?.length || 0)})
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}

                  {/* Code Tabs */}
                  {activeTab === 'html' && (
                    <div className="h-full flex flex-col">
                      {isEditable ? (
                        <textarea
                          value={htmlCode}
                          onChange={(e) => setHtmlCode(e.target.value)}
                          className="flex-1 w-full bg-transparent text-gray-300 font-mono text-sm leading-relaxed focus:outline-none resize-none placeholder-gray-700"
                          placeholder="<!-- HTML Structure -->"
                          spellCheck={false}
                        />
                      ) : (
                        <div className="relative flex-1">
                          <div className="absolute top-2 right-2 z-10">
                            <button
                              onClick={() => navigator.clipboard.writeText(htmlCode)}
                              className="px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-xs text-white/70 hover:text-white transition-all flex items-center gap-2"
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
                              </svg>
                              Copy
                            </button>
                          </div>
                          <pre className="flex-1 w-full bg-transparent text-gray-300 font-mono text-sm leading-relaxed overflow-auto p-4 whitespace-pre-wrap">{htmlCode || '<!-- No HTML -->'}</pre>
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'css' && !isEmbeddedCss && (
                    <div className="h-full flex flex-col">
                      {isEditable ? (
                        <textarea
                          value={cssCode}
                          onChange={(e) => setCssCode(e.target.value)}
                          className="flex-1 w-full bg-transparent text-gray-300 font-mono text-sm leading-relaxed focus:outline-none resize-none placeholder-gray-700"
                          placeholder="/* CSS Styles */"
                          spellCheck={false}
                        />
                      ) : (
                        <div className="relative flex-1">
                          <div className="absolute top-2 right-2 z-10">
                            <button
                              onClick={() => navigator.clipboard.writeText(cssCode)}
                              className="px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-xs text-white/70 hover:text-white transition-all flex items-center gap-2"
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
                              </svg>
                              Copy
                            </button>
                          </div>
                          <pre className="flex-1 w-full bg-transparent text-gray-300 font-mono text-sm leading-relaxed overflow-auto p-4 whitespace-pre-wrap">{cssCode || '/* No CSS */'}</pre>
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'css' && isEmbeddedCss && (
                    <div className="h-full flex flex-col items-center justify-center text-gray-500">
                      <div className="i-ph:code-slash text-4xl mb-2 opacity-50" />
                      <p className="text-sm">Using embedded styles (inline)</p>
                      {isEditable && (
                        <button onClick={() => setIsEmbeddedCss(false)} className="mt-4 text-xs bg-transparent text-blue-400 hover:text-blue-300">Switch to Separate CSS</button>
                      )}
                    </div>
                  )}

                  {activeTab === 'js' && (
                    <div className="h-full flex flex-col">
                      {isEditable ? (
                        <textarea
                          value={jsCode}
                          onChange={(e) => setJsCode(e.target.value)}
                          className="flex-1 w-full bg-transparent text-gray-300 font-mono text-sm leading-relaxed focus:outline-none resize-none placeholder-gray-700"
                          placeholder="// JavaScript Logic"
                          spellCheck={false}
                        />
                      ) : (
                        <div className="relative flex-1">
                          <div className="absolute top-2 right-2 z-10">
                            <button
                              onClick={() => navigator.clipboard.writeText(jsCode)}
                              className="px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-xs text-white/70 hover:text-white transition-all flex items-center gap-2"
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
                              </svg>
                              Copy
                            </button>
                          </div>
                          <pre className="flex-1 w-full bg-transparent text-gray-300 font-mono text-sm leading-relaxed overflow-auto p-4 whitespace-pre-wrap">{jsCode || '// No JavaScript'}</pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Panel: Preview */}
              <div className="w-[55%] bg-black/40 flex flex-col">
                {/* Preview Toolbar */}
                <div className="flex items-center justify-between px-6 py-3 border-b border-white/5 bg-[#1c1c1e]">
                  <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">Preview</span>
                  <div className="flex items-center gap-2 bg-transparent p-1 rounded-lg border border-white/5">
                    <button
                      onClick={() => setPreviewWidth('100%')}
                      className={`p-1.5 rounded-md transition-all ${previewWidth === '100%' ? 'bg-white/10 text-white' : 'bg-transparent text-gray-500 hover:text-gray-300'}`}
                      title="Desktop"
                    >
                      <div className="i-ph:desktop text-lg" />
                    </button>
                    <button
                      onClick={() => setPreviewWidth('768px')}
                      className={`p-1.5 rounded-md transition-all ${previewWidth === '768px' ? 'bg-white/10 text-white' : 'bg-transparent text-gray-500 hover:text-gray-300'}`}
                      title="Tablet"
                    >
                      <div className="i-ph:device-tablet-camera text-lg" />
                    </button>
                    <button
                      onClick={() => setPreviewWidth('375px')}
                      className={`p-1.5 rounded-md transition-all ${previewWidth === '375px' ? 'bg-white/10 text-white' : 'bg-transparent text-gray-500 hover:text-gray-300'}`}
                      title="Mobile"
                    >
                      <div className="i-ph:device-mobile-camera text-lg" />
                    </button>
                    <div className="w-px h-4 bg-white/10 mx-1" />
                    <button
                      onClick={() => setIsFullscreen(true)}
                      className="p-1.5 rounded-md transition-all bg-transparent text-gray-500 hover:text-white hover:bg-transparent"
                      title="Full Screen"
                    >
                      <div className="i-ph:arrows-out-simple" />
                    </button>
                  </div>
                </div>

                {/* Preview Frame Container */}
                <div 
                  className="flex-1 overflow-hidden flex items-center justify-center p-8 relative transition-colors duration-300"
                  style={{ 
                    backgroundColor: previewBgColor
                  }}
                >
                   {/* Theme & Background Controls */}
                   <div className="absolute top-4 right-4 z-10 flex items-center gap-3 bg-[#1c1c1e]/80 backdrop-blur-md p-2 rounded-full border border-white/10 shadow-xl">
                      <span className="text-[10px] font-mono font-medium text-white/80 px-1 uppercase" style={{ color: previewDarkMode ? '#fff' : '#000' }}>{previewBgColor}</span>
                      
                      <div className="h-4 w-px bg-white/10" />

                      <button
                        onClick={() => {
                          const newMode = !previewDarkMode;
                          handleThemeToggle(newMode);
                        }}
                        className="relative w-10 h-5 rounded-full bg-black/50 border border-white/10 transition-colors flex-shrink-0 cursor-pointer"
                        title={previewDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                      >
                        <div className={`absolute top-0.5 left-0.5 w-3.5 h-3.5 rounded-full bg-white shadow-sm transition-transform duration-200 flex items-center justify-center ${previewDarkMode ? 'translate-x-5' : 'translate-x-0'}`}>
                          {previewDarkMode ? (
                            <div className="i-ph:moon-stars-fill text-[8px] text-blue-600" />
                          ) : (
                            <div className="i-ph:sun-fill text-[8px] text-orange-500" />
                          )}
                        </div>
                      </button>

                      <div className="h-4 w-px bg-white/10" />

                      <div className="relative flex items-center">
                        <label
                          htmlFor="preview-bg-color"
                          className="w-5 h-5 rounded-full cursor-pointer shadow-inner border border-white/20 hover:scale-110 transition-transform block"
                          style={{ backgroundColor: previewBgColor }}
                          title="Change Background Color"
                        >
                          <input
                            type="color"
                            id="preview-bg-color"
                            value={previewBgColor}
                            onChange={(e) => setPreviewBgColor(e.target.value)}
                            className="opacity-0 w-0 h-0 absolute pointer-events-none"
                          />
                        </label>
                      </div>
                   </div>

                   <div 
                      className="rounded-xl shadow-2xl overflow-hidden transition-all duration-500 ease-in-out border border-white/10 ring-1 ring-black/5 bg-transparent"
                      style={{ width: previewWidth, height: '100%', maxHeight: '100%' }}
                   >
                     <iframe
                       ref={iframeRef}
                       key={`preview-${isEmbeddedCss}-${useTailwind}-${previewDarkMode}-${previewBgColor}`}
                       title="Component Preview"
                       className="w-full h-full bg-transparent"
                       sandbox="allow-scripts allow-same-origin"
                     />
                   </div>
                </div>
              </div>

            </div>
          </motion.div>
        </motion.div>
      )}

      {isFullscreen && (
        <motion.div
          className="fixed inset-0 bg-[#050505] flex flex-col font-sans"
          style={{ zIndex: 999999999 }}
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }}
        >
          {/* Top Control Layer - Hidden in capture mode */}
          {!captureMode && (
            <div className="absolute top-0 left-0 right-0 z-50 flex items-start justify-between p-6 pointer-events-none">
              
              {/* Left: Exit Button */}
              <div className="pointer-events-auto">
                <button
                  onClick={() => {
                    setIsFullscreen(false);
                    setCaptureMode(false);
                  }}
                  className="group flex items-center gap-2 px-4 py-2 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-md border border-white/10 transition-all shadow-lg hover:shadow-xl hover:scale-105 active:scale-95"
                >
                  <div className="i-ph:arrow-left text-gray-300 group-hover:text-white transition-colors" />
                  <span className="text-xs font-medium text-gray-300 group-hover:text-white transition-colors uppercase tracking-wider">Exit</span>
                </button>
              </div>

              {/* Center: Device Controls */}
              <div className="pointer-events-auto absolute left-1/2 -translate-x-1/2 top-6">
                <div className="flex items-center gap-1 bg-black/40 p-1.5 rounded-full border border-white/10 shadow-2xl backdrop-blur-xl">
                  <button
                    onClick={() => setPreviewWidth('100%')}
                    className={`p-2.5 rounded-full transition-all duration-300 ${previewWidth === '100%' ? 'bg-transparent text-white transform scale-110 drop-shadow-[0_0_8px_rgba(255,255,255,0.6)]' : 'bg-transparent text-gray-400 hover:text-white'}`}
                    title="Desktop"
                  >
                    <div className="i-ph:desktop text-xl" />
                  </button>
                  <button
                    onClick={() => setPreviewWidth('768px')}
                    className={`p-2.5 rounded-full transition-all duration-300 ${previewWidth === '768px' ? 'bg-transparent text-white transform scale-110 drop-shadow-[0_0_8px_rgba(255,255,255,0.6)]' : 'bg-transparent text-gray-400 hover:text-white'}`}
                    title="Tablet"
                  >
                    <div className="i-ph:device-tablet-camera text-xl" />
                  </button>
                  <button
                    onClick={() => setPreviewWidth('375px')}
                    className={`p-2.5 rounded-full transition-all duration-300 ${previewWidth === '375px' ? 'bg-transparent text-white transform scale-110 drop-shadow-[0_0_8px_rgba(255,255,255,0.6)]' : 'bg-transparent text-gray-400 hover:text-white'}`}
                    title="Mobile"
                  >
                    <div className="i-ph:device-mobile-camera text-xl" />
                  </button>
                </div>
              </div>

              {/* Right: Theme Controls */}
              <div className="pointer-events-auto flex items-center gap-3 bg-black/40 p-2 rounded-full border border-white/10 shadow-lg backdrop-blur-md">
               <button
                  onClick={() => {
                    const newMode = !previewDarkMode;
                    handleThemeToggle(newMode);
                  }}
                  className={`relative w-12 h-7 rounded-full border transition-all duration-300 ${previewDarkMode ? 'bg-white/10 border-white/20' : 'bg-black/20 border-white/10'}`}
                  title={previewDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                >
                  <div className={`absolute top-1 left-1 w-5 h-5 rounded-full shadow-sm transition-all duration-300 flex items-center justify-center ${previewDarkMode ? 'translate-x-5 bg-[#1c1c1e]' : 'translate-x-0 bg-white'}`}>
                    {previewDarkMode ? (
                      <div className="i-ph:moon-stars-fill text-xs text-blue-400" />
                    ) : (
                      <div className="i-ph:sun-fill text-xs text-orange-500" />
                    )}
                  </div>
                </button>

                <div className="h-4 w-px bg-white/10" />

                <div className="relative flex items-center group px-1">
                  <div className={`absolute inset-0 rounded-full blur-md transition-opacity duration-300 ${previewBgColor === '#000000' ? 'opacity-0' : 'opacity-20 group-hover:opacity-40'}`} style={{ backgroundColor: previewBgColor }} />
                  <label
                    htmlFor="fullscreen-bg-color"
                    className="relative w-6 h-6 rounded-full cursor-pointer shadow-inner border border-white/20 hover:scale-110 transition-transform block ring-2 ring-transparent hover:ring-white/20"
                    style={{ backgroundColor: previewBgColor }}
                    title="Change Background Color"
                  >
                    <input
                      type="color"
                      id="fullscreen-bg-color"
                      value={previewBgColor}
                      onChange={(e) => setPreviewBgColor(e.target.value)}
                      className="opacity-0 w-0 h-0 absolute pointer-events-none"
                    />
                  </label>
                </div>
            </div>
          </div>
          )}

          {/* Capture Mode Controls - Hide when actually capturing */}
          {captureMode && !capturingScreenshot && (
            <>
              {/* Exit button for capture mode */}
              <div className="absolute top-6 left-6 z-50 pointer-events-auto">
                <button
                  onClick={() => {
                    setIsFullscreen(false);
                    setCaptureMode(false);
                  }}
                  className="group flex items-center gap-2 px-4 py-2 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/10 transition-all shadow-lg hover:shadow-xl hover:scale-105 active:scale-95"
                >
                  <div className="i-ph:x text-gray-300 group-hover:text-white transition-colors" />
                  <span className="text-xs font-medium text-gray-300 group-hover:text-white transition-colors uppercase tracking-wider">Cancel</span>
                </button>
              </div>

              {/* Floating Capture Button */}
              <motion.div 
                className="absolute bottom-8 left-1/2 -translate-x-1/2 z-50 pointer-events-auto"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 20 }}
                transition={{ duration: 0.3 }}
              >
                <button
                  onClick={performCapture}
                  className="group flex items-center gap-3 px-8 py-4 rounded-full bg-blue-600 hover:bg-blue-700 border-2 border-blue-400 shadow-2xl backdrop-blur-md transition-all hover:scale-105 active:scale-95"
                >
                  <div className="i-ph:camera-fill text-2xl text-white" />
                  <span className="text-base font-bold text-white uppercase tracking-wider">Capture Now</span>
                </button>
                <div className="text-center mt-3">
                  <p className="text-xs text-gray-400 bg-black/40 px-3 py-1 rounded-full inline-block">
                    Scroll to find the perfect frame, then click to capture
                  </p>
                </div>
              </motion.div>
            </>
          )}

          {/* Main Preview Area */}
          <div 
            className="flex-1 overflow-auto flex items-center justify-center relative w-full h-full" 
            style={{ backgroundColor: previewBgColor }}
          >
             {/* Background Grid Pattern for Transparency */}
             {previewBgColor === 'transparent' && (
               <div className="absolute inset-0 opacity-10" 
                    style={{ 
                      backgroundImage: 'radial-gradient(#808080 1px, transparent 1px)', 
                      backgroundSize: '20px 20px' 
                    }} 
               />
             )}

             <motion.div 
               layout
               className="relative transition-all duration-700 ease-[cubic-bezier(0.25,0.1,0.25,1)] bg-transparent origin-center"
               style={ captureMode ? {
                 // In capture mode: full width and height, no borders
                 width: '100%',
                 height: '100%',
                 maxHeight: 'none',
                 marginTop: '0',
                 borderRadius: '0',
                 boxShadow: 'none',
                 overflow: 'auto'
               } : {
                 // Normal fullscreen mode
                 width: previewWidth === '100%' ? 'calc(100% - 80px)' : previewWidth, 
                 height: previewWidth === '100%' ? 'calc(100% - 100px)' : 'calc(100vh - 160px)',
                 maxHeight: previewWidth === '100%' ? 'none' : '900px',
                 marginTop: previewWidth === '100%' ? '80px' : '60px',
                 borderRadius: '24px',
                 boxShadow: '0 0 0 1px rgba(255,255,255,0.05), 0 50px 100px -20px rgba(0, 0, 0, 0.5)',
                 overflow: 'hidden'
               }}
             >
               <iframe
                 ref={fullscreenIframeRef}
                 key={`fullscreen-preview-${isEmbeddedCss}-${useTailwind}-${previewDarkMode}-${previewBgColor}`}
                 title="Full Screen Preview"
                 className="w-full h-full border-0 bg-transparent"
                 sandbox="allow-scripts allow-same-origin"
               />
             </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

