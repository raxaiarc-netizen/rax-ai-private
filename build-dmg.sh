#!/bin/bash

# Build DMG for Rax.diy
# This script builds a macOS DMG installer with proper icons and configuration

set -e

echo "🚀 Building Rax.diy DMG..."

# Clean previous builds
echo "🧹 Cleaning previous builds..."
rm -rf dist-electron

# Build the Electron app
echo "📦 Building Electron app..."
pnpm electron:build:mac

echo "✅ DMG build complete!"
echo "📁 DMG file location: dist-electron/"
ls -lh dist-electron/*.dmg
