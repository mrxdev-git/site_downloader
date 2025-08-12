/**
 * Custom error classes for the website crawler application
 */

/**
 * Base error class for all application errors
 */
export class CrawlerError extends Error {
  constructor(message, code = 'CRAWLER_ERROR', statusCode = 500) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Error for invalid configuration or parameters
 */
export class ValidationError extends CrawlerError {
  constructor(message, field = null) {
    super(message, 'VALIDATION_ERROR', 400);
    this.field = field;
  }
}

/**
 * Error for network-related issues
 */
export class NetworkError extends CrawlerError {
  constructor(message, url = null, originalError = null) {
    super(message, 'NETWORK_ERROR', 500);
    this.url = url;
    this.originalError = originalError;
  }
}

/**
 * Error for authentication failures
 */
export class AuthenticationError extends CrawlerError {
  constructor(message, url = null) {
    super(message, 'AUTH_ERROR', 401);
    this.url = url;
  }
}

/**
 * Error for file system operations
 */
export class FileSystemError extends CrawlerError {
  constructor(message, path = null, originalError = null) {
    super(message, 'FILESYSTEM_ERROR', 500);
    this.path = path;
    this.originalError = originalError;
  }
}

/**
 * Error for parsing-related issues
 */
export class ParseError extends CrawlerError {
  constructor(message, content = null, originalError = null) {
    super(message, 'PARSE_ERROR', 422);
    this.content = content;
    this.originalError = originalError;
  }
}

/**
 * Error for timeout-related issues
 */
export class TimeoutError extends CrawlerError {
  constructor(message, timeout = null) {
    super(message, 'TIMEOUT_ERROR', 408);
    this.timeout = timeout;
  }
}
