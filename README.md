# Website Crawler and Downloader

A powerful Node.js tool for downloading complete websites with all their assets (images, CSS, JavaScript files). Supports authentication, custom configurations, and handles both static and dynamic websites.

## Features

- Download complete websites with all assets
- Support for CSS processing and asset resolution
- Authentication support (password protection and login forms)
- Configurable through command line or config file
- Handles Single Page Applications (SPA)
- Custom headers support
- Proper logging and error handling
- Support for local and remote sources
- Standalone CSS file download with all its resources

## Installation

```bash
# Clone the repository
git clone https://github.com/yourusername/crawler.git

# Install dependencies
npm install

# Make CLI executable
chmod +x src/cli.js
```

## Usage

### Website Download

```bash
# Using config file and handler ID
npm start -- download -c config.json -i handler_id

# Direct URL download
npm start -- download -u https://example.com -o ./downloaded/example

# Get help
npm start -- help
```

### CSS File Download

```bash
# Download a CSS file and its resources
npm start -- css -u https://example.com/styles.css -o ./downloaded/css

# With custom base URL for resolving relative paths
npm start -- css -u https://example.com/styles.css -o ./downloaded/css -b https://example.com/assets
```

### Programmatic Usage

```javascript
// Using predefined config
import downloader, { configs } from './src/index.js';

// Download website
await downloader.downloadWebsite({
    input: 'https://example.com',
    site_url: 'https://example.com',
    output: './downloaded/example'
});

// Download CSS file
await downloader.downloadCssFile({
    cssUrl: 'https://example.com/styles.css',
    outputPath: './downloaded/css',
    baseUrl: 'https://example.com'
});
```

## Configuration

Create a `config.json` file based on the provided `config.sample.json`. Here are some configuration examples:

### Simple Website
```json
{
  "simple_website": {
    "input": "https://example.com",
    "site_url": "https://example.com",
    "output": "./downloaded/example",
    "encoding": "utf-8"
  }
}
```

### Password Protected Site
```json
{
  "protected_site": {
    "input": "https://protected.com",
    "site_url": "https://protected.com",
    "output": "./downloaded/protected",
    "auth": {
      "password_input": "input[name='password']",
      "password": "your_password",
      "submitSelector": "button[type='submit']",
      "waitForSelector": "#main-content"
    }
  }
}
```

### Login Required Site
```json
{
  "login_site": {
    "input": "https://login.com",
    "site_url": "https://login.com",
    "output": "./downloaded/login",
    "auth": {
      "username_input": "#username",
      "username": "your_username",
      "password_input": "#password",
      "password": "your_password",
      "submitSelector": "#login-button",
      "waitForSelector": ".dashboard"
    }
  }
}
```

### Single Page Application
```json
{
  "spa_site": {
    "input": "https://spa.com",
    "site_url": "https://spa.com",
    "output": "./downloaded/spa",
    "waitForRender": {
      "selector": "#app-content",
      "timeout": 5000
    }
  }
}
```

## Configuration Options

| Option | Type | Description |
|--------|------|-------------|
| `input` | String | URL or local path to download |
| `site_url` | String | Base URL for resolving relative paths |
| `output` | String | Output directory for downloaded content |
| `encoding` | String | File encoding (default: 'utf-8') |
| `auth` | Object | Authentication configuration |
| `waitForRender` | Object | SPA rendering configuration |
| `customHeaders` | Object | Custom HTTP headers |

## CSS Download Options

| Option | Type | Description |
|--------|------|-------------|
| `cssUrl` | String | URL of the CSS file to download |
| `outputPath` | String | Directory to save CSS and assets |
| `baseUrl` | String | Base URL for resolving relative paths |

## Development

```bash
# Run tests
npm test

# Run linter
npm run lint
```

## Project Structure

```
crawler/
├── src/
│   ├── cli.js           # Command line interface
│   ├── index.js         # Main entry point
│   ├── services/        # Core services
│   │   ├── AuthService.js
│   │   ├── Crawler.js
│   │   ├── Downloader.js
│   │   └── AssetProcessor.js
│   ├── config/         # Configuration handling
│   └── utils/          # Utility functions
├── config.sample.json  # Sample configuration
└── README.md
```

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the ISC License - see the LICENSE file for details.
