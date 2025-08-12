import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { mkdirp } from 'mkdirp';
import pLimit from 'p-limit';
import { logger } from '../utils/logger.js';
import { ProgressTracker } from '../utils/ProgressTracker.js';
import { NetworkError, FileSystemError, TimeoutError } from '../errors/index.js';

/**
 * Enhanced Downloader service with retry mechanisms, better error handling,
 * progress tracking, and configurable options for professional website crawling
 */
export class Downloader {
  constructor(config = {}) {
    this.config = {
      site_url: '',
      output: 'downloaded_site',
      timeout: 30000,
      maxConcurrent: 5,
      retryAttempts: 3,
      retryDelay: 1000,
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      customHeaders: {},
      followRedirects: true,
      maxRedirects: 5,
      delay: 0,
      showProgress: !config.quiet,
      ...config
    };
    
    this.baseUrl = this.config.site_url || this.config.url;

    // Initialize download statistics
    this.downloadStats = {
      total: 0,
      completed: 0,
      failed: 0,
      skipped: 0,
      totalBytes: 0,
      downloadedBytes: 0,
    };

    // Initialize progress tracker
    this.progressTracker = new ProgressTracker({
      showProgress: this.config.showProgress,
      showStats: true,
    });

    // Create concurrency limiter
    this.limit = pLimit(this.config.maxConcurrent);

    // Create axios instance with default configuration
    this.axiosInstance = axios.create({
      timeout: this.config.timeout,
      maxRedirects: this.config.maxRedirects,
      headers: {
        'User-Agent': this.config.userAgent,
        ...this.config.customHeaders,
      },
      validateStatus: (status) => status >= 200 && status < 400,
    });

    // Add request interceptor for delays
    if (this.config.delay > 0) {
      this.axiosInstance.interceptors.request.use(async (config) => {
        if (this.config.delay > 0) {
          await this.sleep(this.config.delay);
        }
        return config;
      });
    }

    // Add response interceptor for progress tracking
    this.axiosInstance.interceptors.response.use(
      (response) => {
        // Track downloaded bytes
        const contentLength = response.headers['content-length'];
        if (contentLength) {
          this.downloadStats.downloadedBytes += parseInt(contentLength, 10);
        }
        return response;
      },
      (error) => {
        return Promise.reject(error);
      }
    );
  }

  /**
   * Sleep for specified milliseconds
   * @param {number} ms - Milliseconds to sleep
   */
  async sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Start progress tracking
   * @param {number} totalFiles - Total number of files to download
   */
  startProgress(totalFiles) {
    this.downloadStats.total = totalFiles;
    this.progressTracker.start(totalFiles);
  }

  /**
   * Complete progress tracking
   */
  completeProgress() {
    this.progressTracker.complete();
  }

  /**
   * Download multiple files with concurrency control
   * @param {Array} downloadTasks - Array of {url, localPath} objects
   * @returns {Promise<Array>} Array of download results
   */
  async downloadFiles(downloadTasks) {
    if (!Array.isArray(downloadTasks) || downloadTasks.length === 0) {
      return [];
    }

    this.startProgress(downloadTasks.length);

    try {
      const results = await Promise.allSettled(
        downloadTasks.map(task => 
          this.limit(() => this.downloadFileWithProgress(task.url, task.localPath))
        )
      );

      this.completeProgress();
      return results;
    } catch (error) {
      this.completeProgress();
      throw error;
    }
  }

  /**
   * Download a file with progress tracking
   * @private
   */
  async downloadFileWithProgress(url, localPath, options = {}) {
    const filename = path.basename(localPath);
    
    try {
      const result = await this.downloadFile(url, localPath, options);
      
      if (result) {
        // Get file size for progress tracking
        const stats = await fs.promises.stat(localPath).catch(() => ({ size: 0 }));
        this.progressTracker.updateFile(filename, stats.size, true);
      } else {
        this.progressTracker.skipFile(filename);
      }
      
      return result;
    } catch (error) {
      this.progressTracker.updateFile(filename, 0, false);
      throw error;
    }
  }

  /**
   * Download a file with retry mechanism and proper error handling
   * @param {string} url - URL to download
   * @param {string} localPath - Local path to save the file
   * @param {Object} options - Additional download options
   * @returns {Promise<boolean>} Success status
   */
  async downloadFile(url, localPath, options = {}) {
    // Check if file already exists
    if (await this.fileExists(localPath)) {
      logger.debug(`File already exists, skipping: ${localPath}`);
      this.downloadStats.skipped++;
      return true;
    }

    if (url.startsWith('//')){
        url = `https:${url}`
    }

    const downloadOptions = {
      retryAttempts: this.config.retryAttempts,
      retryDelay: this.config.retryDelay,
      ...options,
    };

    let lastError;
    
    for (let attempt = 1; attempt <= downloadOptions.retryAttempts; attempt++) {
      try {
        await this._downloadFileAttempt(url, localPath);
        this.downloadStats.completed++;
        logger.info(`Downloaded (attempt ${attempt}): ${url} -> ${localPath}`);
        return true;
        
      } catch (error) {
        lastError = error;
        
        if (attempt < downloadOptions.retryAttempts) {
          const delay = downloadOptions.retryDelay * Math.pow(2, attempt - 1); // Exponential backoff
          logger.warn(`Download failed (attempt ${attempt}/${downloadOptions.retryAttempts}): ${url}. Retrying in ${delay}ms...`);
          await this.sleep(delay);
        } else {
          logger.error(`Download failed after ${downloadOptions.retryAttempts} attempts: ${url} - ${error.message}`);
          this.downloadStats.failed++;
        }
      }
    }

    // Handle final failure
    if (lastError) {
      if (lastError.code === 'ENOTFOUND' || lastError.code === 'ECONNREFUSED') {
        throw new NetworkError(`Network error downloading ${url}: ${lastError.message}`, url, lastError);
      } else if (lastError.code === 'ETIMEDOUT') {
        throw new TimeoutError(`Timeout downloading ${url}`, this.config.timeout);
      } else {
        throw new NetworkError(`Failed to download ${url}: ${lastError.message}`, url, lastError);
      }
    }

    return false;
  }

