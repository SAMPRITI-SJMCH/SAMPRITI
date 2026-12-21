import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

const firebaseKeys = createRemoteJWKSet(new URL(
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
), { timeoutDuration: 5000 });

export type VerifyFirebaseToken = (token: string, projectId: string) => Promise<{ uid: string; authTime: number }>;

export async function verifyFirebaseToken(token: string, projectId: string, keys: JWTVerifyGetKey = firebaseKeys) {
  const { payload, protectedHeader } = await jwtVerify(token, keys, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
    algorithms: ['RS256'],
    requiredClaims: ['sub', 'iat', 'exp', 'auth_time'],
  });
  const now = Math.floor(Date.now() / 1000);
  const authTime = payload.auth_time;
  if (!protectedHeader.kid || typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128 ||
      payload.aud !== projectId || typeof payload.iat !== 'number' || payload.iat > now ||
      typeof authTime !== 'number' || !Number.isSafeInteger(authTime) || authTime <= 0 || authTime > now) {
    throw new Error('Invalid Firebase identity.');
  }
  return { uid: payload.sub, authTime };
}
