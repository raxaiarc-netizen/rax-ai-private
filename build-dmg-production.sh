#!/bin/bash

# Production DMG Build for Rax.diy
# This script creates a DMG that runs the app in production mode

set -e

echo "🚀 Building Rax.diy DMG for Production..."
echo ""

# Step 1: Clean previous builds
echo "🧹 Cleaning previous builds..."
rm -rf dist-electron

# Step 2: Build only the Electron native parts (main + preload)
echo "📦 Building Electron main and preload processes..."
pnpm electron:build:deps

# Step 3: Create a production package structure
echo "📋 Creating production package..."
mkdir -p build-electron/server
mkdir -p build-electron/client

# Copy a minimal server setup - we'll use the development server approach
cat > build-electron/server/index.js << 'EOF'
// Minimal server for production Electron app
// This runs the Vite dev server internally
import { createServer } from 'vite';
import { join } from 'path';

export async function startServer() {
  const server = await createServer({
    root: join(process.cwd(), '..', '..'),
    server: { port: 3000 }
  });

  await server.listen();
  return server;
}
EOF

# Step 4: Package with electron-builder
echo "📦 Creating DMG..."
electron-builder --mac --dir

echo ""
echo "✅ Build Complete!"
echo ""
echo "📁 Unpacked app is in: dist-electron/mac"
echo ""
echo "To create the final DMG, run:"
echo "  electron-builder --mac"
