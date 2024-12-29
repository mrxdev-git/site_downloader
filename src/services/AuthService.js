import puppeteer from 'puppeteer';
import { logger } from '../utils/logger.js';

export class AuthService {
  constructor(config) {
    this.config = config;
  }

  async authenticate() {
    logger.info('Starting authentication process');
    const browser = await puppeteer.launch({
      headless: 'new'  // Using new headless mode
    });

    try {
      const page = await browser.newPage();
      
      // Set a modern user agent
      await page.setUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      );

      logger.debug(`Navigating to ${this.config.site_url}`);
      await page.goto(this.config.site_url);

      if (this.config.auth) {
        // Handle username if provided
        if (this.config.auth.username_input && this.config.auth.username) {
          logger.debug('Entering username');
          await page.type(this.config.auth.username_input, this.config.auth.username);
        }

        // Handle password if provided
        if (this.config.auth.password_input && this.config.auth.password) {
          logger.debug('Entering password');
          await page.type(this.config.auth.password_input, this.config.auth.password);
        }

        // Handle form submission
        if (this.config.auth.submitSelector) {
          logger.debug('Submitting authentication form');
          await page.click(this.config.auth.submitSelector);
          
          // Wait for navigation or specific element after login
          if (this.config.auth.waitForSelector) {
            await page.waitForSelector(this.config.auth.waitForSelector);
          } else {
            await page.waitForNavigation();
          }
        }
      }

      logger.debug('Getting page content');
      const content = await page.content();
      logger.info('Authentication successful');
      
      return content;
    } catch (error) {
      logger.error('Authentication failed:', error.message);
      throw error;
    } finally {
      await browser.close();
    }
  }
}
