import { validateConfig, downloadConfigSchema, cssConfigSchema, authConfigSchema } from '../validation/schemas.js';
import { ValidationError } from '../errors/index.js';

describe('Validation Schemas', () => {
  describe('downloadConfigSchema', () => {
    test('should validate valid download configuration', () => {
      const validConfig = {
        url: 'https://example.com',
        output: './downloads/test',
        maxConcurrent: 5,
        timeout: 30000,
      };

      const result = validateConfig(validConfig, downloadConfigSchema);
      expect(result.url).toBe('https://example.com');
      expect(result.output).toBe('./downloads/test');
      expect(result.maxConcurrent).toBe(5);
      expect(result.timeout).toBe(30000);
    });

    test('should apply default values', () => {
      const minimalConfig = {
        url: 'https://example.com',
        output: './downloads/test',
      };

      const result = validateConfig(minimalConfig, downloadConfigSchema);
      expect(result.maxConcurrent).toBe(5); // default value
      expect(result.timeout).toBe(30000); // default value
      expect(result.verbose).toBe(false); // default value
    });

    test('should reject invalid URL', () => {
      const invalidConfig = {
        url: 'not-a-valid-url',
        output: './downloads/test',
      };

      expect(() => {
        validateConfig(invalidConfig, downloadConfigSchema);
      }).toThrow(ValidationError);
    });

    test('should reject empty output directory', () => {
      const invalidConfig = {
        url: 'https://example.com',
        output: '',
      };

      expect(() => {
        validateConfig(invalidConfig, downloadConfigSchema);
      }).toThrow(ValidationError);
    });

    test('should validate maxConcurrent limits', () => {
      const invalidConfig = {
        url: 'https://example.com',
        output: './downloads/test',
        maxConcurrent: 25, // exceeds max of 20
      };

      expect(() => {
        validateConfig(invalidConfig, downloadConfigSchema);
      }).toThrow(ValidationError);
    });
  });

  describe('authConfigSchema', () => {
    test('should validate complete auth configuration', () => {
      const validAuthConfig = {
        username: 'testuser',
        password: 'testpass',
        usernameSelector: '#username',
        passwordSelector: '#password',
        submitSelector: '#login-btn',
        waitForSelector: '.dashboard',
        loginUrl: 'https://example.com/login',
      };

      const result = validateConfig(validAuthConfig, authConfigSchema);
      expect(result.username).toBe('testuser');
      expect(result.password).toBe('testpass');
      expect(result.usernameSelector).toBe('#username');
    });

    test('should require all auth fields when username is provided', () => {
      const incompleteAuthConfig = {
        username: 'testuser',
        password: 'testpass',
        // missing required selectors
      };

      expect(() => {
        validateConfig(incompleteAuthConfig, authConfigSchema);
      }).toThrow(ValidationError);
    });

    test('should allow optional fields to be missing', () => {
      const minimalAuthConfig = {
        waitForSelector: '.content',
        loginUrl: 'https://example.com/login',
      };

      const result = validateConfig(minimalAuthConfig, authConfigSchema);
      expect(result.waitForSelector).toBe('.content');
      expect(result.loginUrl).toBe('https://example.com/login');
    });
  });

  describe('cssConfigSchema', () => {
    test('should validate valid CSS configuration', () => {
      const validConfig = {
        cssUrl: 'https://example.com/styles.css',
        output: './downloads/css',
        baseUrl: 'https://example.com',
        processImports: true,
        processAssets: true,
      };

      const result = validateConfig(validConfig, cssConfigSchema);
      expect(result.cssUrl).toBe('https://example.com/styles.css');
      expect(result.output).toBe('./downloads/css');
      expect(result.processImports).toBe(true);
    });

    test('should apply CSS default values', () => {
      const minimalConfig = {
        cssUrl: 'https://example.com/styles.css',
        output: './downloads/css',
      };

      const result = validateConfig(minimalConfig, cssConfigSchema);
      expect(result.processImports).toBe(true); // default
      expect(result.processAssets).toBe(true); // default
      expect(result.timeout).toBe(30000); // default
    });

    test('should reject invalid CSS URL', () => {
      const invalidConfig = {
        cssUrl: 'not-a-valid-url',
        output: './downloads/css',
      };

      expect(() => {
        validateConfig(invalidConfig, cssConfigSchema);
      }).toThrow(ValidationError);
    });
  });

  describe('validateConfig function', () => {
    test('should provide detailed error information', () => {
      const invalidConfig = {
        url: 'invalid-url',
        output: '',
        maxConcurrent: 25,
      };

      try {
        validateConfig(invalidConfig, downloadConfigSchema);
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        expect(error.details).toBeDefined();
        expect(Array.isArray(error.details)).toBe(true);
        expect(error.details.length).toBeGreaterThan(0);
        
        // Check that error details contain field and message
        error.details.forEach(detail => {
          expect(detail).toHaveProperty('field');
          expect(detail).toHaveProperty('message');
        });
      }
    });

    test('should strip unknown properties', () => {
      const configWithUnknown = {
        url: 'https://example.com',
        output: './downloads/test',
        unknownProperty: 'should be stripped',
        anotherUnknown: 123,
      };

      const result = validateConfig(configWithUnknown, downloadConfigSchema);
      expect(result).not.toHaveProperty('unknownProperty');
      expect(result).not.toHaveProperty('anotherUnknown');
    });
  });
});
