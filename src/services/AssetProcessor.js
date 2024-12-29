import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { mkdirp } from 'mkdirp';
import { parse } from 'css';

class AssetProcessor {
  constructor(downloader) {
    this.downloader = downloader;
  }

  cleanFileName(filePath) {
    // Remove query parameters and hash
    const parts = filePath.split(/[?#]/);
    return parts[0];
  }

  extractUrlsFromBackground(backgroundValue) {
    const urls = [];
    // Match url() patterns, handling quotes and parentheses
    const urlRegex = /url\(['"]?([^'")]+)['"]?\)/g;
    let match;
    
    while ((match = urlRegex.exec(backgroundValue)) !== null) {
      urls.push(match[1]);
    }
    
    return urls;
  }

  getLocalPath(originalUrl, fileName) {
    // If the original URL starts with a slash, make the local path start with ../
    return originalUrl.startsWith('/') ? 
      '../css_assets/' + fileName :
      'css_assets/' + fileName;
  }

  async downloadAsset(url, localPath) {
    try {
      const response = await axios.get(url, {
        responseType: 'arraybuffer',
        validateStatus: (status) => status >= 200 && status < 300 || status === 404
      });

      mkdirp.sync(path.dirname(localPath));
      fs.writeFileSync(localPath, response.data);
      console.log(`Downloaded asset: ${url} -> ${localPath}`);
    } catch (error) {
      console.error(`Failed to download asset ${url}:`, error.message);
    }
  }

  processCss(options) {
    const { input: inputFilePath, baseUrl, rootUrl, path: outputPath } = options;
    const outputFilePath = inputFilePath + '.new';

    if (!fs.existsSync(inputFilePath)) {
      console.error('CSS file does not exist:', inputFilePath);
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      if (fs.existsSync(outputFilePath)) {
        fs.unlinkSync(outputFilePath);
      }

      const readStream = fs.createReadStream(inputFilePath, { encoding: 'utf-8' });
      const writeStream = fs.createWriteStream(outputFilePath, { encoding: 'utf-8' });

      readStream.on('readable', () => {
        let chunk;
        while (null !== (chunk = readStream.read())) {
          const lines = chunk.split('\n');

          lines.forEach((line) => {
            let processedLine = line;

            // Handle both background and background-image properties
            if (line && (line.includes('background:') || line.includes('background-image:'))) {
              const urls = this.extractUrlsFromBackground(line);
              
              for (const url of urls) {
                if (url.startsWith('data:')) {
                  continue;
                }

                const absoluteUrl = this.resolveUrl(url, baseUrl, rootUrl);
                const fileName = this.cleanFileName(path.basename(url));
                const localPath = path.join(outputPath, 'css_assets', fileName);
                const relativePath = this.getLocalPath(url, fileName);

                // Replace the URL while preserving the rest of the background property
                processedLine = processedLine.replace(url, relativePath);
                this.downloadAsset(absoluteUrl, localPath);
              }
            } else if (line && line.includes('url(')) {
              // Handle other URL references (fonts, etc.)
              const urlRegex = /url\(['"]?([^'")]+)['"]?\)/g;
              let match;
              
              while ((match = urlRegex.exec(line)) !== null) {
                const url = match[1];
                
                if (url.startsWith('data:')) {
                  continue;
                }

                const absoluteUrl = this.resolveUrl(url, baseUrl, rootUrl);
                const fileName = this.cleanFileName(path.basename(url));
                const localPath = path.join(outputPath, 'css_assets', fileName);
                const relativePath = this.getLocalPath(url, fileName);

                processedLine = processedLine.replace(url, relativePath);
                this.downloadAsset(absoluteUrl, localPath);
              }
            }

            writeStream.write(processedLine + "\n");
          });
        }
      });

      readStream.on('end', () => {
        fs.unlinkSync(inputFilePath);
        fs.renameSync(outputFilePath, inputFilePath);
        console.log('CSS processing completed:', inputFilePath);
        resolve();
      });

      readStream.on('error', (err) => {
        console.error('Error reading CSS file:', err);
        resolve();
      });

      writeStream.on('error', (err) => {
        console.error('Error writing CSS file:', err);
        resolve();
      });
    });
  }

  resolveUrl(url, baseUrl, rootUrl) {
    if (url.startsWith('http')) {
      return url;
    }

    if (url.startsWith('//')) {
      return `https:${url}`;
    }

    if (url.startsWith('/')) {
      return rootUrl + url;
    }

    if (url.startsWith('..')) {
      return path.join(baseUrl, url);
    }

    return rootUrl + (url.startsWith('/') ? '' : '/') + url;
  }
}

export default AssetProcessor;
