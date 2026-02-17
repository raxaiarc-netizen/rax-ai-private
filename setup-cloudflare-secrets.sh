#!/bin/bash

# Setup Cloudflare Secrets for Rax Deployment System
# Run this script to configure all required secrets

echo "🔐 Setting up Cloudflare Secrets..."
echo ""
echo "Your Cloudflare Account ID: be4faa589079597d0687c6b167f01d28"
echo ""

# Set CLOUDFLARE_ACCOUNT_ID as a non-secret variable (it's not sensitive)
echo "Setting CLOUDFLARE_ACCOUNT_ID..."
wrangler secret put CLOUDFLARE_ACCOUNT_ID <<< "be4faa589079597d0687c6b167f01d28"

# Set CLOUDFLARE_API_TOKEN (you need to create this in Cloudflare Dashboard)
echo ""
echo "Setting CLOUDFLARE_API_TOKEN..."
echo "📝 You need a Cloudflare API Token with these permissions:"
echo "   - Account > Cloudflare Pages > Edit"
echo "   - Account > Workers KV Storage > Edit"
echo ""
echo "Create one at: https://dash.cloudflare.com/profile/api-tokens"
echo "Then paste it when prompted:"
wrangler secret put CLOUDFLARE_API_TOKEN

# Verify other existing secrets are set
echo ""
echo "✅ Cloudflare-specific secrets configured!"
echo ""
echo "📋 Make sure these other secrets are also set in Cloudflare Dashboard:"
echo "   - ANTHROPIC_API_KEY"
echo "   - AWS_SECRET_ACCESS_KEY"
echo "   - SUPABASE_ANON_KEY"
echo "   - SUPABASE_SERVICE_ROLE_KEY"
echo "   - WHOP_API_KEY"
echo "   - WHOP_WEBHOOK_SECRET"
echo "   - RAILWAY_API_TOKEN (if keeping Railway as backup)"
echo ""
echo "To set them, go to:"
echo "https://dash.cloudflare.com/ → Workers & Pages → rax → Settings → Variables"
