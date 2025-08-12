import cliProgress from 'cli-progress';
import colors from 'colors';
import { logger } from './logger.js';

/**
 * Enhanced progress tracking system for website crawling operations
 */
export class ProgressTracker {
  constructor(options = {}) {
    this.options = {
      showProgress: true,
      showStats: true,
      updateInterval: 100,
      ...options,
    };

    this.stats = {
      totalFiles: 0,
      downloadedFiles: 0,
      failedFiles: 0,
      skippedFiles: 0,
      totalBytes: 0,
      downloadedBytes: 0,
      startTime: null,
      endTime: null,
    };

    this.progressBar = null;
    this.multiBar = null;
    this.isActive = false;
  }

  /**
   * Initialize progress tracking
   * @param {number} totalFiles - Total number of files to process
   */
  start(totalFiles = 0) {
    this.stats.totalFiles = totalFiles;
    this.stats.startTime = Date.now();
    this.isActive = true;

    if (!this.options.showProgress) {
      return;
    }

    // Create multi-bar container for multiple progress bars
    this.multiBar = new cliProgress.MultiBar({
      clearOnComplete: false,
      hideCursor: true,
      format: ' {bar} | {filename} | {value}/{total} | {percentage}% | ETA: {eta}s | Speed: {speed}',
      barCompleteChar: '\u2588',
      barIncompleteChar: '\u2591',
    }, cliProgress.Presets.shades_grey);

    // Main progress bar
    this.progressBar = this.multiBar.create(totalFiles || 100, 0, {
      filename: 'Overall Progress'.padEnd(20),
      speed: '0 files/s',
    });

    logger.info(`🚀 Starting download of ${totalFiles} files`);
  }

  /**
   * Update progress for a completed file
   * @param {string} filename - Name of the completed file
   * @param {number} bytes - Size of the file in bytes
   * @param {boolean} success - Whether the download was successful
   */
  updateFile(filename, bytes = 0, success = true) {
    if (!this.isActive) return;

    if (success) {
      this.stats.downloadedFiles++;
      this.stats.downloadedBytes += bytes;
    } else {
      this.stats.failedFiles++;
    }

    if (this.progressBar) {
      const speed = this.calculateSpeed();
      this.progressBar.update(this.stats.downloadedFiles + this.stats.failedFiles, {
        filename: this.truncateFilename(filename),
        speed: `${speed} files/s`,
      });
    }
  }

  /**
   * Update progress for a skipped file
   * @param {string} filename - Name of the skipped file
   */
  skipFile(filename) {
    if (!this.isActive) return;

    this.stats.skippedFiles++;
    
    if (this.progressBar) {
      const speed = this.calculateSpeed();
      this.progressBar.update(this.stats.downloadedFiles + this.stats.failedFiles + this.stats.skippedFiles, {
        filename: this.truncateFilename(filename) + ' (skipped)',
        speed: `${speed} files/s`,
      });
    }
  }

  /**
   * Set the total number of files (useful when discovered dynamically)
   * @param {number} total - Total number of files
   */
  setTotal(total) {
    this.stats.totalFiles = total;
    if (this.progressBar) {
      this.progressBar.setTotal(total);
    }
  }

  /**
   * Complete progress tracking and show final statistics
   */
  complete() {
    if (!this.isActive) return;

    this.stats.endTime = Date.now();
    this.isActive = false;

    if (this.multiBar) {
      this.multiBar.stop();
    }

    if (this.options.showStats) {
      this.showFinalStats();
    }
  }

  /**
   * Calculate current download speed
   * @private
   */
  calculateSpeed() {
    if (!this.stats.startTime) return 0;
    
    const elapsedSeconds = (Date.now() - this.stats.startTime) / 1000;
    const totalProcessed = this.stats.downloadedFiles + this.stats.failedFiles;
    
    return elapsedSeconds > 0 ? (totalProcessed / elapsedSeconds).toFixed(1) : 0;
  }

  /**
   * Truncate filename for display
   * @private
   */
  truncateFilename(filename, maxLength = 20) {
    if (filename.length <= maxLength) {
      return filename.padEnd(maxLength);
    }
    return '...' + filename.slice(-(maxLength - 3));
  }

  /**
   * Format bytes for human-readable display
   * @private
   */
  formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  /**
   * Format duration for human-readable display
   * @private
   */
  formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    if (hours > 0) {
      return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds % 60}s`;
    } else {
      return `${seconds}s`;
    }
  }

  /**
   * Show final statistics
   * @private
   */
  showFinalStats() {
    const duration = this.stats.endTime - this.stats.startTime;
    const avgSpeed = duration > 0 ? (this.stats.downloadedFiles / (duration / 1000)).toFixed(2) : 0;

    console.log('\n' + '='.repeat(60));
    console.log(colors.green.bold('📊 DOWNLOAD STATISTICS'));
    console.log('='.repeat(60));
    
    console.log(`${colors.cyan('Total Files:')}      ${this.stats.totalFiles}`);
    console.log(`${colors.green('Downloaded:')}      ${this.stats.downloadedFiles}`);
    console.log(`${colors.yellow('Skipped:')}        ${this.stats.skippedFiles}`);
    console.log(`${colors.red('Failed:')}         ${this.stats.failedFiles}`);
    console.log(`${colors.blue('Total Size:')}      ${this.formatBytes(this.stats.downloadedBytes)}`);
    console.log(`${colors.magenta('Duration:')}       ${this.formatDuration(duration)}`);
    console.log(`${colors.cyan('Average Speed:')}   ${avgSpeed} files/s`);
    
    const successRate = this.stats.totalFiles > 0 
      ? ((this.stats.downloadedFiles / this.stats.totalFiles) * 100).toFixed(1)
      : 0;
    
    console.log(`${colors.green('Success Rate:')}   ${successRate}%`);
    console.log('='.repeat(60));

    if (this.stats.failedFiles > 0) {
      console.log(colors.yellow(`⚠️  ${this.stats.failedFiles} files failed to download. Check logs for details.`));
    }

    if (this.stats.downloadedFiles > 0) {
      console.log(colors.green(`✅ Successfully downloaded ${this.stats.downloadedFiles} files!`));
    }
  }

  /**
   * Get current statistics
   * @returns {Object} Current statistics
   */
  getStats() {
    return { ...this.stats };
  }

  /**
   * Create a simple progress indicator for smaller operations
   * @param {string} message - Progress message
   * @returns {Function} Update function
   */
  static createSimpleProgress(message) {
    const spinner = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
    let i = 0;
    
    const interval = setInterval(() => {
      process.stdout.write(`\r${spinner[i]} ${message}`);
      i = (i + 1) % spinner.length;
    }, 100);

    return {
      update: (newMessage) => {
        message = newMessage;
      },
      complete: (finalMessage) => {
        clearInterval(interval);
        process.stdout.write(`\r✅ ${finalMessage}\n`);
      },
      fail: (errorMessage) => {
        clearInterval(interval);
        process.stdout.write(`\r❌ ${errorMessage}\n`);
      }
    };
  }
}
