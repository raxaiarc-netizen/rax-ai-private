/**
 * Performance monitoring utility
 * Tracks and logs key performance metrics
 */

export interface PerformanceMetrics {
  fcp: number | null; // First Contentful Paint
  lcp: number | null; // Largest Contentful Paint
  fid: number | null; // First Input Delay
  cls: number | null; // Cumulative Layout Shift
  ttfb: number | null; // Time to First Byte
  domContentLoaded: number | null;
  loadComplete: number | null;
}

class PerformanceMonitor {
  private metrics: Partial<PerformanceMetrics> = {};

  constructor() {
    if (typeof window === 'undefined') {
      return;
    }

    // Initialize monitoring
    this.observePerformance();
  }

  private observePerformance() {
    // Observe paint timing
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.entryType === 'paint') {
            if (entry.name === 'first-contentful-paint') {
              this.metrics.fcp = entry.startTime;
            }
          }
          
          if (entry.entryType === 'largest-contentful-paint') {
            this.metrics.lcp = entry.startTime;
          }
          
          if (entry.entryType === 'first-input') {
            this.metrics.fid = (entry as any).processingStart - entry.startTime;
          }
          
          if (entry.entryType === 'layout-shift' && !(entry as any).hadRecentInput) {
            this.metrics.cls = (this.metrics.cls || 0) + (entry as any).value;
          }
        }
      });

      // Observe different entry types
      observer.observe({ entryTypes: ['paint', 'largest-contentful-paint', 'first-input', 'layout-shift'] });
    } catch (e) {
      console.warn('Performance Observer not supported');
    }

    // Track navigation timing
    if (window.performance && window.performance.timing) {
      window.addEventListener('load', () => {
        setTimeout(() => {
          const timing = window.performance.timing;
          this.metrics.ttfb = timing.responseStart - timing.requestStart;
          this.metrics.domContentLoaded = timing.domContentLoadedEventEnd - timing.navigationStart;
          this.metrics.loadComplete = timing.loadEventEnd - timing.navigationStart;
          
          this.logMetrics();
        }, 0);
      });
    }
  }

  private logMetrics() {
    if (process.env.NODE_ENV === 'development') {
      console.group('🚀 Performance Metrics');
      console.log('First Contentful Paint (FCP):', this.formatTime(this.metrics.fcp));
      console.log('Largest Contentful Paint (LCP):', this.formatTime(this.metrics.lcp));
      console.log('First Input Delay (FID):', this.formatTime(this.metrics.fid));
      console.log('Cumulative Layout Shift (CLS):', this.metrics.cls?.toFixed(3) || 'N/A');
      console.log('Time to First Byte (TTFB):', this.formatTime(this.metrics.ttfb));
      console.log('DOM Content Loaded:', this.formatTime(this.metrics.domContentLoaded));
      console.log('Load Complete:', this.formatTime(this.metrics.loadComplete));
      console.groupEnd();

      // Performance grading
      this.gradePerformance();
    }
  }

  private formatTime(ms: number | null | undefined): string {
    if (ms === null || ms === undefined) return 'N/A';
    return `${ms.toFixed(2)}ms`;
  }

  private gradePerformance() {
    const { fcp, lcp, fid, cls } = this.metrics;
    
    const grades: string[] = [];
    
    // FCP grading (< 1800ms is good)
    if (fcp) {
      grades.push(fcp < 1800 ? '✅ FCP: Good' : fcp < 3000 ? '⚠️ FCP: Needs Improvement' : '❌ FCP: Poor');
    }
    
    // LCP grading (< 2500ms is good)
    if (lcp) {
      grades.push(lcp < 2500 ? '✅ LCP: Good' : lcp < 4000 ? '⚠️ LCP: Needs Improvement' : '❌ LCP: Poor');
    }
    
    // FID grading (< 100ms is good)
    if (fid) {
      grades.push(fid < 100 ? '✅ FID: Good' : fid < 300 ? '⚠️ FID: Needs Improvement' : '❌ FID: Poor');
    }
    
    // CLS grading (< 0.1 is good)
    if (cls !== null && cls !== undefined) {
      grades.push(cls < 0.1 ? '✅ CLS: Good' : cls < 0.25 ? '⚠️ CLS: Needs Improvement' : '❌ CLS: Poor');
    }

    if (grades.length > 0) {
      console.group('📊 Performance Grades');
      grades.forEach(grade => console.log(grade));
      console.groupEnd();
    }
  }

  public getMetrics(): Partial<PerformanceMetrics> {
    return { ...this.metrics };
  }
}

// Export singleton instance
export const performanceMonitor = new PerformanceMonitor();
