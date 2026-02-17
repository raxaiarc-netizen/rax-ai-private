/**
 * Whop Payment Integration Client
 * Handles webhook verification and API interactions with Whop
 */

import type { WhopConfig, WhopWebhookEvent, WhopMembership } from '~/types/whop';

export class WhopClient {
  private config: WhopConfig;

  constructor(config: WhopConfig) {
    this.config = config;
  }

  /**
   * Verify webhook signature from Whop (Svix format)
   * Whop uses Svix webhook format with: webhook-signature, webhook-timestamp, webhook-id
   * 
   * SECURITY: Validates timestamp to prevent replay attacks (must be within 5 minutes)
   * 
   * @param payload - Raw request body as string
   * @param signature - Signature from webhook-signature header (format: "v1,base64_signature")
   * @param webhookId - Webhook ID from webhook-id header
   * @param timestamp - Timestamp from webhook-timestamp header (Unix timestamp in seconds)
   * @returns boolean indicating if signature is valid
   */
  async verifyWebhookSignature(
    payload: string,
    signature: string,
    webhookId: string,
    timestamp: string
  ): Promise<boolean> {
    if (!signature || !webhookId || !timestamp) {
      console.error('[WhopClient] Missing required signature components');
      return false;
    }

    try {
      // SECURITY: Validate timestamp to prevent replay attacks
      const webhookTime = parseInt(timestamp, 10) * 1000; // Convert to milliseconds
      const now = Date.now();
      const fiveMinutes = 5 * 60 * 1000; // 5 minutes in milliseconds
      
      if (isNaN(webhookTime)) {
        console.error('[WhopClient] Invalid timestamp format');
        return false;
      }
      
      const timeDiff = Math.abs(now - webhookTime);
      if (timeDiff > fiveMinutes) {
        console.error('[WhopClient] Webhook timestamp too old or in future');
        console.error(`[WhopClient] Time difference: ${Math.round(timeDiff / 1000)}s (max: 300s)`);
        return false;
      }
      
      console.log('[WhopClient] ✅ Timestamp validation passed');

      // Extract the signature (remove "v1," prefix if present)
      const signatureParts = signature.split(',');
      const expectedSignature = signatureParts.length > 1 ? signatureParts[1] : signatureParts[0];

      // Svix format: sign the concatenated string of webhookId.timestamp.payload
      const signedContent = `${webhookId}.${timestamp}.${payload}`;

      // Encode and create HMAC key
      const encoder = new TextEncoder();
      const key = await crypto.subtle.importKey(
        'raw',
        encoder.encode(this.config.webhookSecret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );

      // Generate the signature
      const signatureBuffer = await crypto.subtle.sign(
        'HMAC',
        key,
        encoder.encode(signedContent)
      );

      // Convert to base64
      const computedSignature = btoa(
        String.fromCharCode(...new Uint8Array(signatureBuffer))
      );

      // Compare signatures (constant-time comparison)
      return this.constantTimeCompare(computedSignature, expectedSignature);
    } catch (error) {
      console.error('Error verifying webhook signature:', error);
      return false;
    }
  }

  /**
   * Constant-time string comparison to prevent timing attacks
   */
  private constantTimeCompare(a: string, b: string): boolean {
    if (a.length !== b.length) {
      return false;
    }

    let result = 0;
    for (let i = 0; i < a.length; i++) {
      result |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }

    return result === 0;
  }

  /**
   * Get membership details from Whop API
   * 
   * @param membershipId - The Whop membership ID
   * @returns Membership details
   */
  async getMembership(membershipId: string): Promise<WhopMembership> {
    const response = await fetch(`https://api.whop.com/v2/memberships/${membershipId}`, {
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Whop API error: ${response.status} - ${error}`);
    }

    return await response.json();
  }

  /**
   * Cancel a membership
   * 
   * @param membershipId - The Whop membership ID to cancel
   * @returns Updated membership details
   */
  async cancelMembership(membershipId: string): Promise<WhopMembership> {
    const response = await fetch(`https://api.whop.com/v2/memberships/${membershipId}/cancel`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Whop API error: ${response.status} - ${error}`);
    }

    return await response.json();
  }

  /**
   * Parse webhook event from request payload
   * 
   * @param payload - Raw request body as string
   * @returns Parsed webhook event
   */
  parseWebhookEvent(payload: string): WhopWebhookEvent {
    try {
      return JSON.parse(payload);
    } catch (error) {
      throw new Error('Invalid webhook payload: unable to parse JSON');
    }
  }
}

/**
 * Create a WhopClient instance from environment variables
 */
export function createWhopClient(env: any): WhopClient {
  if (!env.WHOP_API_KEY || !env.WHOP_WEBHOOK_SECRET) {
    throw new Error('Whop configuration missing: WHOP_API_KEY and WHOP_WEBHOOK_SECRET are required');
  }

  return new WhopClient({
    apiKey: env.WHOP_API_KEY,
    webhookSecret: env.WHOP_WEBHOOK_SECRET,
  });
}
