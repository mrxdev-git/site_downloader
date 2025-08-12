import { jest } from '@jest/globals';
import { HtmlFetcher } from '../services/HtmlFetcher.js';
import axios from 'axios';
import puppeteer from 'puppeteer';

// Mock dependencies
jest.mock('axios');
jest.mock('puppeteer');

describe('HtmlFetcher', () => {
  let htmlFetcher;
  let mockAxiosGet;
  let mockBrowser;
  let mockPage;

  beforeEach(() => {
    // Reset mocks
    jest.clearAllMocks();
    
    // Mock axios
    mockAxiosGet = jest.fn();
    axios.get = mockAxiosGet;
    
    // Mock puppeteer
    mockPage = {
      setUserAgent: jest.fn(),
      setExtraHTTPHeaders: jest.fn(),
      setViewport: jest.fn(),
      goto: jest.fn(),
      waitForTimeout: jest.fn(),
      url: jest.fn(),
      content: jest.fn(),
      close: jest.fn(),
    };
    
    mockBrowser = {
      newPage: jest.fn().mockResolvedValue(mockPage),
      close: jest.fn(),
    };
    
    puppeteer.launch = jest.fn().mockResolvedValue(mockBrowser);
  });

  describe('constructor', () => {
    it('should initialize with default config', () => {
      htmlFetcher = new HtmlFetcher();
      expect(htmlFetcher.config.live).toBe(false);
      expect(htmlFetcher.config.timeout).toBe(30000);
      expect(htmlFetcher.config.userAgent).toContain('Chrome');
    });

    it('should initialize with custom config', () => {
      const config = {
        live: true,
        timeout: 60000,
        userAgent: 'Custom Agent'
      };
      htmlFetcher = new HtmlFetcher(config);
      expect(htmlFetcher.config.live).toBe(true);
      expect(htmlFetcher.config.timeout).toBe(60000);
      expect(htmlFetcher.config.userAgent).toBe('Custom Agent');
    });
  });

  describe('fetchHtml', () => {
    it('should use axios when live mode is disabled', async () => {
      htmlFetcher = new HtmlFetcher({ live: false });
      
      mockAxiosGet.mockResolvedValue({
        data: '<html><body>Test</body></html>',
        request: { res: { responseUrl: 'https://example.com' } }
      });

      const result = await htmlFetcher.fetchHtml('https://example.com');
      
      expect(mockAxiosGet).toHaveBeenCalledWith('https://example.com', expect.any(Object));
      expect(result.html).toBe('<html><body>Test</body></html>');
      expect(result.finalUrl).toBe('https://example.com');
    });

    it('should use puppeteer when live mode is enabled', async () => {
      htmlFetcher = new HtmlFetcher({ live: true });
      
      mockPage.url.mockReturnValue('https://example.com/final');
      mockPage.content.mockResolvedValue('<html><body>Dynamic Content</body></html>');

      const result = await htmlFetcher.fetchHtml('https://example.com');
      
      expect(puppeteer.launch).toHaveBeenCalled();
      expect(mockPage.goto).toHaveBeenCalledWith('https://example.com', expect.any(Object));
      expect(result.html).toBe('<html><body>Dynamic Content</body></html>');
      expect(result.finalUrl).toBe('https://example.com/final');
    });
  });

  describe('fetchWithAxios', () => {
    beforeEach(() => {
      htmlFetcher = new HtmlFetcher();
    });

    it('should successfully fetch HTML with axios', async () => {
      const mockResponse = {
        data: '<html><body>Test Content</body></html>',
        request: { res: { responseUrl: 'https://example.com/redirected' } }
      };
      
      mockAxiosGet.mockResolvedValue(mockResponse);

      const result = await htmlFetcher.fetchWithAxios('https://example.com');
      
      expect(mockAxiosGet).toHaveBeenCalledWith('https://example.com', {
        timeout: 30000,
        headers: {
          'User-Agent': expect.stringContaining('Chrome'),
        },
        maxRedirects: 5,
        validateStatus: expect.any(Function)
      });
      
      expect(result.html).toBe('<html><body>Test Content</body></html>');
      expect(result.finalUrl).toBe('https://example.com/redirected');
    });

    it('should handle axios errors', async () => {
      mockAxiosGet.mockRejectedValue(new Error('Network error'));

      await expect(htmlFetcher.fetchWithAxios('https://example.com'))
        .rejects
        .toThrow('Failed to fetch website content: Network error');
    });
  });

  describe('fetchWithPuppeteer', () => {
    beforeEach(() => {
      htmlFetcher = new HtmlFetcher({ live: true });
    });

    it('should successfully fetch HTML with Puppeteer', async () => {
      mockPage.url.mockReturnValue('https://example.com/final');
      mockPage.content.mockResolvedValue('<html><body>Dynamic Content</body></html>');

      const result = await htmlFetcher.fetchWithPuppeteer('https://example.com');
      
      expect(puppeteer.launch).toHaveBeenCalledWith({
        headless: 'new',
        args: expect.arrayContaining(['--no-sandbox', '--disable-setuid-sandbox'])
      });
      
      expect(mockPage.setUserAgent).toHaveBeenCalled();
      expect(mockPage.setViewport).toHaveBeenCalledWith({ width: 1920, height: 1080 });
      expect(mockPage.goto).toHaveBeenCalledWith('https://example.com', {
        waitUntil: 'networkidle2',
        timeout: 30000
      });
      
      expect(result.html).toBe('<html><body>Dynamic Content</body></html>');
      expect(result.finalUrl).toBe('https://example.com/final');
    });

    it('should handle custom headers', async () => {
      htmlFetcher = new HtmlFetcher({ 
        live: true, 
        customHeaders: { 'Authorization': 'Bearer token' } 
      });
      
      mockPage.url.mockReturnValue('https://example.com');
      mockPage.content.mockResolvedValue('<html></html>');

      await htmlFetcher.fetchWithPuppeteer('https://example.com');
      
      expect(mockPage.setExtraHTTPHeaders).toHaveBeenCalledWith({
        'Authorization': 'Bearer token'
      });
    });

    it('should clean up resources on error', async () => {
      mockPage.goto.mockRejectedValue(new Error('Navigation failed'));

      await expect(htmlFetcher.fetchWithPuppeteer('https://example.com'))
        .rejects
        .toThrow('Failed to fetch website content with Puppeteer: Navigation failed');
      
      expect(mockPage.close).toHaveBeenCalled();
      expect(mockBrowser.close).toHaveBeenCalled();
    });
  });

  describe('isLiveMode', () => {
    it('should return false when live mode is disabled', () => {
      htmlFetcher = new HtmlFetcher({ live: false });
      expect(htmlFetcher.isLiveMode()).toBe(false);
    });

    it('should return true when live mode is enabled', () => {
      htmlFetcher = new HtmlFetcher({ live: true });
      expect(htmlFetcher.isLiveMode()).toBe(true);
    });
  });
});
