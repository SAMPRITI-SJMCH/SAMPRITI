import { generateKeyPair, SignJWT } from 'jose';
import { expect, it } from 'vitest';
import { verifyFirebaseToken } from '../../submission-storage/firebaseToken';

it('requires the Firebase issuer, audience, live expiry, and a valid RS256 signature', async () => {
  const project = 'demo-storage';
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const untrusted = await generateKeyPair('RS256');
  const now = Math.floor(Date.now() / 1000);
  const issue = (issuer = project, audience = project, expiry = now + 300, key = privateKey) =>
    new SignJWT({ auth_time: now - 30 }).setProtectedHeader({ alg: 'RS256', kid: 'synthetic' })
      .setSubject('member').setIssuer('https://securetoken.google.com/' + issuer)
      .setAudience(audience).setIssuedAt(now - 5).setExpirationTime(expiry).sign(key);
  const verify = (token: string) => verifyFirebaseToken(token, project, async () => publicKey);
  await expect(verify(await issue())).resolves.toEqual({ uid: 'member', authTime: now - 30 });
  await expect(verifyFirebaseToken(await issue(), 'sampriti-stage-test', async () => publicKey)).rejects.toThrow();
  await expect(verify(await issue('wrong-issuer'))).rejects.toThrow();
  await expect(verify(await issue(project, 'wrong-audience'))).rejects.toThrow();
  await expect(verify(await issue(project, project, now - 1))).rejects.toThrow();
  await expect(verify(await issue(project, project, now + 300, untrusted.privateKey))).rejects.toThrow();
});
