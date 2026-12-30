import {
  constants,
  createCipheriv,
  createPublicKey,
  publicEncrypt,
  randomBytes,
} from 'node:crypto';

/**
 * Encrypts a value like kubeseal does (strict scope: it only opens as this
 * secret name in this namespace): a random AES-256-GCM key, itself encrypted
 * with the controller's RSA key.
 */
export function seal(
  certPem: string,
  namespace: string,
  secretName: string,
  value: string,
): string {
  const sessionKey = randomBytes(32);
  const encryptedKey = publicEncrypt(
    {
      key: createPublicKey(certPem),
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
      oaepLabel: Buffer.from(`${namespace}/${secretName}`),
    },
    sessionKey,
  );
  // An all-zero nonce is part of the format; the key is never used again.
  const cipher = createCipheriv('aes-256-gcm', sessionKey, Buffer.alloc(12));
  const length = Buffer.alloc(2);
  length.writeUInt16BE(encryptedKey.length);
  return Buffer.concat([
    length,
    encryptedKey,
    cipher.update(value, 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64');
}

export function sealedSecret(
  certPem: string,
  namespace: string,
  name: string,
  values: Record<string, string>,
  type?: string,
) {
  return {
    apiVersion: 'bitnami.com/v1alpha1',
    kind: 'SealedSecret',
    metadata: { name, namespace },
    spec: {
      encryptedData: Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
          key,
          seal(certPem, namespace, name, value),
        ]),
      ),
      template: { metadata: { name, namespace }, ...(type && { type }) },
    },
  };
}
