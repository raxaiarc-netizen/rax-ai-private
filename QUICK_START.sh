#!/bin/bash

# Quick Start: Build and Test Rax.diy DMG
# This script helps you quickly build and test your DMG

echo "🚀 Rax.diy DMG Quick Start"
echo "================================"
echo ""

# Check if pnpm is installed
if ! command -v pnpm &> /dev/null; then
    echo "❌ Error: pnpm is not installed"
    echo "Install it with: npm install -g pnpm"
    exit 1
fi

echo "✅ pnpm is installed"

# Check Node.js version
NODE_VERSION=$(node -v | cut -d 'v' -f 2 | cut -d '.' -f 1)
if [ "$NODE_VERSION" -lt 18 ]; then
    echo "❌ Error: Node.js version must be >= 18.18.0"
    echo "Current version: $(node -v)"
    exit 1
fi

echo "✅ Node.js version is compatible: $(node -v)"
echo ""

# Install dependencies
echo "📦 Installing dependencies..."
pnpm install

echo ""
echo "🎨 Generating app icons..."
# Create icon from PNG
mkdir -p build-resources/icon.iconset

# Generate all icon sizes
sips -z 16 16 public/ai.v2.png --out build-resources/icon.iconset/icon_16x16.png
sips -z 32 32 public/ai.v2.png --out build-resources/icon.iconset/icon_16x16@2x.png
sips -z 32 32 public/ai.v2.png --out build-resources/icon.iconset/icon_32x32.png
sips -z 64 64 public/ai.v2.png --out build-resources/icon.iconset/icon_32x32@2x.png
sips -z 128 128 public/ai.v2.png --out build-resources/icon.iconset/icon_128x128.png
sips -z 256 256 public/ai.v2.png --out build-resources/icon.iconset/icon_128x128@2x.png
sips -z 256 256 public/ai.v2.png --out build-resources/icon.iconset/icon_256x256.png
sips -z 512 512 public/ai.v2.png --out build-resources/icon.iconset/icon_256x256@2x.png
sips -z 512 512 public/ai.v2.png --out build-resources/icon.iconset/icon_512x512.png
sips -z 1024 1024 public/ai.v2.png --out build-resources/icon.iconset/icon_512x512@2x.png

# Convert to ICNS
iconutil -c icns build-resources/icon.iconset -o build-resources/icon.icns

echo "✅ Icons generated successfully"
echo ""

# Build the DMG
echo "🔨 Building DMG..."
echo "This may take a few minutes..."
echo ""

pnpm electron:build:mac

echo ""
echo "================================"
echo "✅ Build Complete!"
echo ""
echo "📁 Your DMG files are located in: dist-electron/"
echo ""

# List the DMG files
if [ -d "dist-electron" ]; then
    echo "Generated files:"
    ls -lh dist-electron/*.dmg 2>/dev/null || echo "No DMG files found"
    echo ""
    echo "To install:"
    echo "1. Open the DMG file"
    echo "2. Drag Rax to the Applications folder"
    echo "3. Launch Rax from Applications"
    echo "4. The welcome page will appear on first launch!"
    echo ""
    echo "To test the welcome page again:"
    echo "  - Delete: ~/Library/Application Support/Rax/config.json"
    echo "  - Or run in Developer Console: window.electronAPI.app.resetFirstLaunch()"
else
    echo "❌ Build directory not found. Build may have failed."
    exit 1
fi
