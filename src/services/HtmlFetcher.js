import axios from 'axios';
import puppeteer from 'puppeteer';
import { logger } from '../utils/logger.js';
import { NetworkError } from '../errors/index.js';

/**
 * Service for fetching HTML content using either axios or Puppeteer
 */
export class HtmlFetcher {
  constructor(config = {}) {
    this.config = {
      timeout: 30000,
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      maxRedirects: 5,
      customHeaders: {},
      live: false,
      ...config
    };
  }

  /**
   * Fetch HTML content using the configured method (axios or Puppeteer)
   * @param {string} url - URL to fetch
   * @returns {Promise<{html: string, finalUrl: string}>} HTML content and final URL
   */
  async fetchHtml(url) {
    if (this.config.live) {
      return this.fetchWithPuppeteer(url);
    } else {
      return this.fetchWithAxios(url);
    }
  }

  /**
   * Fetch HTML using axios (simple HTTP request)
   * @param {string} url - URL to fetch
   * @returns {Promise<{html: string, finalUrl: string}>}
   */
  async fetchWithAxios(url) {
    logger.debug(`Fetching HTML with axios from: ${url}`);
    
    try {
      const response = await axios.get(url, {
        timeout: this.config.timeout,
        headers: {
          'User-Agent': this.config.userAgent,
          ...this.config.customHeaders,
        },
        maxRedirects: this.config.maxRedirects,
        validateStatus: (status) => status >= 200 && status < 400,
      });
      
      const finalUrl = response.request.res.responseUrl || url;
      logger.debug(`Successfully fetched HTML with axios. Final URL: ${finalUrl}`);
      
      return {
        html: response.data,
        finalUrl
      };
    } catch (error) {
      logger.error(`Failed to fetch HTML with axios: ${error.message}`);
      throw new NetworkError(
        `Failed to fetch website content: ${error.message}`,
        url,
        error
      );
    }
  }

  /**
   * Fetch HTML using Puppeteer (browser automation)
   * @param {string} url - URL to fetch
   * @returns {Promise<{html: string, finalUrl: string}>}
   */
  async fetchWithPuppeteer(url) {
    logger.debug(`Fetching HTML with Puppeteer from: ${url}`);
    
    let browser;
    let page;
    
    try {
      // Launch browser
      browser = await puppeteer.launch({
        headless: 'new',
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--disable-gpu'
        ]
      });

      page = await browser.newPage();
      
      // Set user agent and custom headers
      await page.setUserAgent(this.config.userAgent);
      
      if (Object.keys(this.config.customHeaders).length > 0) {
        await page.setExtraHTTPHeaders(this.config.customHeaders);
      }

      // Set viewport for consistent rendering
      await page.setViewport({ width: 1920, height: 1080 });

      // Navigate to the page with timeout
      logger.debug(`Navigating to ${url} with Puppeteer...`);
      await page.goto(url, {
        waitUntil: 'networkidle2',
        timeout: this.config.timeout
      });

      // Wait a bit more for dynamic content to load
      await new Promise(resolve => setTimeout(resolve, 2000));

      // Get the final URL after redirects
      const finalUrl = page.url();
      
      // Get the HTML content
      const html = await page.content();
      
      logger.debug(`Successfully fetched HTML with Puppeteer. Final URL: ${finalUrl}`);
      
      return {
        html,
        finalUrl
      };
      
    } catch (error) {
      logger.error(`Failed to fetch HTML with Puppeteer: ${error.message}`);
      throw new NetworkError(
        `Failed to fetch website content with Puppeteer: ${error.message}`,
        url,
        error
      );
    } finally {
      // Clean up resources
      if (page) {
        try {
          await page.close();
        } catch (closeError) {
          logger.warn(`Failed to close Puppeteer page: ${closeError.message}`);
        }
      }
      
      if (browser) {
        try {
          await browser.close();
        } catch (closeError) {
          logger.warn(`Failed to close Puppeteer browser: ${closeError.message}`);
        }
      }
    }
  }

  /**
   * Check if live mode (Puppeteer) is enabled
   * @returns {boolean}
   */
  isLiveMode() {
    return this.config.live;
  }
}
