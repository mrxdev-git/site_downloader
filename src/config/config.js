import fs from 'fs/promises';
import { logger } from '../utils/logger.js';

export async function loadConfig(configPath) {
  try {
    const configContent = await fs.readFile(configPath, 'utf-8');
    return JSON.parse(configContent);
  } catch (error) {
    logger.error(`Failed to load config from ${configPath}:`, error.message);
    throw error;
  }
}
