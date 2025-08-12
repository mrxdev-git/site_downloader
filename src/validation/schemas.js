import Joi from 'joi';
import { ValidationError } from '../errors/index.js';

/**
 * Validation schemas for the website crawler application
 */

/**
 * Schema for download configuration
 */
export const downloadConfigSchema = Joi.object({
  url: Joi.string().uri().required().messages({
    'string.uri': 'URL must be a valid URI',
    'any.required': 'URL is required',
  }),
  output: Joi.string().min(1).required().messages({
    'string.min': 'Output directory cannot be empty',
    'any.required': 'Output directory is required',
  }),
  maxConcurrent: Joi.number().integer().min(1).max(20).default(5).messages({
    'number.min': 'Max concurrent downloads must be at least 1',
    'number.max': 'Max concurrent downloads cannot exceed 20',
  }),
  timeout: Joi.number().integer().min(1000).max(300000).default(30000).messages({
    'number.min': 'Timeout must be at least 1000ms (1 second)',
    'number.max': 'Timeout cannot exceed 300000ms (5 minutes)',
  }),
  userAgent: Joi.string().min(1).default(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  ),
  verbose: Joi.boolean().default(false),
  quiet: Joi.boolean().default(false),
  dryRun: Joi.boolean().default(false),
  includeExternal: Joi.boolean().default(false),
  excludePatterns: Joi.array().items(Joi.string()).default([]),
  includePatterns: Joi.array().items(Joi.string()).default([]),
  followRedirects: Joi.boolean().default(true),
  maxRedirects: Joi.number().integer().min(0).max(10).default(5),
  delay: Joi.number().integer().min(0).max(10000).default(0),
  live: Joi.boolean().default(false).description('Use Puppeteer to fetch HTML content for dynamic sites'),
  showProgress: Joi.boolean().default(true),
});

/**
 * Schema for authentication configuration
 */
export const authConfigSchema = Joi.object({
  username: Joi.string().min(1).optional(),
  password: Joi.string().min(1).optional(),
  usernameSelector: Joi.string().min(1).optional(),
  passwordSelector: Joi.string().min(1).optional(),
  submitSelector: Joi.string().min(1).optional(),
  waitForSelector: Joi.string().min(1).optional(),
  loginUrl: Joi.string().uri().optional(),
}).with('username', ['password', 'usernameSelector', 'passwordSelector', 'submitSelector'])
  .with('password', ['username', 'usernameSelector', 'passwordSelector', 'submitSelector']);

/**
 * Schema for CSS download configuration
 */
export const cssConfigSchema = Joi.object({
  cssUrl: Joi.string().uri().required().messages({
    'string.uri': 'CSS URL must be a valid URI',
    'any.required': 'CSS URL is required',
  }),
  output: Joi.string().min(1).required().messages({
    'string.min': 'Output directory cannot be empty',
    'any.required': 'Output directory is required',
  }),
  baseUrl: Joi.string().uri().optional(),
  processImports: Joi.boolean().default(true),
  processAssets: Joi.boolean().default(true),
  timeout: Joi.number().integer().min(1000).max(300000).default(30000),
  userAgent: Joi.string().min(1).default(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  ),
});

/**
 * Schema for proxy configuration
 */
export const proxyConfigSchema = Joi.object({
  host: Joi.string().hostname().required(),
  port: Joi.number().integer().min(1).max(65535).required(),
  protocol: Joi.string().valid('http', 'https', 'socks4', 'socks5').default('http'),
  username: Joi.string().optional(),
  password: Joi.string().optional(),
});

/**
 * Validate configuration object against schema
 * @param {Object} config - Configuration to validate
 * @param {Joi.Schema} schema - Joi schema to validate against
 * @returns {Object} Validated and sanitized configuration
 * @throws {ValidationError} If validation fails
 */
export function validateConfig(config, schema) {
  const { error, value } = schema.validate(config, {
    abortEarly: false,
    stripUnknown: true,
    convert: true,
  });

  if (error) {
    const details = error.details.map(detail => ({
      field: detail.path.join('.'),
      message: detail.message,
    }));
    
    const validationError = new ValidationError('Validation failed');
    validationError.details = details;
    throw validationError;
  }

  return value;
}
