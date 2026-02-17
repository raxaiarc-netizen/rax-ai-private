import { toast } from 'react-toastify';

export interface MessageValidationResult {
  valid: boolean;
  error?: string;
}

export function useMessageValidation() {
  /**
   * Validate message before sending to API
   */
  const validateMessage = (
    content: string,
    files: File[] = [],
    images: string[] = []
  ): MessageValidationResult => {
    // Check if message has any content
    const hasTextContent = content && content.trim().length > 0;
    const hasAttachments = files.length > 0 || images.length > 0;

    if (!hasTextContent && !hasAttachments) {
      return {
        valid: false,
        error: 'Please enter a message or attach files before sending',
      };
    }

    // Check message length (50k character limit)
    if (content.length > 50000) {
      return {
        valid: false,
        error: 'Message is too long (maximum 50,000 characters)',
      };
    }

    // Check for potentially problematic characters
    if (content.includes('\0')) {
      return {
        valid: false,
        error: 'Message contains invalid characters',
      };
    }

    return { valid: true };
  };

  /**
   * Validate and show error toast if invalid
   */
  const validateAndNotify = (
    content: string,
    files: File[] = [],
    images: string[] = []
  ): boolean => {
    const result = validateMessage(content, files, images);

    if (!result.valid && result.error) {
      toast.error(result.error);
      return false;
    }

    return true;
  };

  return {
    validateMessage,
    validateAndNotify,
  };
}