  /**
   * Single download attempt
   * @private
   */
  async _downloadFileAttempt(url, localPath) {
    try {
      // Ensure directory exists
      await mkdirp(path.dirname(localPath));

      const response = await this.axiosInstance.get(url, {
        responseType: 'arraybuffer',
      });

      if (response.status === 404) {
        logger.warn(`File not found (404): ${url}`);
        return false;
      }

      await fs.promises.writeFile(localPath, response.data);
      return true;
      
    } catch (error) {
      if (error.response && error.response.status === 404) {
        logger.warn(`File not found (404): ${url}`);
        return false;
      }
      throw error;
    }
  }

  /**
   * Download file using streaming for large files
   * @param {string} url - URL to download
   * @param {string} filePath - Local file path
   * @returns {Promise<boolean>} Success status
   */
  async downloadStream(url, filePath) {
    if (await this.fileExists(filePath)) {
      logger.debug(`File already exists, skipping: ${filePath}`);
      this.downloadStats.skipped++;
      return true;
    }

    try {
      await mkdirp(path.dirname(filePath));

      const response = await this.axiosInstance.get(url, {
        responseType: 'stream',
      });

      const writer = fs.createWriteStream(filePath);
      response.data.pipe(writer);

      return new Promise((resolve, reject) => {
        writer.on('finish', () => {
          this.downloadStats.completed++;
          logger.info(`Downloaded (stream): ${url} -> ${filePath}`);
          resolve(true);
        });
        
        writer.on('error', (error) => {
          this.downloadStats.failed++;
          reject(new FileSystemError(
            `Failed to write file: ${error.message}`,
            filePath,
            error
          ));
        });
        
        response.data.on('error', (error) => {
          this.downloadStats.failed++;
          reject(new NetworkError(
            `Failed to download: ${error.message}`,
            url,
            error
          ));
        });
      });

    } catch (error) {
      this.downloadStats.failed++;
      if (error.response && error.response.status === 404) {
        logger.warn(`File not found (404): ${url}`);
        return false;
      }
      
      throw new NetworkError(
        `Failed to download ${url}: ${error.message}`,
        url,
        error
      );
    }
  }

  /**
   * Read file content for processing embedded resources
   * @param {string} filePath - Path to the file to read
   * @returns {Promise<string>} File content as string
   */
  async readFile(filePath) {
    try {
      return await fs.promises.readFile(filePath, 'utf8');
    } catch (error) {
      logger.warn(`Failed to read file ${filePath}: ${error.message}`);
      return '';
    }
  }

  /**
   * Write content to file for updating CSS/JS files with local paths
   * @param {string} filePath - Path to the file to write
   * @param {string} content - Content to write to the file
   * @returns {Promise<boolean>} Success status
   */
  async writeFile(filePath, content) {
    try {
      await fs.promises.writeFile(filePath, content, 'utf8');
      return true;
    } catch (error) {
      logger.warn(`Failed to write file ${filePath}: ${error.message}`);
      return false;
    }
  }

  /**
   * Check if file exists
   * @private
   */
  async fileExists(filePath) {
    try {
      await fs.promises.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get comprehensive download statistics
   * @returns {Object} Download statistics including progress tracker stats
   */
  getStats() {
    return {
      ...this.downloadStats,
      progressStats: this.progressTracker.getStats(),
    };
  }

  /**
   * Reset download statistics and progress
   */
  resetStats() {
    this.downloadStats = {
      total: 0,
      completed: 0,
      failed: 0,
      skipped: 0,
      totalBytes: 0,
      downloadedBytes: 0,
    };
    this.progressTracker = new ProgressTracker({
      showProgress: this.config.showProgress,
      showStats: true,
    });
  }

  /**
   * Resolve URL relative to base URL
   * @param {string} url - URL to resolve
   * @param {string} baseUrl - Base URL for resolution
   * @returns {string} Resolved absolute URL
   */
  resolveUrl(url, baseUrl = this.baseUrl) {
    try {
      return new URL(url, baseUrl).href;
    } catch (error) {
      logger.warn(`Failed to resolve URL: ${url} with base: ${baseUrl}`);
      return url;
    }
  }

  /**
   * Clean filename by removing query parameters and invalid characters
   * @param {string} url - URL to clean
   * @returns {string} Clean filename
   */
  cleanFileName(url) {
    try {
      const urlObj = new URL(url);
      let pathname = urlObj.pathname;
      
      // Remove query parameters and hash
      pathname = pathname.split('?')[0].split('#')[0];
      
      // Get filename or use index.html for directories
      let filename = path.basename(pathname) || 'index.html';
      
      // Remove invalid characters
      filename = filename.replace(/[<>:"/\\|?*]/g, '_');
      
      return filename;
    } catch (error) {
      // Fallback for invalid URLs
      return url.split('?')[0].split('#')[0].replace(/[<>:"/\\|?*]/g, '_');
    }
  }
}
