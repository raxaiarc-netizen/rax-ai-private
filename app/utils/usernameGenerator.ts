/**
 * Username generation and validation utilities
 */

const ADJECTIVES = [
  'happy', 'clever', 'bright', 'swift', 'bold', 'cool', 'wise', 'calm', 'brave', 'kind',
  'quick', 'smart', 'royal', 'noble', 'grand', 'mighty', 'epic', 'super', 'awesome', 'stellar',
  'cosmic', 'lunar', 'solar', 'neon', 'cyber', 'quantum', 'turbo', 'ultra', 'mega', 'giga'
];

const NOUNS = [
  'coder', 'hacker', 'ninja', 'wizard', 'guru', 'master', 'dev', 'builder', 'maker', 'creator',
  'phoenix', 'dragon', 'tiger', 'wolf', 'falcon', 'eagle', 'lion', 'bear', 'fox', 'panda',
  'alpha', 'beta', 'gamma', 'delta', 'omega', 'prime', 'nova', 'star', 'comet', 'nebula'
];

/**
 * Generate a random username
 */
export function generateRandomUsername(): string {
  const adjective = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const number = Math.floor(Math.random() * 1000);
  
  return `${adjective}_${noun}${number}`;
}

/**
 * Generate username from email
 */
export function generateUsernameFromEmail(email: string): string {
  // Extract part before @
  const baseUsername = email.split('@')[0];
  
  // Remove special characters and convert to lowercase
  const sanitized = baseUsername
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  
  // Ensure minimum length
  if (sanitized.length < 3) {
    return generateRandomUsername();
  }
  
  return sanitized;
}

/**
 * Validate username format
 */
export function validateUsername(username: string): {
  valid: boolean;
  error?: string;
} {
  // Check length
  if (username.length < 3) {
    return { valid: false, error: 'Username must be at least 3 characters long' };
  }
  
  if (username.length > 30) {
    return { valid: false, error: 'Username must be at most 30 characters long' };
  }
  
  // Check format (only letters, numbers, underscores, and hyphens)
  if (!/^[a-zA-Z0-9_-]+$/.test(username)) {
    return { 
      valid: false, 
      error: 'Username can only contain letters, numbers, underscores, and hyphens' 
    };
  }
  
  // Cannot start or end with special characters
  if (/^[-_]|[-_]$/.test(username)) {
    return {
      valid: false,
      error: 'Username cannot start or end with underscores or hyphens'
    };
  }
  
  // Reserved usernames
  const reserved = ['admin', 'api', 'root', 'system', 'support', 'help', 'about', 'profile', 'settings'];
  if (reserved.includes(username.toLowerCase())) {
    return { valid: false, error: 'This username is reserved' };
  }
  
  return { valid: true };
}

/**
 * Sanitize username input
 */
export function sanitizeUsername(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 30);
}

/**
 * Generate username suggestions
 */
export function generateUsernameSuggestions(baseUsername: string, count: number = 5): string[] {
  const suggestions: string[] = [];
  const sanitized = sanitizeUsername(baseUsername);
  
  // Add numbered variations
  for (let i = 0; i < count; i++) {
    const number = Math.floor(Math.random() * 10000);
    suggestions.push(`${sanitized}${number}`);
  }
  
  return suggestions;
}


