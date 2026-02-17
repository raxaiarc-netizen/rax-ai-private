#!/bin/bash

# Deploy Rax Platform to Cloudflare Pages
# This script builds and deploys the Rax platform

set -e  # Exit on error

echo "🚀 Deploying Rax Platform to Cloudflare Pages"
echo "=============================================="
echo ""

# Check if dependencies are installed
if [ ! -d "node_modules" ]; then
    echo "📦 Installing dependencies..."
    npm install
else
    echo "✅ Dependencies already installed"
fi

echo ""
echo "🔨 Building project..."
npm run build

echo ""
echo "📤 Deploying to Cloudflare Pages..."
wrangler pages deploy ./build/client --project-name=rax

echo ""
echo "✅ Deployment complete!"
echo ""
echo "🌐 Your Rax platform is now live!"
echo ""
echo "Next steps:"
echo "1. Set environment variables in Cloudflare Dashboard"
echo "2. Configure DNS for wildcard subdomain (*.rax.diy)"
echo "3. Run database migration in Supabase"
echo "4. Test deploying an app!"
echo ""
echo "See NEXT_STEPS.md for detailed instructions."
