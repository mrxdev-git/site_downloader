import url from "url";
import path from 'path';
import * as cheerio from 'cheerio';
import { logger } from '../utils/logger.js';
import { ParseError, NetworkError } from '../errors/index.js';

/**
 * Enhanced Crawler service for processing HTML content and managing asset downloads
 * with improved error handling and dependency injection
 */
class Crawler {
    constructor(downloader, config = {}) {
        this.downloader = downloader;
        this.config = {
            includeExternal: false,
            excludePatterns: [],
            includePatterns: [],
            maxConcurrent: 5,
            ...config
        };
        
        this.processedUrls = new Set();
        
        // Define comprehensive asset types and their processing rules
        this.assetTypes = {
            img: {
                directory: 'img',
                extensions: ['jpg', 'jpeg', 'png', 'gif', 'svg', 'webp', 'ico', 'bmp', 'tiff'],
                selector: 'img[src], img[data-src], img[data-lazy-src], link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]',
                attribute: 'src'
            },
            link: {
                directory: 'css',
                extensions: ['css'],
                selector: 'link[rel="stylesheet"]',
                attribute: 'href'
            },
            script: {
                directory: 'js',
                extensions: ['js', 'ts', 'jsx', 'tsx'],
                selector: 'script[src]',
                attribute: 'src'
            },
            font: {
                directory: 'fonts',
                extensions: ['woff', 'woff2', 'ttf', 'eot', 'otf'],
                selector: '',
                attribute: 'href'
            },
            video: {
                directory: 'media',
                extensions: ['mp4', 'webm', 'avi', 'mov', 'mkv', 'flv'],
                selector: 'video[src], video[poster], source[src]',
                attribute: 'src'
            },
            audio: {
                directory: 'media',
                extensions: ['mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a'],
                selector: 'audio[src], source[src]',
                attribute: 'src'
            },
            document: {
                directory: 'documents',
                extensions: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'zip', 'rar', '7z', 'tar', 'gz', 'json', 'xml', 'txt', 'md'],
                selector: 'a[href*=".pdf"], a[href*=".doc"], a[href*=".zip"]',
                attribute: 'href'
            },
            data: {
                directory: 'data',
                extensions: ['json', 'xml', 'txt', 'md'],
                selector: '',
                attribute: 'href'
            },
            manifest: {
                directory: '',
                extensions: ['json', 'xml'],
                selector: 'link[rel="manifest"]',
                attribute: 'href'
            }
        };
        
