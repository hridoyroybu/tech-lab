import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { config } from '../config';

let _client: DynamoDBDocumentClient | null = null;

/**
 * Lazy singleton DynamoDB Document client. Created on first use so the server
 * still boots in environments where AWS isn't configured (the throw only fires
 * if a DynamoDB-backed route is actually called).
 */
export function getDocClient(): DynamoDBDocumentClient {
  if (!_client) {
    if (!config.AWS_REGION) {
      throw new Error('AWS_REGION not set in .env');
    }
    // No credentials here — SDK resolves them automatically in this order:
    //   1. ~/.aws/credentials  (local dev: run `aws configure` once)
    //   2. AWS_PROFILE env var
    //   3. EC2 / ECS / Lambda IAM Role (production — zero keys needed)
    _client = DynamoDBDocumentClient.from(
      new DynamoDBClient({ region: config.AWS_REGION })
    );
  }
  return _client;
}

/** Returns the configured DynamoDB table name, throwing if not set in .env. */
export function tableName(): string {
  if (!config.DYNAMODB_TABLE_NAME) {
    throw new Error('DYNAMODB_TABLE_NAME not set in .env');
  }
  return config.DYNAMODB_TABLE_NAME;
}
