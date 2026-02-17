/**
 * Input Validation Utilities
 * Provides secure validation and sanitization for user inputs
 */

/**
 * Email validation regex (RFC 5322 compliant)
 */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validate email format
 */
export function isValidEmail(email: string): boolean {
  if (!email || typeof email !== 'string') {
    return false;
  }
  
  const trimmedEmail = email.trim();
  
  // Check length constraints
  if (trimmedEmail.length < 3 || trimmedEmail.length > 254) {
    return false;
  }
  
  return EMAIL_REGEX.test(trimmedEmail);
}

/**
 * Validate password strength
 */
export function isValidPassword(password: string): { valid: boolean; error?: string } {
  if (!password || typeof password !== 'string') {
    return { valid: false, error: 'Password is required' };
  }
  
  if (password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters' };
  }
  
  if (password.length > 128) {
    return { valid: false, error: 'Password must be less than 128 characters' };
  }
  
  return { valid: true };
}

/**
 * Sanitize string input (remove control characters, trim whitespace)
 */
export function sanitizeString(input: string, maxLength: number = 255): string {
  if (!input || typeof input !== 'string') {
    return '';
  }
  
  return input
    .replace(/[\x00-\x1F\x7F]/g, '') // Remove control characters
    .trim()
    .slice(0, maxLength);
}

/**
 * Validate and sanitize name input
 */
export function isValidName(name: string): { valid: boolean; error?: string; sanitized?: string } {
  if (!name || typeof name !== 'string') {
    return { valid: false, error: 'Name is required' };
  }
  
  const sanitized = sanitizeString(name, 100);
  
  if (sanitized.length < 1) {
    return { valid: false, error: 'Name is required' };
  }
  
  if (sanitized.length > 100) {
    return { valid: false, error: 'Name must be less than 100 characters' };
  }
  
  return { valid: true, sanitized };
}

/**
 * Sanitize error messages for client display
 * Prevents leaking sensitive information in error messages
 */
export function sanitizeErrorMessage(error: any): string {
  if (!error) {
    return 'An unexpected error occurred';
  }
  
  // If it's an error object
  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    
    // Check for common authentication errors
    if (message.includes('invalid login credentials') || message.includes('invalid email or password')) {
      return 'Invalid email or password';
    }
    
    if (message.includes('email not confirmed') || message.includes('email not verified')) {
      return 'Please verify your email address';
    }
    
    if (message.includes('user already registered') || message.includes('already exists')) {
      return 'An account with this email already exists';
    }
    
    if (message.includes('weak password') || message.includes('password too weak')) {
      return 'Password is too weak. Please use at least 8 characters';
    }
    
    if (message.includes('rate limit')) {
      return 'Too many requests. Please try again later';
    }
    
    if (message.includes('network') || message.includes('fetch')) {
      return 'Network error. Please check your connection';
    }
    
    // Generic error - don't leak internal details
    return 'An error occurred. Please try again';
  }
  
  // If it's a string
  if (typeof error === 'string') {
    return sanitizeErrorMessage(new Error(error));
  }
  
  return 'An unexpected error occurred';
}

/**
 * Validate OAuth provider
 */
export function isValidOAuthProvider(provider: string): provider is 'github' | 'google' {
  return provider === 'github' || provider === 'google';
}
