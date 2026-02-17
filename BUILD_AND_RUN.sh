#!/bin/bash

echo "🔨 Building Electron Preload Script..."
pnpm electron:build:preload

if [ $? -eq 0 ]; then
    echo "✅ Preload build successful!"
    echo ""
    echo "🚀 Starting Electron in development mode..."
    echo ""
    pnpm electron:dev
else
    echo "❌ Build failed. Please check the errors above."
    exit 1
fi
