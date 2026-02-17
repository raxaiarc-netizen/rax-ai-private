#!/bin/bash

# Deploy Rax Router Worker
# This Worker handles routing for both the main platform and user app subdomains

set -e

echo "🚀 Deploying Rax Router Worker..."
echo ""

# Check if wrangler is installed
if ! command -v wrangler &> /dev/null; then
    echo "❌ Error: wrangler CLI not found"
    echo "Install it with: npm install -g wrangler"
    exit 1
fi

# Deploy Worker
echo "📦 Building and deploying Worker..."
cd "$(dirname "$0")/worker"
npx wrangler deploy

echo ""
echo "✅ Worker deployed successfully!"
echo ""
echo "🌐 Your Worker is now handling:"
echo "   - Main platform: https://rax-ai.com"
echo "   - User apps: https://*.rax-ai.com"
echo ""
echo "📋 Next steps:"
echo "   1. Visit https://rax-ai.com (should load the platform)"
echo "   2. Deploy a test app"
echo "   3. Visit the app subdomain (should work now!)"
echo ""