        // Comprehensive selector for all discoverable resources
        this.comprehensiveSelector = Object.values(this.assetTypes)
            .map(type => type.selector)
            .filter(selector => selector && selector.trim())
            .join(', ') + ', [style*="background"], [style*="url("], embed[src], object[data], iframe[src]';
    }

    /**
     * Clean filename by removing query parameters and hash
     * @param {string} filePath - File path to clean
     * @returns {string} Cleaned file path
     */
    cleanFileName(filePath) {
        const parts = filePath.split(/[?#]/);
        return parts[0];
    }
    /**
     * Extract URLs from srcset attribute
     * @param {string} srcset - srcset attribute value
     * @returns {Array<string>} Array of extracted URLs
     */
    extractUrlsFromSrcset(srcset) {
        if (!srcset) return [];
        
        // Split by comma and extract URLs (ignore descriptors like 2x, 300w)
        return srcset.split(',')
            .map(src => src.trim().split(/\s+/)[0])
            .filter(url => url && url.length > 0);
    }

    /**
     * Extract URLs from CSS content
     * @param {string} cssContent - CSS file content
     * @returns {Array<string>} Array of extracted URLs
     */
    extractUrlsFromCSS(cssContent) {
        const urls = [];
        
        // Enhanced regex pattern to handle complex URLs with query parameters and hash fragments
        // This pattern properly handles URLs like: url('../fonts/font.eot?#iefix')
        const urlPattern = /url\s*\(\s*(['"]?)([^'")]*(?:\?[^'")]*)?(?:#[^'")]*)?)\1\s*\)/gi;
        
        let match;
        while ((match = urlPattern.exec(cssContent)) !== null) {
            const url = match[2].trim();

            if (url && this.isDownloadableResource(url)) {
                urls.push(url);
            }
        }

        // Enhanced @import pattern to handle complex paths
        const importPattern = /@import\s+(?:url\s*\(\s*(['"]?)([^'")]*(?:\?[^'")]*)?(?:#[^'")]*)?)\1\s*\)|(['"])([^'"]*(?:\?[^'"]*)?(?:#[^'"]*)?)\3)/gi;
        
        while ((match = importPattern.exec(cssContent)) !== null) {
            // Handle both @import url("file.css") and @import "file.css" formats
            const url = match[2] || match[4];
            if (url && url.trim() && this.isDownloadableResource(url.trim())) {
                urls.push(url.trim());
            }
        }

        return [...new Set(urls)]; // Remove duplicates
    }

    /**
     * Extract URLs from JavaScript content
     * @param {string} jsContent - JavaScript file content
     * @returns {Array<string>} Array of extracted URLs
     */
    extractUrlsFromJS(jsContent) {
        const urls = [];
        
        // Much more precise patterns that only match actual URLs, not code fragments
        const patterns = [
            // String literals that look like actual file paths (must start with / or http or contain domain-like structure)
            /['"`]((?:https?:\/\/[^'"`\s]+|\/[^'"`\s]*|\.\/[^'"`\s]*|\.\.\/[^'"`\s]*)\.(jpg|jpeg|png|gif|webp|svg|ico|bmp|css|js|woff2?|ttf|eot|otf|mp4|webm|mp3|wav|ogg|pdf|json|xml)(?:\?[^'"`\s]*)?)[['"`]/gi,
            
            // Specific property assignments with clear file URLs
            /\.src\s*[:=]\s*['"`]((?:https?:\/\/[^'"`\s]+|\/[^'"`\s]*|\.\.?\/[^'"`\s]*)\.(jpg|jpeg|png|gif|webp|svg|ico|bmp|css|js|woff2?|ttf|eot|otf|mp4|webm|mp3|wav|ogg)(?:\?[^'"`\s]*)?)[['"`]/gi,
            /\.href\s*[:=]\s*['"`]((?:https?:\/\/[^'"`\s]+|\/[^'"`\s]*|\.\.?\/[^'"`\s]*)\.(css|js|html|htm|pdf)(?:\?[^'"`\s]*)?)[['"`]/gi,
            
            // URL constructor with clear file paths
            /new\s+URL\s*\(\s*['"`]((?:https?:\/\/[^'"`\s]+|\/[^'"`\s]*|\.\.?\/[^'"`\s]*)\.[a-zA-Z0-9]+(?:\?[^'"`\s]*)?)[['"`]/gi,
            
            // fetch() calls with clear file paths
            /fetch\s*\(\s*['"`]((?:https?:\/\/[^'"`\s]+|\/[^'"`\s]*|\.\.?\/[^'"`\s]*)\.(json|xml|css|js|html|htm|txt|md)(?:\?[^'"`\s]*)?)[['"`]/gi,
            
            // XMLHttpRequest with clear file paths
            /\.open\s*\(\s*['"`][^'"`]*['"`]\s*,\s*['"`]((?:https?:\/\/[^'"`\s]+|\/[^'"`\s]*|\.\.?\/[^'"`\s]*)\.(json|xml|css|js|html|htm|txt|md)(?:\?[^'"`\s]*)?)[['"`]/gi
        ];

        patterns.forEach(pattern => {
            let match;
            while ((match = pattern.exec(jsContent)) !== null) {
                const url = match[1];
                if (url && this.isValidJavaScriptUrl(url)) {
                    urls.push(url);
                }
            }
        });

        return [...new Set(urls)]; // Remove duplicates
    }

    /**
     * Check if a URL extracted from JavaScript is valid and should be downloaded
     * @param {string} url - URL to validate
     * @returns {boolean} True if URL is valid for downloading
     */
    isValidJavaScriptUrl(url) {
        if (!url || typeof url !== 'string') return false;
        
        const cleanUrl = url.trim();
        
        // Skip obviously invalid URLs
        if (cleanUrl.length < 3 || cleanUrl.length > 2000) return false;
        
        // Must be a reasonable file path or URL
        if (!cleanUrl.match(/^(https?:\/\/|\/|\.\.?\/)/) && !cleanUrl.includes('.')) {
            return false;
        }
        
        // Skip URLs that contain JavaScript code patterns (common in minified files)
        const codePatterns = [
            /[{}();=<>!&|]/,  // JavaScript operators and syntax
            /\b(function|var|let|const|if|else|for|while|return|this)\b/,  // JavaScript keywords
            /[%][0-9A-Fa-f]{2}/,  // URL encoded characters that look like code
            /\?\w+\([^)]*\)/,  // Function calls in query parameters
            /[?&]\w*[=<>!]/  // Query parameters with operators
        ];
        
        for (const pattern of codePatterns) {
            if (pattern.test(cleanUrl)) {
                return false;
            }
        }
        
        // Must have a reasonable file extension
        return this.isDownloadableResource(cleanUrl);
    }

    /**
     * Check if a URL represents a downloadable resource
     * @param {string} url - URL to check
     * @returns {boolean} True if URL should be downloaded
     */
    isDownloadableResource(url) {
        if (!url || typeof url !== 'string') return false;
        
        const cleanUrl = url.trim().toLowerCase();
        
        // Skip data URLs, hash-only fragments, and protocol URLs
        if (cleanUrl.startsWith('data:') || 
            cleanUrl.startsWith('#') || 
            cleanUrl.startsWith('javascript:') ||
            cleanUrl.startsWith('mailto:') ||
            cleanUrl.startsWith('tel:') ||
            cleanUrl.length === 0) {
            return false;
        }

        // Skip URLs with template variables
        if (cleanUrl.includes('{{') || cleanUrl.includes('${') || cleanUrl.includes('%7B')) {
            return false;
        }

        // Skip obvious non-file URLs (domain-only URLs without file paths)
        if (cleanUrl.match(/^(https?:\/\/)?[^\/]*\.(com|org|net|edu|gov|mil|int|co|io|dev|app)(\/)?(\?|#|$)/)) {
            return false;
        }

        // Enhanced pattern to handle file extensions with query parameters and hash fragments
        // This handles cases like: font.eot?#iefix, image.svg?v=1.2.3, style.css#section
        const fileExtensionPattern = /\.(jpg|jpeg|png|gif|webp|svg|ico|bmp|tiff|css|js|ts|jsx|tsx|woff2?|ttf|eot|otf|mp4|webm|avi|mov|mp3|wav|ogg|flac|pdf|zip|rar|7z|tar|gz|json|xml|txt|md|html|htm)(\?[^#]*)?(\#.*)?$/i;
        
        // Also check for relative paths that look like file paths (contain / or ..)
        const relativePathPattern = /^(\.\.?\/|\/)/;
        
        return fileExtensionPattern.test(cleanUrl) || 
               (relativePathPattern.test(cleanUrl) && cleanUrl.includes('.'));
    }

    /**
     * Extract all meta tag resources
     * @param {Object} $ - Cheerio instance
     * @returns {Array<Object>} Array of meta resource objects
     */
    extractMetaResources($) {
        const metaResources = [];
        
        // Open Graph images
        $('meta[property^="og:image"]').each((i, el) => {
            const content = $(el).attr('content');
            if (content) {
                metaResources.push({
                    url: content,
                    type: 'img',
                    source: 'meta-og'
                });
            }
        });

        // Twitter Card images
        $('meta[name^="twitter:image"]').each((i, el) => {
            const content = $(el).attr('content');
            if (content) {
                metaResources.push({
                    url: content,
                    type: 'img',
                    source: 'meta-twitter'
                });
            }
        });

        // Favicons and app icons
        $('link[rel*="icon"], link[rel="manifest"]').each((i, el) => {
            const href = $(el).attr('href');
            if (href) {
                const rel = $(el).attr('rel');
                metaResources.push({
                    url: href,
                    type: rel === 'manifest' ? 'manifest' : 'img',
                    source: 'meta-icon'
                });
            }
        });

        return metaResources;
    }

    /**
     * Check if URL should be processed based on include/exclude patterns
     * @param {string} assetUrl - URL to check
     * @returns {boolean} True if URL should be processed
     */
    shouldProcessUrl(assetUrl) {
        // Check exclude patterns
        if (this.config.excludePatterns.length > 0) {
            for (const pattern of this.config.excludePatterns) {
                if (assetUrl.includes(pattern) || new RegExp(pattern).test(assetUrl)) {
                    logger.debug(`Excluding URL based on pattern "${pattern}": ${assetUrl}`);
                    return false;
                }
            }
        }

        // Check include patterns (if specified, only include matching URLs)
        if (this.config.includePatterns.length > 0) {
            for (const pattern of this.config.includePatterns) {
                if (assetUrl.includes(pattern) || new RegExp(pattern).test(assetUrl)) {
                    return true;
                }
            }
            logger.debug(`URL doesn't match any include pattern: ${assetUrl}`);
            return false;
        }

        return true;
    }

    /**
     * Process HTML content and download all assets
     * @param {string} html - HTML content to process
     * @param {string} baseUrl - Base URL for resolving relative paths
     * @param {string} outputDir - Output directory for downloaded assets
     * @returns {Promise<string>} Processed HTML with updated asset paths
     */
    async processHtml(html, baseUrl, outputDir) {
        if (!html || typeof html !== 'string') {
            throw new ParseError('Invalid HTML content provided');
        }
        
        try {
            const $ = cheerio.load(html);
            const downloadTasks = [];
            const processedAssets = new Map();

            // First pass: discover all assets and build download tasks
            $(this.comprehensiveSelector).each((index, element) => {
                const $element = $(element);
                const tagName = element.tagName.toLowerCase();
                
                try {
                    const tasks = this.discoverElementAssets($element, tagName, baseUrl, outputDir, processedAssets);
                    downloadTasks.push(...tasks);
                } catch (error) {
                    logger.warn(`Error discovering assets for ${tagName} at index ${index}: ${error.message}`);
                }
            });

            // Process srcset attributes for responsive images
            $('img[srcset], source[srcset]').each((index, element) => {
                try {
                    const $element = $(element);
                    const srcset = $element.attr('srcset');
                    const urls = this.extractUrlsFromSrcset(srcset);
                    
                    urls.forEach(url => {
                        if (!this.isDownloadableResource(url)) {
                            return;
                        }

                        const task = this.createDownloadTask(url, this.assetTypes.img, baseUrl, outputDir, processedAssets);
                        if (task) {
                            task.element = $element;
                            task.attribute = 'srcset';
                            task.tagName = element.tagName.toLowerCase();
                            downloadTasks.push(task);
                        }
                    });
                } catch (error) {
                    logger.warn(`Error discovering srcset assets at index ${index}: ${error.message}`);
                }
            });

            // Process meta tag resources (Open Graph, Twitter Cards, favicons)
            const metaResources = this.extractMetaResources($);
            metaResources.forEach(resource => {
                try {
                    const assetType = this.assetTypes[resource.type] || this.assetTypes.img;
                    const task = this.createDownloadTask(resource.url, assetType, baseUrl, outputDir, processedAssets);
                    if (task) {
                        task.source = resource.source;
                        downloadTasks.push(task);
                    }
                } catch (error) {
                    logger.warn(`Error discovering meta resource ${resource.url}: ${error.message}`);
                }
            });

            // Process inline styles with background images and other CSS properties
            $('[style*="background"], [style*="url("]').each((index, element) => {
                try {
                    const $element = $(element);
                    const style = $element.attr('style');
                    const urls = this.extractUrlsFromCSS(style);
                    
                    urls.forEach(url => {
                        const task = this.createDownloadTask(url, this.assetTypes.img, baseUrl, outputDir, processedAssets);
                        if (task) {
                            task.element = $element;
                            task.attribute = 'style';
                            task.source = 'inline-css';
                            downloadTasks.push(task);
                        }
                    });
                } catch (error) {
                    logger.warn(`Error discovering inline style assets at index ${index}: ${error.message}`);
                }
            });

            logger.info(`Discovered ${downloadTasks.length} assets to download`);

            // Filter tasks that actually need downloading (skip already downloaded ones)
            const tasksToDownload = downloadTasks.filter(task => !task.skipDownload);
            const skippedCount = downloadTasks.length - tasksToDownload.length;
            
            if (skippedCount > 0) {
                logger.info(`Skipping ${skippedCount} already downloaded assets`);
            }

            // Download only new assets using the enhanced downloader with progress tracking
            let results = [];
            if (tasksToDownload.length > 0) {
                logger.info(`Downloading ${tasksToDownload.length} new assets`);
                results = await this.downloader.downloadFiles(tasksToDownload);
            }
            
            // Update HTML with local paths for ALL tasks (including skipped ones for path replacement)
            this.updateHtmlPaths($, downloadTasks, results, processedAssets);
            
            // Process downloaded CSS and JS files for embedded resources (only new downloads)
            if (tasksToDownload.length > 0) {
                await this.processDownloadedFilesForEmbeddedResources(tasksToDownload, results, baseUrl, outputDir);
            }
            
            // Log results summary
            if (results.length > 0) {
                const successful = results.filter(r => r.status === 'fulfilled').length;
                const failed = results.filter(r => r.status === 'rejected').length;
                logger.info(`Asset processing completed: ${successful} successful, ${failed} failed, ${skippedCount} skipped`);
            } else if (skippedCount > 0) {
                logger.info(`Asset processing completed: ${skippedCount} skipped (already downloaded)`);
            }
            
            return $.html();
            
        } catch (error) {
            logger.error(`Failed to process HTML: ${error.message}`, {
                error: error.stack,
                errorName: error.name,
                errorCode: error.code
            });
            throw new ParseError(
                `Failed to process HTML: ${error.message}`,
                html.substring(0, 200),
                error
            );
        }
    }

    /**
     * Discover assets from a single HTML element
     * @private
     */
    discoverElementAssets($element, tagName, baseUrl, outputDir, processedAssets) {
        const tasks = [];
        
        // Determine asset type and attributes based on element
        let assetType = null;
        let attributes = [];
        
        switch (tagName) {
            case 'img':
                assetType = this.assetTypes.img;
                attributes = ['src', 'data-src', 'data-lazy-src', 'data-original'];
                break;
            case 'script':
                assetType = this.assetTypes.script;
                attributes = ['src'];
                break;
            case 'video':
                assetType = this.assetTypes.video;
                attributes = ['src', 'poster'];
                break;
            case 'audio':
                assetType = this.assetTypes.audio;
                attributes = ['src'];
                break;
            case 'source':
                // Could be video or audio, default to video
                assetType = this.assetTypes.video;
                attributes = ['src'];
                break;
            case 'embed':
                assetType = this.assetTypes.video;
                attributes = ['src'];
                break;
            case 'object':
                assetType = this.assetTypes.video;
                attributes = ['data'];
                break;
            case 'iframe':
                assetType = this.assetTypes.document;
                attributes = ['src'];
                break;
            case 'link':
                // Handle different types of link elements
                const href = $element.attr('href');
                const rel = $element.attr('rel');
                
                if (rel === 'manifest') {
                    assetType = this.assetTypes.manifest;
                } else if (rel === 'preload' && $element.attr('as') === 'font') {
                    assetType = this.assetTypes.font;
                } else if (href && href.match(/\.(woff2?|ttf|eot|otf)(\?|$)/i)) {
                    assetType = this.assetTypes.font;
                } else if (rel && (rel.includes('icon') || rel === 'stylesheet')) {
                    assetType = this.assetTypes.link;
                }
                attributes = ['href'];
                break;
            default:
                // Skip unknown elements
                return tasks;
        }
        
        if (!assetType) {
            return tasks;
        }
        
        // Extract URLs from specified attributes
        attributes.forEach(attr => {
            const url = $element.attr(attr);
            if (url && url.trim()) {
                const task = this.createDownloadTask(url, assetType, baseUrl, outputDir, processedAssets);
                if (task) {
                    task.element = $element;
                    task.attribute = attr;
                    task.tagName = tagName;
                    tasks.push(task);
                }
            }
        });
        
        return tasks;
    }

    /**
     * Create a download task for an asset
     * @private
     */
    createDownloadTask(assetUrl, assetType, baseUrl, outputDir, processedAssets) {
        // Skip empty and data URLs
        if (!assetUrl || assetUrl.startsWith('data:')) {
            return null;
        }

        // Check if URL should be processed
        if (!this.shouldProcessUrl(assetUrl)) {
            return null;
        }

        // Skip external URLs if not included
        if (!this.config.includeExternal && this.hasProtocol(assetUrl) && !assetUrl.startsWith(baseUrl)) {
            logger.debug(`Skipping external URL: ${assetUrl} - basedUrl: ${baseUrl}`);
            return null;
        }

        // Resolve relative URLs
        const fullUrl = this.hasProtocol(assetUrl) ? assetUrl : new URL(assetUrl, baseUrl).href;
        
        // Check if already processed
        if (processedAssets.has(fullUrl)) {
            const existing = processedAssets.get(fullUrl);
            return {
                url: fullUrl,
                localPath: existing.localPath,
                relativePath: existing.relativePath,
                originalUrl: assetUrl,
                assetType,
                isExisting: true,
            };
        }

        // Generate local path
        const cleanUrl = this.cleanFileName(fullUrl);
        const fileName = path.basename(cleanUrl) || 'index.html';
        const localPath = path.join(outputDir, assetType.directory, fileName);
        const relativePath = path.posix.join(assetType.directory, fileName);

        const task = {
            url: fullUrl,
            localPath,
            relativePath,
            assetType,
            originalUrl: assetUrl,
            // Mark as already downloaded if URL was processed before (for download skipping)
            skipDownload: this.processedUrls.has(assetUrl)
        };

        processedAssets.set(fullUrl, task);
        this.processedUrls.add(assetUrl);

        return task;
    }

    /**
     * Update HTML paths after downloads complete
     * @private
     */
    updateHtmlPaths($, downloadTasks, results, processedAssets) {
        // Group srcset tasks by element for proper reconstruction
        const srcsetTasks = new Map();
        
        // Create a mapping from task URL to result for tasks that were actually downloaded
        const resultsByUrl = new Map();
        let resultIndex = 0;
        downloadTasks.forEach((task) => {
            if (!task.skipDownload && resultIndex < results.length) {
                resultsByUrl.set(task.url, results[resultIndex]);
                resultIndex++;
            }
        });
        
        downloadTasks.forEach((task) => {
            const result = resultsByUrl.get(task.url);
            
            // Update paths for:
            // 1. Successful downloads (result.status === 'fulfilled')
            // 2. Existing files (task.isExisting or task.skipDownload)
            // Also check that task.element exists (some tasks like meta resources don't have elements)
            const shouldUpdate = (
                (result && result.status === 'fulfilled') || 
                task.isExisting || 
                task.skipDownload
            ) && task.element;
            
            if (shouldUpdate) {
                if (task.attribute === 'srcset') {
                    // Group srcset tasks by element for proper reconstruction
                    const elementKey = task.element.get(0);
                    if (!srcsetTasks.has(elementKey)) {
                        srcsetTasks.set(elementKey, []);
                    }
                    srcsetTasks.get(elementKey).push(task);
                } else if (task.isBackgroundImage) {
                    // Update background image in style attribute
                    const currentStyle = task.element.attr('style') || '';
                    const newStyle = currentStyle.replace(
                        /background-image:\s*url\(['"]?[^'")]+['"]?\)/i,
                        `background-image: url('${task.relativePath}')`
                    );
                    task.element.attr('style', newStyle);
                    logger.debug(`Updated background-image: ${task.originalUrl} -> ${task.relativePath}`);
                } else {
                    // Update regular element attribute
                    task.element.attr(task.attribute, task.relativePath);
                    logger.debug(`Updated ${task.tagName}[${task.attribute}]: ${task.originalUrl} -> ${task.relativePath}`);
                }
            } else if (result && result.status === 'rejected') {
                logger.warn(`Failed to update path for ${task.originalUrl}: ${result.reason?.message}`);
            } else if (!task.element) {
                logger.debug(`Skipping HTML update for ${task.originalUrl} (no element reference)`);
            }
        });
        
        // Update srcset attributes by reconstructing them with local paths
        srcsetTasks.forEach((tasks, element) => {
            try {
                const $element = $(element);
                const originalSrcset = $element.attr('srcset');
                if (originalSrcset) {
                    const updatedSrcset = this.reconstructSrcset(originalSrcset, tasks);
                    $element.attr('srcset', updatedSrcset);
                    logger.debug(`Updated srcset with ${tasks.length} images: ${originalSrcset} -> ${updatedSrcset}`);
                }
            } catch (error) {
                logger.warn(`Error updating srcset for element: ${error.message}`);
            }
        });
    }

    /**
     * Reconstruct srcset attribute with local paths
     * @param {string} originalSrcset - Original srcset attribute value
     * @param {Array} tasks - Array of download tasks for this srcset
     * @returns {string} Updated srcset with local paths
     */
    reconstructSrcset(originalSrcset, tasks) {
        let updatedSrcset = originalSrcset;
        
        // Create a map of original URLs to local paths
        const urlMap = new Map();
        tasks.forEach(task => {
            urlMap.set(task.originalUrl, task.relativePath);
        });

        // console.log("SRCSET TASKS:", tasks);
        
        // Replace each URL in the srcset with its local path
        urlMap.forEach((localPath, originalUrl) => {
            // Escape special regex characters in the URL
            const escapedUrl = originalUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const urlRegex = new RegExp(`\\b${escapedUrl}\\b`, 'g');
            updatedSrcset = updatedSrcset.replace(urlRegex, localPath);
        });
        
        return updatedSrcset;
    }

    /**
     * Process downloaded CSS and JS files for embedded resources
     * @param {Array<Object>} downloadTasks - Download tasks
     * @param {Array<Object>} results - Download results
     * @param {string} baseUrl - Base URL for resolving relative paths
     * @param {string} outputDir - Output directory for downloaded assets
     * @returns {Promise<void>}
     */
    async processDownloadedFilesForEmbeddedResources(downloadTasks, results, baseUrl, outputDir) {
        for (let i = 0; i < downloadTasks.length; i++) {
            const task = downloadTasks[i];
            const result = results[i];
            
            if (
                result.status === 'fulfilled' &&
                (task.assetType === this.assetTypes.link || task.assetType === this.assetTypes.script)
            ) {
                
                try {
                    const filePath = task.localPath;
                    const fileContent = await this.downloader.readFile(filePath);

                    if (!fileContent) {
                        logger.warn(`Failed to read file or file is empty: ${filePath}`);
                        continue;
                    }

                    let urls = [];

                    if (task.assetType === this.assetTypes.link) {
                        // Process CSS files
                        urls = this.extractUrlsFromCSS(fileContent);
                    } else if (task.assetType === this.assetTypes.script) {
                        // Process JavaScript files
                        urls = this.extractUrlsFromJS(fileContent);
                    }

                    if (!urls?.length) {
                        logger.debug(`No embedded resources found in ${filePath}`);
                        continue;
                    }

                    try {
                        const embeddedTasks = await this.processEmbeddedResources(urls, task.url, outputDir, baseUrl);
                        logger.debug(`Processed ${urls.length} embedded resources from ${filePath} (base: ${task.url})`);

                        // Update CSS files with local paths for downloaded resources
                        if (task.assetType === this.assetTypes.link && embeddedTasks.length > 0) {
                            await this.updateCssFilePaths(filePath, embeddedTasks, task.url);
                        }
                    } catch (embeddedError) {
                        logger.warn(`Error processing embedded resources from ${filePath}: ${embeddedError.message}`);
                    }
                } catch (error) {
                    logger.warn(`Error processing embedded resources from ${task.localPath}: ${error.message}`);
                    // Continue processing other files even if one fails
                }
            }
        }
    }

    /**
     * Process embedded resources found in CSS/JS files
     * @param {Array<string>} urls - Array of URLs found in the file
     * @param {string} cssJsFileUrl - URL of the CSS/JS file containing these resources (used as base for relative resolution)
     * @param {string} outputDir - Output directory for downloaded assets
     * @param baseUrl
     * @returns {Promise<Array>} Array of download tasks for embedded resources
     */
    async processEmbeddedResources(urls, cssJsFileUrl, outputDir, baseUrl) {
        const embeddedTasks = [];
        const processedAssets = new Map();
        
        urls.forEach(resourceUrl => {
            try {
                // Resolve URLs relative to the CSS/JS file's location
                const resolvedUrl = this.resolveUrl(resourceUrl, cssJsFileUrl);

                if (resolvedUrl && !this.processedUrls.has(resolvedUrl)) {

                    // Determine asset type based on file extension
                    const assetType = this.determineAssetType(resolvedUrl);

                    //console.log("RemoteURL:", resourceUrl, "Resolved URL:", resolvedUrl, "AssetType:", assetType, "CssJsFileUrl:", cssJsFileUrl);

                    const task = this.createDownloadTask(
                        resolvedUrl,
                        assetType,
                        baseUrl, // Use CSS/JS file URL as base for resolution
                        outputDir,
                        processedAssets
                    );

                    if (task) {
                        task.source = 'embedded-resource';
                        task.parentFile = cssJsFileUrl;
                        task.originalUrl = resourceUrl; // Keep original URL for path replacement
                        embeddedTasks.push(task);
                        this.processedUrls.add(resolvedUrl);
                    }
                }
            } catch (error) {
                logger.warn(`Error processing embedded resource ${resourceUrl} from ${cssJsFileUrl}: ${error.message}`);
            }
        });
        
        if (embeddedTasks.length > 0) {
            logger.info(`Downloading ${embeddedTasks.length} embedded resources from ${cssJsFileUrl}`);
            
            try {
                await this.downloader.downloadFiles(embeddedTasks);
                logger.debug(`Completed downloading embedded resources from ${cssJsFileUrl}`);
            } catch (error) {
                logger.warn(`Error downloading embedded resources from ${cssJsFileUrl}: ${error.message}`);
                // Don't throw - just log the warning and continue
            }
        }
        
        return embeddedTasks;
    }

    /**
     * Update CSS file paths to point to locally downloaded resources
     * @param {string} cssFilePath - Path to the CSS file
     * @param {Array} embeddedTasks - Array of download tasks for embedded resources
     * @param {string} cssFileUrl - Original URL of the CSS file
     * @returns {Promise<void>}
     */
    async updateCssFilePaths(cssFilePath, embeddedTasks, cssFileUrl) {
        try {
            let cssContent = await this.downloader.readFile(cssFilePath);
            if (!cssContent) {
                logger.warn(`Could not read CSS file for path updates: ${cssFilePath}`);
                return;
            }
            
            let hasUpdates = false;
            
            // Update each embedded resource URL with its local path
            embeddedTasks.forEach(task => {
                if (task.originalUrl && task.relativePath) {

                    // Calculate relative path from CSS file to the downloaded resource
                    const cssDir = path.dirname(cssFilePath);
                    const resourcePath = path.resolve(cssDir, '..', task.relativePath);
                    const relativeToCSS = path.posix.relative(cssDir, resourcePath);
                    
                    // Enhanced regex to handle URLs with query parameters and hash fragments
                    // This handles cases like: url('../fonts/font.eot?#iefix')
                    const originalUrl = task.originalUrl;
                    const escapedUrl = originalUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    
                    // Create comprehensive regex patterns for different URL formats
                    const patterns = [
                        // url('path'), url("path"), url(path)
                        new RegExp(`url\\s*\\(\\s*(['"]?)${escapedUrl}\\1\\s*\\)`, 'g'),
                        // @import 'path', @import "path"
                        new RegExp(`(@import\\s+)(['"])${escapedUrl}\\2`, 'g'),
                        // @import url('path'), @import url("path")
                        new RegExp(`(@import\\s+url\\s*\\(\\s*)(['"]?)${escapedUrl}\\2(\\s*\\))`, 'g')
                    ];
                    
                    patterns.forEach(pattern => {
                        const newCssContent = cssContent.replace(pattern, (match, ...groups) => {
                            if (match.includes('@import url(')) {
                                // Handle @import url() format
                                return `${groups[0]}${groups[1]}${relativeToCSS}${groups[1]}${groups[2]}`;
                            } else if (match.includes('@import')) {
                                // Handle @import format
                                return `${groups[0]}${groups[1]}${relativeToCSS}${groups[1]}`;
                            } else {
                                // Handle url() format
                                return `url(${groups[0]}${relativeToCSS}${groups[0]})`;
                            }
                        });
                        
                        if (newCssContent !== cssContent) {
                            cssContent = newCssContent;
                            hasUpdates = true;
                            logger.debug(`Updated CSS path: ${originalUrl} -> ${relativeToCSS}`);
                        }
                    });
                }
            });
            
            // Write updated CSS content back to file
            if (hasUpdates) {
                await this.downloader.writeFile(cssFilePath, cssContent);
                logger.info(`Updated CSS file with ${embeddedTasks.length} local resource paths: ${cssFilePath}`);
            }
        } catch (error) {
            logger.warn(`Error updating CSS file paths for ${cssFilePath}: ${error.message}`);
        }
    }

    /**
     * Determine asset type based on file extension
     * @param {string} url - URL to analyze
     * @returns {Object} Asset type configuration
     */
    determineAssetType(url) {
        const cleanUrl = url.toLowerCase().split('?')[0].split('#')[0];
        
        if (cleanUrl.match(/\.(jpg|jpeg|png|gif|webp|svg|ico|bmp|tiff)$/)) {
            return this.assetTypes.img;
        } else if (cleanUrl.match(/\.(css)$/)) {
            return this.assetTypes.link;
        } else if (cleanUrl.match(/\.(js|ts|jsx|tsx)$/)) {
            return this.assetTypes.script;
        } else if (cleanUrl.match(/\.(woff2?|ttf|eot|otf)$/)) {
            return this.assetTypes.font;
        } else if (cleanUrl.match(/\.(mp4|webm|avi|mov)$/)) {
            return this.assetTypes.video;
        } else if (cleanUrl.match(/\.(mp3|wav|ogg|flac)$/)) {
            return this.assetTypes.audio;
        } else if (cleanUrl.match(/\.(pdf|zip|rar|7z|tar|gz)$/)) {
            return this.assetTypes.document;
        } else if (cleanUrl.match(/\.(json|xml|txt|md)$/)) {
            return this.assetTypes.data;
        } else {
            // Default to generic asset type
            return {
                directory: 'assets',
                extensions: [],
                selector: '',
                attribute: 'href'
            };
        }
    }

    /**
     * Resolve URL relative to a base URL
     * @param {string} url - URL to resolve
     * @param {string} baseUrl - Base URL for resolution
     * @returns {string} Resolved URL
     */
    resolveUrl(url, baseUrl) {
        if (this.hasProtocol(url)) {
            return url;
        } else {
            return new URL(url, baseUrl).href;
        }
    }

    /**
     * Check if URL has a protocol (is absolute)
     * @param {string} url - URL to check
     * @returns {boolean} True if URL has protocol
     */
    hasProtocol(url) {
        return /^https?:\/\//.test(url) || /^\/\//.test(url) || /^data:/.test(url);
    }

    /**
     * Get processing statistics
     * @returns {Object} Processing statistics
     */
    getStats() {
        return {
            processedUrls: this.processedUrls.size,
            downloaderStats: this.downloader.getStats(),
        };
    }

    /**
     * Reset processing state
     */
    reset() {
        this.processedUrls.clear();
        this.downloader.resetStats();
    }
}

export default Crawler;
