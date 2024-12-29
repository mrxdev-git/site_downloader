#!/usr/bin/env node

import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { download as downloadWebsite, downloadCssFile } from './index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

yargs(hideBin(process.argv))
  .command('download', 'Download a website', {
    url: {
      alias: 'u',
      describe: 'URL to download',
      type: 'string'
    },
    output: {
      alias: 'o',
      describe: 'Output directory',
      type: 'string'
    },
    config: {
      alias: 'c',
      describe: 'Config file path',
      type: 'string'
    },
    handler: {
      alias: 'i',
      describe: 'Handler ID from config',
      type: 'string'
    }
  }, async (argv) => {
    try {
      if (argv.url && argv.output) {
        await downloadWebsite({
          input: argv.url,
          site_url: argv.url,
          output: argv.output
        });
      } else if (argv.config && argv.handler) {
        const configPath = path.resolve(process.cwd(), argv.config);
        const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        const handler = config[argv.handler];
        
        if (!handler) {
          console.error(`Handler ${argv.handler} not found in config`);
          process.exit(1);
        }
        
        await downloadWebsite(handler);
      } else {
        console.error('Please provide either URL and output path, or config file and handler ID');
        process.exit(1);
      }
    } catch (error) {
      console.error('Error downloading website:', error);
      process.exit(1);
    }
  })
  .command('css', 'Download a CSS file and its resources', {
    url: {
      alias: 'u',
      describe: 'URL of the CSS file',
      type: 'string',
      demandOption: true
    },
    output: {
      alias: 'o',
      describe: 'Output directory',
      type: 'string',
      demandOption: true
    },
    base: {
      alias: 'b',
      describe: 'Base URL for resolving relative paths',
      type: 'string'
    }
  }, async (argv) => {
    try {
      const baseUrl = argv.base || new URL(argv.url).origin;
      await downloadCssFile({
        cssUrl: argv.url,
        outputPath: argv.output,
        baseUrl: baseUrl
      });
      console.log('CSS file and resources downloaded successfully');
    } catch (error) {
      console.error('Error downloading CSS file:', error);
      process.exit(1);
    }
  })
  .demandCommand(1, 'You need to specify a command')
  .help()
  .argv;
