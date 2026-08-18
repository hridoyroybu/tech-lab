import { Injectable } from '@angular/core';
import { fromCognitoIdentityPool } from '@aws-sdk/credential-provider-cognito-identity';
import type { AwsCredentialIdentity } from '@aws-sdk/types';
import { AuthService } from '../auth/auth.service';
import { environment } from '../../environments/environment';

/**
 * Exchanges the logged-in user's Cognito ID token for temporary AWS credentials
 * via Cognito Identity Pools. Credentials are scoped to the Identity Pool's
 * authenticated IAM role and expire after ~1 hour.
 *
 * Security model:
 *   - No static AWS keys anywhere in the codebase
 *   - Only authenticated Cognito users can obtain credentials
 *   - Revoke access by disabling the Cognito user — no key rotation needed
 *   - Credentials are tied to the IAM role attached to the Identity Pool
 */
@Injectable({ providedIn: 'root' })
export class AwsCredentialsService {
  constructor(private auth: AuthService) {}

  /**
   * Returns temporary AWS credentials for the current logged-in user.
   * Throws if the user is not authenticated.
   */
  async getCredentials(): Promise<AwsCredentialIdentity> {
    const idToken = this.auth.getIdToken();
    if (!idToken) throw new Error('Not authenticated — log in to use AWS features.');

    const loginKey = `cognito-idp.${environment.cognitoRegion}.amazonaws.com/${environment.cognitoUserPoolId}`;

    // The Cognito Identity endpoint region must match the Identity Pool ID prefix
    // (e.g. "us-east-1:xxx" → call us-east-1, not the DynamoDB/S3 region)
    const identityRegion = environment.cognitoIdentityPoolId.split(':')[0];

    const provider = fromCognitoIdentityPool({
      identityPoolId: environment.cognitoIdentityPoolId,
      logins: { [loginKey]: idToken },
      clientConfig: { region: identityRegion },
    });

    return provider();
  }
}
