#!/bin/bash

# Final DMG Build - Package Existing App
# This packages your existing working app into a DMG

set -e

echo "🚀 Building Rax.diy DMG (Final Approach)..."
echo ""

# Clean
echo "🧹 Cleaning..."
rm -rf dist-electron

# Build only Electron main and preload
echo "📦 Building Electron processes..."
pnpm electron:build:deps

echo ""
echo "✅ Electron processes built!"
echo ""
echo "📦 Creating DMG package..."
echo "This will package the app for development/testing use."
echo ""

# Package with electron-builder, using the development server
electron-builder --mac --config electron-builder.yml --dir

echo ""
echo "✅ App packaged!"
echo ""
echo "📁 Unpacked app location:"
echo "   dist-electron/mac/Rax.app"
echo ""
echo "To create the final DMG:"
echo "   electron-builder --mac --config electron-builder.yml"
echo ""
echo "Or test the app now:"
echo "   open dist-electron/mac/Rax.app"
