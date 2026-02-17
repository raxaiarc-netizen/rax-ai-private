#!/bin/bash

# Production Secrets Setup Script for Cloudflare Workers
# This script helps you set all required production secrets at once

set -e

echo "🚀 Rax.AI Production Secrets Setup"
echo "===================================="
echo ""
echo "This script will guide you through setting up all required production secrets."
echo "Make sure you have wrangler CLI installed and authenticated."
echo ""

# Check if wrangler is installed
if ! command -v wrangler &> /dev/null; then
    echo "❌ Error: wrangler CLI not found"
    echo "Install it with: npm install -g wrangler"
    exit 1
fi

# Check if authenticated
if ! wrangler whoami &> /dev/null; then
    echo "❌ Error: Not authenticated with Cloudflare"
    echo "Run: wrangler login"
    exit 1
fi

echo "✅ Wrangler CLI found and authenticated"
echo ""

# Function to set a secret
set_secret() {
    local secret_name=$1
    local secret_description=$2
    local is_required=$3
    
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    echo "Setting: $secret_name"
    echo "Purpose: $secret_description"
    
    if [ "$is_required" = "required" ]; then
        echo "Status: ⚠️  REQUIRED"
    else
        echo "Status: 📦 Optional"
    fi
    
    echo ""
    read -p "Do you want to set this secret? (y/n): " -n 1 -r
    echo ""
    
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        echo "Please enter the secret value (it will be hidden):"
        # Use Pages command for Cloudflare Pages
        wrangler pages secret put "$secret_name" --project-name=rax
        echo "✅ $secret_name set successfully"
    else
        echo "⏭️  Skipped $secret_name"
    fi
    echo ""
}

# Required Secrets
echo "📋 REQUIRED SECRETS"
echo "==================="
echo ""

set_secret "ANTHROPIC_API_KEY" "AI provider API key for Claude models" "required"
set_secret "SUPABASE_ANON_KEY" "Supabase anonymous key for authentication" "required"
set_secret "SUPABASE_SERVICE_ROLE_KEY" "Supabase service role key for admin operations" "required"

# Optional Secrets
echo ""
echo "📦 OPTIONAL SECRETS"
echo "==================="
echo ""

set_secret "AWS_SECRET_ACCESS_KEY" "AWS secret key for S3 file storage" "optional"
set_secret "WHOP_API_KEY" "Whop API key for payment integration" "optional"
set_secret "WHOP_WEBHOOK_SECRET" "Whop webhook secret for payment verification" "optional"
set_secret "VERCEL_API_TOKEN" "Vercel API token for deployment integration" "optional"

echo ""
echo "✅ Production secrets setup complete!"
echo ""
echo "Next steps:"
echo "1. Build your application: npm run build"
echo "2. Deploy to production: npm run deploy"
echo "3. Verify deployment: Visit your Cloudflare Pages URL"
echo ""
echo "📖 For more details, see: PRODUCTION_SETUP.md"
