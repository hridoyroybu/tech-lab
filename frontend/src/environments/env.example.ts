// This is an example environment file.
// Copy this file to environment.ts and environment.prod.ts and fill in your actual credentials.
// Never commit real credentials to version control.

export const environment = {
  production: false, // Set to true in environment.prod.ts
  // The one switch for how the app runs (read only by core/config/app-mode.ts):
  //   true  = local, with the backend (Docker): every lab is on.
  //   false = online, browser-only (GitHub Pages): only simulated labs; login talks
  //           to Cognito directly and needs an app client without a secret.
  // Missing counts as true.
  hasBackend: true,
  apiBaseUrl: 'http://localhost:3000',
  cognitoRegion: 'YOUR_COGNITO_REGION',
  cognitoUserPoolId: 'YOUR_USER_POOL_ID',
  cognitoClientId: 'YOUR_CLIENT_ID',
  cognitoAuthDomain: 'YOUR_AUTH_DOMAIN',
  cognitoRedirectUri: 'http://localhost:4200/callback',
  // AWS — credentials come from Cognito Identity Pool at runtime (no static keys)
  awsRegion: 'YOUR_AWS_REGION',
  cognitoIdentityPoolId: 'YOUR_IDENTITY_POOL_ID',
  dynamoDbTableName: 'YOUR_DYNAMODB_TABLE_NAME',
  s3BucketName: 'YOUR_S3_BUCKET_NAME',
  // API Gateway → Lambda (requires Cognito ID token as Authorization)
  apiGatewayUrl: 'YOUR_API_GATEWAY_URL',
};

export const firebaseConfig = {
  apiKey: "YOUR_FIREBASE_API_KEY",
  authDomain: "YOUR_FIREBASE_AUTH_DOMAIN",
  projectId: "YOUR_FIREBASE_PROJECT_ID",
  storageBucket: "YOUR_FIREBASE_STORAGE_BUCKET",
  messagingSenderId: "YOUR_FIREBASE_MESSAGING_SENDER_ID",
  appId: "YOUR_FIREBASE_APP_ID",
  measurementId: "YOUR_FIREBASE_MEASUREMENT_ID"
};

export const VAPID_KEY = {
  key: "YOUR_VAPID_KEY"
};
