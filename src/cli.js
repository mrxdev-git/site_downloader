#!/usr/bin/env node

import { Command } from 'commander';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { createRequire } from 'module';
import { download as downloadWebsite, downloadCssFile } from './index.js';
import { validateConfig, downloadConfigSchema, cssConfigSchema, authConfigSchema } from './validation/schemas.js';
import { ValidationError, CrawlerError } from './errors/index.js';
import { logger } from './utils/logger.js';

// Load environment variables
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

// Get package.json for version info
const packageJson = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8')
);

const program = new Command();

/**
 * Configure global CLI options and metadata
 */
program
  .name('website-crawler')
  .description('A powerful Node.js tool for downloading complete websites with all their assets')
  .version(packageJson.version)
  .option('-v, --verbose', 'enable verbose logging')
  .option('-q, --quiet', 'suppress non-error output')
  .option('--no-color', 'disable colored output')
  .hook('preAction', (thisCommand) => {
    // Configure logger based on global options
    const opts = thisCommand.opts();
    if (opts.verbose) {
      logger.level = 'debug';
    } else if (opts.quiet) {
      logger.level = 'error';
    }
  });

/**
 * Website download command with comprehensive options
 */
program
  .command('download')
  .description('Download a complete website with all assets')
  .requiredOption('-u, --url <url>', 'website URL to download')
  .requiredOption('-o, --output <directory>', 'output directory for downloaded files')
  .option('-c, --max-concurrent <number>', 'maximum concurrent downloads (1-20)', '5')
  .option('-t, --timeout <ms>', 'request timeout in milliseconds', '30000')
  .option('--user-agent <string>', 'custom user agent string')
  .option('--dry-run', 'Show what would be downloaded without actually downloading')
  .option('--live', 'Use Puppeteer to fetch HTML content (for dynamic/SPA sites)')
  .option('--include-external', 'include external resources (default: false)', false)
  .option('--exclude <patterns...>', 'exclude files matching these patterns')
  .option('--include <patterns...>', 'only include files matching these patterns')
  .option('--follow-redirects', 'follow HTTP redirects (default: true)', true)
  .option('--max-redirects <number>', 'maximum number of redirects to follow', '5')
  
  // Authentication options
  .option('--username <username>', 'username for authentication')
  .option('--password <password>', 'password for authentication')
  .option('--username-selector <selector>', 'CSS selector for username input field')
  .option('--password-selector <selector>', 'CSS selector for password input field')
  .option('--submit-selector <selector>', 'CSS selector for submit button')
  .option('--wait-for-selector <selector>', 'CSS selector to wait for after login')
  .option('--login-url <url>', 'specific URL for login (if different from main URL)')
  
  // Proxy options
  .option('--proxy-host <host>', 'proxy server hostname')
  .option('--proxy-port <port>', 'proxy server port')
  .option('--proxy-protocol <protocol>', 'proxy protocol (http|https|socks4|socks5)', 'http')
  .option('--proxy-username <username>', 'proxy authentication username')
  .option('--proxy-password <password>', 'proxy authentication password')
  
  // Advanced options
  .option('--custom-headers <headers...>', 'custom HTTP headers (format: "Header: Value")')
  .option('--cookies <cookies>', 'custom cookies string')
  .option('--delay <ms>', 'delay between requests in milliseconds', '0')
  .option('--retry-attempts <number>', 'number of retry attempts for failed downloads', '3')
  .option('--retry-delay <ms>', 'delay between retry attempts', '1000')
  
  .action(async (options) => {
    try {
      // Validate and sanitize options
      const config = await buildDownloadConfig(options);
      
      if (config.dryRun) {
        logger.info('🔍 Dry run mode - previewing download without actually downloading files');
        // TODO: Implement dry run functionality
        return;
      }
      
      logger.info(`🚀 Starting website download: ${config.url}`);
      logger.info(`📁 Output directory: ${config.output}`);
      
      const result = await downloadWebsite(config);
      
      logger.info(`✅ Download completed successfully: ${result}`);
      
    } catch (error) {
      handleError(error);
      process.exit(1);
    }
  });

/**
 * CSS download command with specific options
 */
program
  .command('css')
  .description('Download a CSS file and all its dependencies')
  .requiredOption('-u, --css-url <url>', 'CSS file URL to download')
  .requiredOption('-o, --output <directory>', 'output directory for CSS and assets')
  .option('-b, --base-url <url>', 'base URL for resolving relative paths')
  .option('--process-imports', 'process @import rules (default: true)', true)
  .option('--process-assets', 'process asset URLs in CSS (default: true)', true)
  .option('-t, --timeout <ms>', 'request timeout in milliseconds', '30000')
  .option('--user-agent <string>', 'custom user agent string')
  .option('--custom-headers <headers...>', 'custom HTTP headers (format: "Header: Value")')
  
  .action(async (options) => {
    try {
      // Validate and sanitize options
      const config = await buildCssConfig(options);
      
      logger.info(`🎨 Starting CSS download: ${config.cssUrl}`);
      logger.info(`📁 Output directory: ${config.output}`);
      
      const result = await downloadCssFile(config);
      
      logger.info(`✅ CSS download completed successfully: ${result}`);
      
    } catch (error) {
      handleError(error);
      process.exit(1);
    }
  });

