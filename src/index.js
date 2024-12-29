import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { Downloader } from './services/Downloader.js';
import Crawler from './services/Crawler.js';
import { AuthService } from './services/AuthService.js';
import { logger } from './utils/logger.js';
import AssetProcessor from './services/AssetProcessor.js';
import { mkdirp } from 'mkdirp';

export async function download(config) {
  logger.info('Starting download with config:', config);
  
  const downloader = new Downloader(config);
  const crawler = new Crawler(downloader);
  const authService = new AuthService();

  try {
    let html;
    if (config.auth) {
      await authService.authenticate(config.auth);
    } else {
      const response = await axios.get(config.site_url);
      html = response.data;
    }

    mkdirp.sync(config.output || 'downloaded_site');
    const processedHtml = await crawler.processHtml(
      html,
      config.site_url,
      config.output || 'downloaded_site'
    );

    const outputPath = path.join(config.output || 'downloaded_site', 'index.html');
    fs.writeFileSync(outputPath, processedHtml);
    
    logger.info('Download completed successfully');
    return outputPath;
  } catch (error) {
    logger.error('Download failed:', error.message);
    throw error;
  }
}

export async function downloadCssFile({ cssUrl, outputPath, baseUrl }) {
  const downloader = new Downloader();
  const assetProcessor = new AssetProcessor(downloader);

  try {
    // Create output directory
    mkdirp.sync(outputPath);

    // Download the CSS file
    const response = await axios.get(cssUrl);
    const cssContent = response.data;
    const cssFileName = path.basename(cssUrl).split('?')[0]; // Remove query parameters
    const localCssPath = path.join(outputPath, cssFileName);

    // Write the initial CSS file
    fs.writeFileSync(localCssPath, cssContent);

    // Process the CSS file to download its resources
    await assetProcessor.processCss({
      input: localCssPath,
      baseUrl: path.dirname(cssUrl),
      rootUrl: new URL(baseUrl).origin,
      path: outputPath
    });

    logger.info('CSS file and resources downloaded successfully');
  } catch (error) {
    logger.error('Error downloading CSS file:', error.message);
    throw error;
  }
}
