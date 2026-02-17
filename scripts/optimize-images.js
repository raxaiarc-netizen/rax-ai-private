#!/usr/bin/env node

/**
 * Image Optimization Script
 * Optimizes PNG and JPG images in the public directory
 * Requires: pnpm add -D sharp
 */

import sharp from 'sharp';
import { readdir, stat } from 'fs/promises';
import { join, extname } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const PUBLIC_DIR = join(__dirname, '../public');
const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg'];

async function optimizeImage(filePath) {
  const ext = extname(filePath).toLowerCase();
  
  try {
    const stats = await stat(filePath);
    const originalSize = stats.size;
    
    console.log(`Optimizing: ${filePath} (${(originalSize / 1024).toFixed(1)}KB)`);
    
    const image = sharp(filePath);
    const metadata = await image.metadata();
    
    if (ext === '.png') {
      await image
        .png({ 
          quality: 80, 
          compressionLevel: 9,
          palette: true // Use palette for smaller file size
        })
        .toFile(filePath + '.tmp');
    } else if (ext === '.jpg' || ext === '.jpeg') {
      await image
        .jpeg({ 
          quality: 85,
          mozjpeg: true // Use mozjpeg for better compression
        })
        .toFile(filePath + '.tmp');
    }
    
    // Replace original with optimized
    const { rename } = await import('fs/promises');
    await rename(filePath + '.tmp', filePath);
    
    const newStats = await stat(filePath);
    const newSize = newStats.size;
    const saved = ((originalSize - newSize) / originalSize * 100).toFixed(1);
    
    console.log(`  ✓ Saved ${saved}% (${(originalSize / 1024).toFixed(1)}KB → ${(newSize / 1024).toFixed(1)}KB)`);
  } catch (error) {
    console.error(`  ✗ Error optimizing ${filePath}:`, error.message);
  }
}

async function findImages(dir) {
  const images = [];
  
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      
      if (entry.isDirectory()) {
        images.push(...await findImages(fullPath));
      } else if (IMAGE_EXTENSIONS.includes(extname(entry.name).toLowerCase())) {
        images.push(fullPath);
      }
    }
  } catch (error) {
    console.error(`Error reading directory ${dir}:`, error.message);
  }
  
  return images;
}

async function main() {
  console.log('🖼️  Image Optimization Tool\n');
  
  const images = await findImages(PUBLIC_DIR);
  
  if (images.length === 0) {
    console.log('No images found to optimize.');
    return;
  }
  
  console.log(`Found ${images.length} image(s) to optimize\n`);
  
  for (const image of images) {
    await optimizeImage(image);
  }
  
  console.log('\n✨ Image optimization complete!');
}

main().catch(console.error);
