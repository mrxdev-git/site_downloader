import { Downloader } from '../services/Downloader.js';
import fs from 'fs';
import path from 'path';
import { jest } from '@jest/globals';

// Mock dependencies
jest.mock('fs');
jest.mock('axios');
jest.mock('mkdirp');

describe('Downloader', () => {
  let downloader;
  let mockConfig;

  beforeEach(() => {
    mockConfig = {
      site_url: 'https://example.com',
      output: './test-output',
      timeout: 30000,
      maxConcurrent: 5,
      retryAttempts: 3,
      retryDelay: 1000,
      showProgress: false, // Disable progress for tests
    };
    
    downloader = new Downloader(mockConfig);
    
    // Clear all mocks
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    test('should initialize with default configuration', () => {
      const defaultDownloader = new Downloader();
      
      expect(defaultDownloader.config.output).toBe('downloaded_site');
      expect(defaultDownloader.config.timeout).toBe(30000);
      expect(defaultDownloader.config.maxConcurrent).toBe(5);
      expect(defaultDownloader.config.retryAttempts).toBe(3);
    });

    test('should merge provided configuration with defaults', () => {
      const customConfig = {
        timeout: 60000,
        maxConcurrent: 10,
      };
      
      const customDownloader = new Downloader(customConfig);
      
      expect(customDownloader.config.timeout).toBe(60000);
      expect(customDownloader.config.maxConcurrent).toBe(10);
      expect(customDownloader.config.output).toBe('downloaded_site'); // default
    });

    test('should initialize progress tracker', () => {
      expect(downloader.progressTracker).toBeDefined();
    });

    test('should create axios instance with correct configuration', () => {
      expect(downloader.axiosInstance).toBeDefined();
      expect(downloader.axiosInstance.defaults.timeout).toBe(mockConfig.timeout);
    });
  });

  describe('sleep', () => {
    test('should resolve after specified time', async () => {
      const startTime = Date.now();
      await downloader.sleep(100);
      const endTime = Date.now();
      
      expect(endTime - startTime).toBeGreaterThanOrEqual(90); // Allow some variance
    });
  });

  describe('fileExists', () => {
    test('should return true if file exists', async () => {
      fs.promises.access = jest.fn().mockResolvedValue();
      
      const exists = await downloader.fileExists('/path/to/file.txt');
      
      expect(exists).toBe(true);
      expect(fs.promises.access).toHaveBeenCalledWith('/path/to/file.txt');
    });

    test('should return false if file does not exist', async () => {
      fs.promises.access = jest.fn().mockRejectedValue(new Error('File not found'));
      
      const exists = await downloader.fileExists('/path/to/nonexistent.txt');
      
      expect(exists).toBe(false);
    });
  });

  describe('resolveUrl', () => {
    test('should resolve relative URL with base URL', () => {
      const resolved = downloader.resolveUrl('/path/to/file.css', 'https://example.com');
      
      expect(resolved).toBe('https://example.com/path/to/file.css');
    });

    test('should return absolute URL unchanged', () => {
      const absoluteUrl = 'https://cdn.example.com/file.css';
      const resolved = downloader.resolveUrl(absoluteUrl);
      
      expect(resolved).toBe(absoluteUrl);
    });

    test('should handle invalid URLs gracefully', () => {
      const invalidUrl = 'not-a-valid-url';
      const resolved = downloader.resolveUrl(invalidUrl, 'invalid-base');
      
      expect(resolved).toBe(invalidUrl); // Should return original on error
    });
  });

  describe('cleanFileName', () => {
    test('should remove query parameters', () => {
      const url = 'https://example.com/file.css?v=123&cache=false';
      const cleaned = downloader.cleanFileName(url);
      
      expect(cleaned).toBe('file.css');
    });

    test('should remove hash fragments', () => {
      const url = 'https://example.com/file.js#section1';
      const cleaned = downloader.cleanFileName(url);
      
      expect(cleaned).toBe('file.js');
    });

    test('should handle URLs without filename', () => {
      const url = 'https://example.com/path/';
      const cleaned = downloader.cleanFileName(url);
      
      expect(cleaned).toBe('path');
    });

    test('should sanitize invalid characters', () => {
      const url = 'https://example.com/file<>:"|?*.txt';
      const cleaned = downloader.cleanFileName(url);
      
      expect(cleaned).toBe('file%3C%3E_%22_');
    });
  });

  describe('getStats', () => {
    test('should return download statistics', () => {
      downloader.downloadStats.completed = 5;
      downloader.downloadStats.failed = 2;
      
      const stats = downloader.getStats();
      
      expect(stats.completed).toBe(5);
      expect(stats.failed).toBe(2);
      expect(stats).toHaveProperty('progressStats');
    });
  });

  describe('resetStats', () => {
    test('should reset all statistics', () => {
      downloader.downloadStats.completed = 10;
      downloader.downloadStats.failed = 3;
      
      downloader.resetStats();
      
      expect(downloader.downloadStats.completed).toBe(0);
      expect(downloader.downloadStats.failed).toBe(0);
      expect(downloader.downloadStats.skipped).toBe(0);
    });
  });
});