/**
 * Config validation command
 */
program
  .command('validate')
  .description('Validate configuration without executing download')
  .requiredOption('-u, --url <url>', 'website URL to validate')
  .requiredOption('-o, --output <directory>', 'output directory')
  // Include all the same options as download command for validation
  .option('-c, --max-concurrent <number>', 'maximum concurrent downloads', '5')
  .option('-t, --timeout <ms>', 'request timeout in milliseconds', '30000')
  .option('--username <username>', 'username for authentication')
  .option('--password <password>', 'password for authentication')
  
  .action(async (options) => {
    try {
      const config = await buildDownloadConfig(options);
      logger.info('✅ Configuration is valid');
      logger.info('Configuration:', JSON.stringify(config, null, 2));
    } catch (error) {
      logger.error('❌ Configuration validation failed');
      handleError(error);
      process.exit(1);
    }
  });

/**
 * Build and validate download configuration from CLI options
 */
async function buildDownloadConfig(options) {
  const config = {
    url: options.url,
    output: options.output,
    maxConcurrent: parseInt(options.maxConcurrent, 10),
    timeout: parseInt(options.timeout, 10),
    userAgent: options.userAgent,
    verbose: options.verbose || false,
    quiet: options.quiet || false,
    dryRun: options.dryRun || false,
    live: options.live || false,
    includeExternal: options.includeExternal || false,
    excludePatterns: options.exclude || [],
    includePatterns: options.include || [],
    followRedirects: options.followRedirects,
    maxRedirects: parseInt(options.maxRedirects || '5', 10),
    delay: parseInt(options.delay || '0', 10),
    retryAttempts: parseInt(options.retryAttempts || '3', 10),
    retryDelay: parseInt(options.retryDelay || '1000', 10),
  };

  // Add authentication if provided
  if (options.username || options.password) {
    config.auth = {
      username: options.username,
      password: options.password,
      usernameSelector: options.usernameSelector,
      passwordSelector: options.passwordSelector,
      submitSelector: options.submitSelector,
      waitForSelector: options.waitForSelector,
      loginUrl: options.loginUrl,
    };
    
    // Validate auth config
    validateConfig(config.auth, authConfigSchema);
  }

  // Add proxy if provided
  if (options.proxyHost && options.proxyPort) {
    config.proxy = {
      host: options.proxyHost,
      port: parseInt(options.proxyPort, 10),
      protocol: options.proxyProtocol,
      username: options.proxyUsername,
      password: options.proxyPassword,
    };
  }

  // Parse custom headers
  if (options.customHeaders) {
    config.customHeaders = {};
    for (const header of options.customHeaders) {
      const [key, ...valueParts] = header.split(':');
      if (key && valueParts.length > 0) {
        config.customHeaders[key.trim()] = valueParts.join(':').trim();
      }
    }
  }

  // Add cookies
  if (options.cookies) {
    config.cookies = options.cookies;
  }

  // Validate the complete configuration
  return validateConfig(config, downloadConfigSchema);
}

/**
 * Build and validate CSS configuration from CLI options
 */
async function buildCssConfig(options) {
  const config = {
    cssUrl: options.cssUrl,
    output: options.output,
    baseUrl: options.baseUrl,
    processImports: options.processImports,
    processAssets: options.processAssets,
    timeout: parseInt(options.timeout, 10),
    userAgent: options.userAgent,
  };

  // Parse custom headers
  if (options.customHeaders) {
    config.customHeaders = {};
    for (const header of options.customHeaders) {
      const [key, ...valueParts] = header.split(':');
      if (key && valueParts.length > 0) {
        config.customHeaders[key.trim()] = valueParts.join(':').trim();
      }
    }
  }

  // Validate the configuration
  return validateConfig(config, cssConfigSchema);
}

/**
 * Handle and format errors for CLI output
 */
function handleError(error) {
  if (error instanceof ValidationError) {
    logger.error('❌ Validation Error:', error.message);
    if (error.details) {
      error.details.forEach(detail => {
        logger.error(`  • ${detail.field}: ${detail.message}`);
      });
    }
  } else if (error instanceof CrawlerError) {
    logger.error(`❌ ${error.name}:`, error.message);
    if (error.url) logger.error(`  URL: ${error.url}`);
    if (error.path) logger.error(`  Path: ${error.path}`);
  } else {
    logger.error('❌ Unexpected error:', error.message);
    if (program.opts().verbose) {
      logger.error(error.stack);
    }
  }
}

// Parse command line arguments
program.parse();
