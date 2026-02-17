/**
 * Compress an image to a maximum file size (YouTube-style quality)
 * @param file - The image file or data URL to compress
 * @param maxSizeKB - Maximum file size in kilobytes (default: 800KB like YouTube)
 * @param maxWidth - Maximum width in pixels (default: 1920 for 1080p)
 * @param maxHeight - Maximum height in pixels (default: 1080)
 * @returns Promise that resolves to compressed image data URL
 */
export async function compressImage(
  file: File | string,
  maxSizeKB: number = 800,
  maxWidth: number = 1920,
  maxHeight: number = 1080
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    
    img.onload = () => {
      // Calculate new dimensions while maintaining aspect ratio
      let width = img.width;
      let height = img.height;
      
      if (width > maxWidth || height > maxHeight) {
        const aspectRatio = width / height;
        
        if (width > height) {
          width = maxWidth;
          height = width / aspectRatio;
        } else {
          height = maxHeight;
          width = height * aspectRatio;
        }
      }
      
      // Create canvas and draw resized image
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not get canvas context'));
        return;
      }
      
      // Use high-quality image smoothing (YouTube standard)
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      
      // Draw the image
      ctx.drawImage(img, 0, 0, width, height);
      
      // Start with YouTube-quality compression (85-95%)
      let quality = 0.92;
      let compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
      
      // Iteratively reduce quality until size is acceptable
      // Convert base64 to approximate file size in KB
      const getDataUrlSizeKB = (dataUrl: string): number => {
        const base64Length = dataUrl.split(',')[1].length;
        return (base64Length * 0.75) / 1024; // approximate size in KB
      };
      
      let attempts = 0;
      const maxAttempts = 10;
      
      // Only reduce quality if we exceed max size, but stay above 80% quality minimum
      while (getDataUrlSizeKB(compressedDataUrl) > maxSizeKB && quality > 0.80 && attempts < maxAttempts) {
        quality -= 0.05; // Smaller steps for better quality control
        compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
        attempts++;
      }
      
      // If still too large, try reducing dimensions slightly (but keep high quality)
      if (getDataUrlSizeKB(compressedDataUrl) > maxSizeKB && attempts >= maxAttempts) {
        const scale = 0.9; // Less aggressive scaling
        canvas.width = width * scale;
        canvas.height = height * scale;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        compressedDataUrl = canvas.toDataURL('image/jpeg', 0.85); // Still maintain 85% quality
      }
      
      resolve(compressedDataUrl);
    };
    
    img.onerror = () => {
      reject(new Error('Failed to load image'));
    };
    
    // Load the image
    if (typeof file === 'string') {
      img.src = file;
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        img.src = e.target?.result as string;
      };
      reader.onerror = () => {
        reject(new Error('Failed to read file'));
      };
      reader.readAsDataURL(file);
    }
  });
}

/**
 * Get the approximate file size of a data URL in KB
 */
export function getDataUrlSizeKB(dataUrl: string): number {
  const base64Length = dataUrl.split(',')[1]?.length || 0;
  return (base64Length * 0.75) / 1024;
}

/**
 * Convert a data URL to a Blob
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const arr = dataUrl.split(',');
  const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  
  return new Blob([u8arr], { type: mime });
}

/**
 * Convert a data URL to a File
 */
export function dataUrlToFile(dataUrl: string, filename: string): File {
  const blob = dataUrlToBlob(dataUrl);
  return new File([blob], filename, { type: blob.type });
}
