import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { mkdirp } from 'mkdirp';
import { logger } from '../utils/logger.js';

export class Downloader {
  constructor(config = {}) {
    this.config = {
      site_url: '',
      output: 'downloaded_site',
      ...config
    };
    this.baseUrl = this.config.site_url;
    this.outputDir = this.config.output;
  }

  async downloadFile(url, localPath) {
    if (fs.existsSync(localPath)) {
      logger.debug(`File already exists: ${localPath}`);
      return;
    }

    try {
      const response = await axios.get(url, {
        responseType: 'arraybuffer',
        validateStatus: (status) => status >= 200 && status < 300 || status === 404
      });

      if (response.status === 404) {
        logger.warn(`File not found: ${url}`);
        return;
      }

      await mkdirp(path.dirname(localPath));
      await fs.promises.writeFile(localPath, response.data);
      logger.info(`Downloaded: ${url} -> ${localPath}`);
    } catch (error) {
      logger.error(`Failed to download ${url}:`, error.message);
      throw error;
    }
  }

  async downloadStream(url, filePath) {
    if (fs.existsSync(filePath)) {
      logger.debug(`File already exists: ${filePath}`);
      return;
    }

    try {
      await mkdirp(path.dirname(filePath));
      const writer = fs.createWriteStream(filePath);
      
      const response = await axios({
        url: url.replace("\\", "/"),
        method: 'GET',
        responseType: 'stream'
      });

      response.data.pipe(writer);

      return new Promise((resolve, reject) => {
        writer.on('finish', resolve);
        writer.on('error', reject);
      });
    } catch (error) {
      logger.error(`Failed to stream download ${url}:`, error.message);
      throw error;
    }
  }
}
