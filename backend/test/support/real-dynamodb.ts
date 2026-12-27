/**
 * Only for test/aws: uses the real DynamoDB table from backend/.env.
 * Import it after support/app and before anything from src/.
 * All other settings stay made up, and no other address can be reached.
 */
import './fake-env';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { allowHost } from './no-internet';

const NEEDED = ['AWS_REGION', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'DYNAMODB_TABLE_NAME'];

const file = path.resolve(__dirname, '../../.env');
const own = fs.existsSync(file) ? dotenv.parse(fs.readFileSync(file)) : {};
const missing = NEEDED.filter(name => !own[name]);

/** Why the tests cannot run, or false. */
export const skip = missing.length > 0 && `backend/.env has no ${missing.join(', ')}`;

if (!skip) {
  for (const name of NEEDED) process.env[name] = own[name];
  allowHost(`dynamodb.${own['AWS_REGION']}.amazonaws.com`);
}
