import url from "url";
import path from 'path';
import * as cheerio from 'cheerio';
import AssetProcessor from './AssetProcessor.js';
import { logger } from '../utils/logger.js';

class Crawler {
    constructor(downloader) {
        this.downloader = downloader;
        this.assetProcessor = new AssetProcessor(downloader);
        this.tags = {
            link: { attr: 'href', dir: 'css' },
            script: { attr: 'src', dir: 'js' },
            img: { attr: ['src', 'data-src'], dir: 'img' }
        };
        this.selector = 'script[src], link[href], img[src], [data-src], [style*="background-image"]';
    }

    hasProtocol(urlString) {
        const { protocol } = url.parse(urlString);
        return protocol !== null;
    }

    cleanFileName(filePath) {
        // Remove query parameters and hash
        const parts = filePath.split(/[?#]/);
        return parts[0];
    }

    extractUrlFromStyle(style) {
        const match = style.match(/background-image:\s*url\(['"]?([^'")]+)['"]?\)/i);
        return match ? match[1] : null;
    }

    async processHtml(html, baseUrl, outputDir) {
        console.log('Processing HTML content');
        const $ = cheerio.load(html);
        const promises = [];

        // Process regular assets (scripts, links, images)
        $(this.selector).each((_, element) => {
            const el = $(element);
            const tagName = element.tagName.toLowerCase();
            const tagConfig = this.tags[tagName];
            const style = el.attr('style');

            // Handle inline background-image styles
            if (style && style.includes('background-image')) {
                const styleUrl = this.extractUrlFromStyle(style);
                if (styleUrl) {
                    const fullUrl = this.hasProtocol(styleUrl) ? styleUrl : new URL(styleUrl, baseUrl).toString();
                    const cleanedFileName = this.cleanFileName(path.basename(styleUrl));
                    const localPath = path.join(outputDir, 'img', cleanedFileName);

                    promises.push(
                        this.downloader.downloadFile(fullUrl, localPath)
                            .then(() => {
                                // Update the inline style to use the local path
                                const newStyle = style.replace(
                                    styleUrl,
                                    path.join('img', cleanedFileName).replace(/\\/g, '/')
                                );
                                el.attr('style', newStyle);
                            })
                            .catch(error => {
                                logger.error(`Failed to process inline style asset ${styleUrl}:`, error.message);
                            })
                    );
                    return;
                }
            }

            // Handle regular tag assets
            if (!tagConfig) return;

            const attrs = Array.isArray(tagConfig.attr) ? tagConfig.attr : [tagConfig.attr];
            
            attrs.forEach(attr => {
                const assetUrl = el.attr(attr);
                if (!assetUrl) return;

                const fullUrl = this.hasProtocol(assetUrl) ? assetUrl : new URL(assetUrl, baseUrl).toString();
                const cleanedFileName = this.cleanFileName(path.basename(assetUrl));
                const localPath = path.join(outputDir, tagConfig.dir, cleanedFileName);

                promises.push(
                    this.downloader.downloadFile(fullUrl, localPath)
                        .then(() => {
                            if (tagName === 'link' && path.extname(cleanedFileName) === '.css') {
                                return this.assetProcessor.processCss({
                                    input: localPath,
                                    baseUrl: path.dirname(fullUrl),
                                    rootUrl: new URL(baseUrl).origin,
                                    path: outputDir
                                });
                            }
                        })
                        .catch(error => {
                            logger.error(`Failed to process asset ${assetUrl}:`, error.message);
                        })
                );

                // Update the attribute to point to the local file
                el.attr(attr, path.relative(outputDir, localPath).replace(/\\/g, '/'));
            });
        });

        await Promise.all(promises);
        console.log('Completed processing HTML content');
        return $.html();
    }
}

export default Crawler;
