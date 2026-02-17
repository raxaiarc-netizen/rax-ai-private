#!/bin/bash

# Simplified DMG Build Script for Rax.diy
# This creates a DMG without modifying the complex build system

set -e

echo "🚀 Building Rax.diy DMG (Simplified Approach)..."
echo ""

# Step 1: Clean previous builds
echo "🧹 Cleaning previous builds..."
rm -rf dist-electron build-electron

# Step 2: Build Electron components only (skip remix build issues)
echo "📦 Building Electron main and preload..."
pnpm electron:build:deps

# Step 3: Use the existing web build
echo "🌐 Using existing web build..."
if [ ! -d "build/client" ]; then
    echo "⚠️  No web build found. Building web app first..."
    pnpm build
fi

# Step 4: Copy web build to electron build location
echo "📋 Preparing Electron build..."
mkdir -p build-electron
cp -r build/* build-electron/ 2>/dev/null || true

# Step 5: Package with electron-builder
echo "📦 Packaging with electron-builder..."
electron-builder --mac --config electron-builder.yml

echo ""
echo "✅ DMG Build Complete!"
echo ""
echo "📁 Your DMG files are in: dist-electron/"
ls -lh dist-electron/*.dmg 2>/dev/null || echo "No DMG files found"
