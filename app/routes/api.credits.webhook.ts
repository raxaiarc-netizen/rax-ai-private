/**
 * Whop Webhook Handler
 * Handles payment confirmations, subscription events, and membership updates
 */
import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createClient } from '@supabase/supabase-js';
import { createWhopClient } from '~/lib/payments/whop';
import { SubscriptionService } from '~/lib/payments/SubscriptionService';
import type { WhopWebhookEvent } from '~/types/whop';

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const env = context.cloudflare.env as any;

    // Log headers for debugging
    const allHeaders: Record<string, string> = {};
    request.headers.forEach((value, key) => {
      allHeaders[key] = value;
    });
    console.log('[Webhook] Received webhook request');

    // Get webhook signature from headers
    // Whop uses Svix format: webhook-signature, webhook-timestamp, webhook-id
    const signature = request.headers.get('webhook-signature') || '';
    const timestamp = request.headers.get('webhook-timestamp') || '';
    const webhookId = request.headers.get('webhook-id') || '';
    
    console.log('[Webhook] Svix headers:', { 
      hasSignature: !!signature, 
      hasId: !!webhookId, 
      hasTimestamp: !!timestamp 
    });

    // Get raw request body
    const payload = await request.text();
    console.log('[Webhook] Payload length:', payload.length);

    // Create Whop client
    const whopClient = createWhopClient(env);

    // Verify webhook signature using Svix format
    if (signature && webhookId && timestamp) {
      console.log('[Webhook] Svix signature found, verifying...');
      console.log(`[Webhook] ID: ${webhookId}, Timestamp: ${timestamp}`);
      
      const isValid = await whopClient.verifyWebhookSignature(payload, signature, webhookId, timestamp);

      if (!isValid) {
        console.error('[Webhook] Invalid webhook signature');
        console.error('[Webhook] Signature verification failed');
        return json({ error: 'Invalid signature' }, { status: 401 });
      }

      console.log('[Webhook] ✅ Signature verified successfully');
    } else {
      console.log('[Webhook] ⚠️ Missing signature components');
      console.log(`[Webhook] signature: ${signature ? 'present' : 'missing'}`);
      console.log(`[Webhook] webhookId: ${webhookId || 'missing'}`);
      console.log(`[Webhook] timestamp: ${timestamp || 'missing'}`);
      console.log('[Webhook] Available headers:', Object.keys(allHeaders).join(', '));
      return json({ error: 'Missing webhook signature components' }, { status: 401 });
    }

    // Parse webhook event
    let event: WhopWebhookEvent;
    try {
      event = whopClient.parseWebhookEvent(payload);
      console.log(`[Webhook] ✅ Received event: ${event.type}`);
      console.log(`[Webhook] Full event data:`, JSON.stringify(event, null, 2));
    } catch (parseError: any) {
      console.error('[Webhook] Failed to parse event:', parseError.message);
      console.error('[Webhook] Raw payload:', payload);
      return json({ error: 'Invalid webhook payload' }, { status: 400 });
    }

    // Initialize Supabase client with service role for admin operations
    const supabase = createClient(
      env.SUPABASE_URL,
      env.SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    );

    // SECURITY: Check if this webhook event was already processed (idempotency)
    // This prevents race conditions where Whop retries during processing
    console.log(`[Webhook] Checking idempotency for webhook ID: ${webhookId}`);
    
    const { data: existingWebhook, error: webhookCheckError } = await supabase
      .from('webhook_events')
      .select('id, processed_at')
      .eq('webhook_id', webhookId)
      .single();

    if (existingWebhook) {
      console.log(`[Webhook] ✅ Event ${webhookId} already processed at ${existingWebhook.processed_at}`);
      console.log(`[Webhook] Returning success to prevent Whop retry`);
      return json({ received: true, message: 'Event already processed' });
    }

    if (webhookCheckError && webhookCheckError.code !== 'PGRST116') {
      // PGRST116 is "not found" error, which is expected for new webhooks
      console.error('[Webhook] Error checking webhook idempotency:', webhookCheckError);
      // Continue processing - don't fail on idempotency check errors
    }

    // Record this webhook immediately (before processing) to claim it
    const { error: recordError } = await supabase
      .from('webhook_events')
      .insert({
        webhook_id: webhookId,
        event_type: event.type,
        whop_payment_id: event.data?.id || null,
        payload: event
      });

    if (recordError) {
      // If insert fails due to duplicate webhook_id, another instance beat us to it
      if (recordError.code === '23505') { // PostgreSQL unique violation
        console.log(`[Webhook] Another instance already processing ${webhookId}, skipping`);
        return json({ received: true, message: 'Event being processed by another instance' });
      }
      console.error('[Webhook] Error recording webhook event:', recordError);
      // Continue processing despite recording error (better to process than lose payment)
    }

    console.log(`[Webhook] ✅ Webhook event ${webhookId} recorded, proceeding with processing`);

    // Extract RAX.AI user_id - try multiple methods to ensure we find the RIGHT user
    let userId: string | null = null;
    let identificationMethod: string = 'unknown';
    
    // Method 1: Check if we passed user_id in metadata (Whop passes it back)
    const raxUserId = event.data.metadata?.rax_user_id;
    if (raxUserId) {
      console.log(`[Webhook] ✅ Method 1: Found RAX.AI user_id in metadata: ${raxUserId}`);
      userId = raxUserId;
      identificationMethod = 'metadata';
    }
    
    // Method 2: Look up pending checkout session by plan_id (MOST RELIABLE)
    if (!userId) {
      const planId = event.data.plan?.id;
      console.log(`[Webhook] Method 1 failed, trying Method 2: Checkout session lookup for plan ${planId}`);

      // Find the most recent pending session for this plan (within last hour)
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { data: sessions, error: sessionError } = await supabase
        .from('checkout_sessions')
        .select('user_id, session_id')
        .eq('plan_id', planId)
        .eq('status', 'pending')
        .gte('created_at', oneHourAgo)
        .order('created_at', { ascending: false })
        .limit(1);

      if (sessionError) {
        console.error('[Webhook] Error looking up checkout session:', sessionError);
      } else if (sessions && sessions.length > 0) {
        userId = sessions[0].user_id;
        identificationMethod = 'checkout_session';
        console.log(`[Webhook] ✅ Method 2: Found user via checkout session: ${userId}`);
        
        // DON'T mark session as completed yet - wait until credits are successfully granted
        // Store session_id for later
        (event as any)._rax_session_id = sessions[0].session_id;
      } else {
        console.log('[Webhook] Method 2 failed: No recent checkout session found');
      }
    }
    
    // Method 3: Fall back to email matching (LEAST RELIABLE - can match wrong account!)
    if (!userId) {
      const whopEmail = event.data.user?.email;
      
      if (!whopEmail) {
        console.error('[Webhook] All methods failed: No metadata, no session, no email');
        return json({ error: 'Cannot identify user' }, { status: 400 });
      }

      console.log(`[Webhook] Method 2 failed, trying Method 3: Email lookup for ${whopEmail}`);

      // Find RAX.AI user by email using admin API
      const { data: authUsers, error: adminError } = await supabase.auth.admin.listUsers();
      
      if (adminError) {
        console.error('[Webhook] Error with admin API:', adminError);
        console.error('[Webhook] Error details:', JSON.stringify(adminError, null, 2));
        return json({ error: 'Failed to fetch user data', details: adminError.message }, { status: 500 });
      }

      console.log(`[Webhook] Found ${authUsers.users.length} total users in system`);

      const raxUser = authUsers.users.find(u => u.email?.toLowerCase() === whopEmail.toLowerCase());
      
      if (!raxUser) {
        console.error(`[Webhook] ❌ All 3 methods failed to identify user!`);
        console.error(`[Webhook] - Method 1 (metadata): No rax_user_id in metadata`);
        console.error(`[Webhook] - Method 2 (session): No pending session found`);
        console.error(`[Webhook] - Method 3 (email): No user with email ${whopEmail}`);
        console.error(`[Webhook] Available emails:`, authUsers.users.map(u => u.email).join(', '));
        return json({ error: 'User not found in RAX.AI system' }, { status: 404 });
      }

      userId = raxUser.id;
      identificationMethod = 'email_match';
      console.log(`[Webhook] ✅ Method 3: Found user by email: ${userId} (${whopEmail})`);
      console.warn(`[Webhook] ⚠️  WARNING: Using email match - this may grant credits to wrong account if emails don't match!`);
    }
    
    // At this point, userId is set via one of the three methods
    console.log(`[Webhook] ✅ USER IDENTIFIED via ${identificationMethod.toUpperCase()}: ${userId}`);
    console.log(`[Webhook] Now processing payment for this user...`);

    // Initialize subscription service (supabase was already initialized above)
    const subscriptionService = new SubscriptionService(supabase);

    // Handle different webhook events
    switch (event.type) {
      case 'payment.succeeded':
        console.log(`[Webhook] Processing payment.succeeded for user ${userId}`);
        
        // Check if payment was already processed (idempotency)
        const alreadyProcessed = await subscriptionService.isPaymentProcessed(event.data.id);
        
        if (alreadyProcessed) {
          console.log(`[Webhook] Payment ${event.data.id} already processed, skipping`);
          return json({ received: true, message: 'Already processed' });
        }

        // Convert amount from string to cents (e.g., "19.99" -> 1999)
        const amountCents = Math.round(parseFloat(event.data.total) * 100);

        // Grant Pro subscription and credits
        const granted = await subscriptionService.grantProSubscription(userId, {
          whop_payment_id: event.data.id,
          whop_membership_id: event.data.membership.id,
          plan_id: event.data.plan.id,
          amount_cents: amountCents,
        });

        if (!granted) {
          console.error(`[Webhook] Failed to grant subscription for user ${userId}`);
          return json({ error: 'Failed to grant subscription' }, { status: 500 });
        }

        console.log(`[Webhook] Successfully granted Pro subscription to user ${userId}`);

        // NOW mark the checkout session as completed (only after successful credit grant)
        const sessionId = (event as any)._rax_session_id;
        if (sessionId) {
          await supabase
            .from('checkout_sessions')
            .update({
              status: 'completed',
              whop_payment_id: event.data.id,
              completed_at: new Date().toISOString()
            })
            .eq('session_id', sessionId);
          console.log(`[Webhook] Marked checkout session ${sessionId} as completed`);
        }
        
        break;

      case 'payment.refunded':
      case 'refund.created':
        console.log(`[Webhook] Processing refund for user ${userId}`);
        
        // Record refund
        await subscriptionService.recordRefund(event.data.id);
        
        // Optionally revoke subscription
        await subscriptionService.revokeProSubscription(userId, 'payment_refunded');
        
        console.log(`[Webhook] Processed refund for user ${userId}`);
        break;

      case 'membership.went_valid':
      case 'membership_activated':
        console.log(`[Webhook] Processing membership activation for user ${userId}`);
        
        // Membership became valid (e.g., after payment failure recovery)
        // Re-grant Pro tier if needed
        const currentTier = await subscriptionService.getUserSubscriptionTier(userId);
        
        if (currentTier !== 'pro') {
          const amountCentsActivation = Math.round(parseFloat(event.data.total || '0') * 100);
          await subscriptionService.grantProSubscription(userId, {
            whop_payment_id: event.data.id,
            whop_membership_id: event.data.membership.id,
            plan_id: event.data.plan.id,
            amount_cents: amountCentsActivation,
          });

          // Mark checkout session as completed
          const sessionId = (event as any)._rax_session_id;
          if (sessionId) {
            await supabase
              .from('checkout_sessions')
              .update({
                status: 'completed',
                whop_payment_id: event.data.id,
                completed_at: new Date().toISOString()
              })
              .eq('session_id', sessionId);
          }
        }
        
        console.log(`[Webhook] Membership activated for user ${userId}`);
        break;

      case 'membership.went_invalid':
      case 'membership_deactivated':
        console.log(`[Webhook] Processing membership deactivation for user ${userId}`);
        
        // Membership became invalid (cancelled, expired, or payment failed)
        await subscriptionService.revokeProSubscription(userId, 'membership_went_invalid');
        
        console.log(`[Webhook] Revoked subscription for user ${userId}`);
        break;

      case 'membership.deleted':
      case 'membership_deleted':
        console.log(`[Webhook] Processing membership deletion for user ${userId}`);
        
        // Membership was deleted
        await subscriptionService.revokeProSubscription(userId, 'membership_deleted');
        
        console.log(`[Webhook] Membership deleted for user ${userId}`);
        break;

      case 'payment.failed':
        console.log(`[Webhook] Payment failed for user ${userId}, no action taken`);
        break;

      default:
        console.log(`[Webhook] Unhandled event type: ${event.type}`);
        // Return success for unhandled events to prevent retries
        break;
    }

    return json({ received: true });
  } catch (error: any) {
    console.error('[Webhook] Error processing webhook:', error);
    return json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
  }
