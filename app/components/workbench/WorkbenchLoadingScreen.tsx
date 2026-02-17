/**
 * Workbench Loading Screen
 *
 * FULL-SCREEN loading overlay that shows just the REX logo
 * while workbench components initialize and LLM starts responding.
 */

import { motion } from 'framer-motion';

export function WorkbenchLoadingScreen() {
  return (
    <motion.div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{
        duration: 0.8,
        ease: [0.43, 0.13, 0.23, 0.96] // Custom easing for smooth fade
      }}
    >
      {/* Starfield background */}
      <div className="absolute inset-0 bg-gradient-to-b from-black via-gray-900 to-black">
        <div className="absolute inset-0 opacity-20">
          {[...Array(20)].map((_, i) => (
            <div
              key={i}
              className="absolute rounded-full bg-white"
              style={{
                width: Math.random() * 2 + 1 + 'px',
                height: Math.random() * 2 + 1 + 'px',
                top: Math.random() * 100 + '%',
                left: Math.random() * 100 + '%',
                animation: `pulse ${Math.random() * 3 + 2}s infinite`,
              }}
            />
          ))}
        </div>
      </div>

      {/* RAX logo - centered and pulsing */}
      <motion.img
        src="/ai.v2.png"
        alt="Rax"
        className="relative z-10 w-32 h-auto"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{
          opacity: 1,
          scale: 1,
        }}
        transition={{
          duration: 0.5,
          ease: "easeOut"
        }}
        style={{
          animation: 'pulse 2s ease-in-out infinite',
        }}
      />
    </motion.div>
  );
}
