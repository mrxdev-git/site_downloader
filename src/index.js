import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { mkdirp } from 'mkdirp';
import { logger } from './utils/logger.js';
import { Downloader } from './services/Downloader.js';
import Crawler from './services/Crawler.js';
import { AuthService } from './services/AuthService.js';
import { HtmlFetcher } from './services/HtmlFetcher.js';
import { NetworkError, AuthenticationError, FileSystemError } from './errors/index.js';

/**
 * Download a complete website with all its assets
 * @param {Object} config - Download configuration
 * @returns {Promise<string>} Path to the downloaded index.html file
 */
export async function download(config) {
  logger.info('Starting website download with configuration:', {
    url: config.url,
    output: config.output,
    maxConcurrent: config.maxConcurrent,
    timeout: config.timeout,
    hasAuth: !!config.auth,
    hasProxy: !!config.proxy,
    live: !!config.live,
  });

  try {
    // Create output directory
    await mkdirp(config.output);
    
    // Initialize services with dependency injection
    const downloader = new Downloader(config);
    const crawler = new Crawler(downloader, config);
    const authService = config.auth ? new AuthService(config) : null;
    const htmlFetcher = new HtmlFetcher(config);

    let html;
    let finalUrl = config.url;

    // Handle authentication if required
    if (authService) {
      logger.info('Authenticating with provided credentials');
      try {
        const authResult = await authService.authenticate();
        html = authResult.html;
        finalUrl = authResult.url || config.url;
      } catch (error) {
        throw new AuthenticationError(
          `Authentication failed: ${error.message}`,
          config.url
        );
      }
    } else {
      // Fetch HTML using configured method (axios or Puppeteer)
      try {
        logger.info(`Fetching HTML content using ${config.live ? 'Puppeteer (live mode)' : 'axios (static mode)'}`);
        const fetchResult = await htmlFetcher.fetchHtml(config.url);
        html = fetchResult.html;
        finalUrl = fetchResult.finalUrl;
      } catch (error) {
        throw error; // HtmlFetcher already wraps in NetworkError
      }
    }

    // Process HTML and download assets
    logger.info('Processing HTML content and downloading assets');
    const processedHtml = await crawler.processHtml(html, finalUrl, config.output);

    // Write the main HTML file
    const outputPath = path.join(config.output, 'index.html');
    try {
      await fs.promises.writeFile(outputPath, processedHtml, 'utf8');
      logger.info(`Main HTML file saved: ${outputPath}`);
    } catch (error) {
      throw new FileSystemError(
        `Failed to write HTML file: ${error.message}`,
        outputPath,
        error
      );
    }

    logger.info('Website download completed successfully');
    return outputPath;

  } catch (error) {
    logger.error('Website download failed:', error.message);
    
    // Re-throw custom errors as-is, wrap others
    if (error.name && error.name.endsWith('Error') && error.code) {
      throw error;
    } else {
      throw new NetworkError(
        `Download failed: ${error.message}`,
        config.url,
        error
      );
    }
  }
}

/**
 * Download a CSS file and all its dependencies
 * @param {Object} config - CSS download configuration
 * @returns {Promise<string>} Path to the downloaded CSS file
 */
export async function downloadCssFile(config) {
  logger.info('Starting CSS file download:', {
    cssUrl: config.cssUrl,
    output: config.output,
    baseUrl: config.baseUrl,
    processImports: config.processImports,
    processAssets: config.processAssets,
  });

  try {
    // Create output directory
    await mkdirp(config.output);
    
    // Initialize services
    const downloader = new Downloader({
      site_url: config.baseUrl || new URL(config.cssUrl).origin,
      output: config.output,
      timeout: config.timeout,
      userAgent: config.userAgent,
      customHeaders: config.customHeaders,
    });
    
    // Download and process the CSS file
    const cssFileName = path.basename(new URL(config.cssUrl).pathname) || 'styles.css';
    const cssOutputPath = path.join(config.output, cssFileName);

    logger.debug(`Downloading CSS file: ${config.cssUrl}`);
    
    try {
      const response = await axios.get(config.cssUrl, {
        timeout: config.timeout,
        headers: {
          'User-Agent': config.userAgent || 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          ...config.customHeaders,
        },
      });

      let cssContent = response.data;

      // Write the CSS file
      await fs.promises.writeFile(cssOutputPath, cssContent, 'utf8');
      logger.info(`CSS file saved: ${cssOutputPath}`);

    } catch (error) {
      throw new NetworkError(
        `Failed to download CSS file: ${error.message}`,
        config.cssUrl,
        error
      );
    }

    logger.info('CSS download completed successfully');
    return cssOutputPath;

  } catch (error) {
    logger.error('CSS download failed:', error.message);
    
    // Re-throw custom errors as-is, wrap others
    if (error.name && error.name.endsWith('Error') && error.code) {
      throw error;
    } else {
      throw new NetworkError(
        `CSS download failed: ${error.message}`,
        config.cssUrl,
        error
      );
    }
  }
}
