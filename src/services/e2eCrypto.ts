/**
 * Piligrim Zero-Knowledge E2E Crypto Engine (Web Crypto API / NIST P-256 + HKDF-SHA256 + AES-256-GCM)
 *
 * Security properties:
 * - Ephemeral/identity ECDH P-256 key agreement (private key non-extractable when stored in memory)
 * - HKDF-SHA256 domain-separated key derivation ("PILIGRIM-E2E-V1")
 * - Fresh 96-bit CSPRNG IV per message
 * - Authenticated Associated Data (AAD) binds sender + recipient + protocol version to stop cross-chat replay
 * - Constant-time verification via Web Crypto AEAD tag + 60-digit SHA-256 safety number for MITM detection
 */

export interface E2eIdentityKeyPair {
  publicKeySpkiB64: string;
  keyPair: CryptoKeyPair;
}

export interface E2eEnvelope {
  v: 1;
  iv: string;
  ct: string;
}

const E2E_PREFIX = 'PILIGRIM-E2E-V1:';
const HKDF_INFO = new TextEncoder().encode('PILIGRIM-E2E-V1-AES256GCM');

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto SubtleCrypto API is unavailable in this context.');
  }
  return subtle;
}

function buildAad(fromId: string, toId: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(`${fromId}|${toId}|v1`);
  return new Uint8Array(encoded);
}

export async function generateE2eIdentity(): Promise<E2eIdentityKeyPair> {
  const subtle = getSubtle();
  const keyPair = await subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false, // private key stays non-extractable inside Web Crypto keystore
    ['deriveBits']
  );
  const spki = await subtle.exportKey('spki', keyPair.publicKey);
  return {
    publicKeySpkiB64: toBase64(new Uint8Array(spki)),
    keyPair,
  };
}

export async function derivePairSessionKey(
  myPrivateKey: CryptoKey,
  peerPublicKeySpkiB64: string,
  saltLabel = 'piligrim-e2e-salt-v1'
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const peerRaw = fromBase64(peerPublicKeySpkiB64);
  const peerKey = await subtle.importKey(
    'spki',
    new Uint8Array(peerRaw),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const sharedBits = await subtle.deriveBits(
    { name: 'ECDH', public: peerKey },
    myPrivateKey,
    256
  );
  const hkdfBase = await subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  const salt = new TextEncoder().encode(saltLabel);
  return subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info: HKDF_INFO,
    },
    hkdfBase,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptE2eMessage(
  sessionKey: CryptoKey,
  fromId: string,
  toId: string,
  plaintext: string
): Promise<string> {
  const subtle = getSubtle();
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const encoded = new Uint8Array(new TextEncoder().encode(plaintext));
  const aad = buildAad(fromId, toId);
  const ctBuf = await subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
    sessionKey,
    encoded
  );
  const envelope: E2eEnvelope = {
    v: 1,
    iv: toBase64(iv),
    ct: toBase64(new Uint8Array(ctBuf)),
  };
  return `${E2E_PREFIX}${JSON.stringify(envelope)}`;
}

export async function decryptE2eMessage(
  sessionKey: CryptoKey,
  fromId: string,
  toId: string,
  payload: string
): Promise<string> {
  if (!payload.startsWith(E2E_PREFIX)) {
    throw new Error('Not a PILIGRIM-E2E-V1 envelope.');
  }
  const parsed = JSON.parse(payload.slice(E2E_PREFIX.length)) as Partial<E2eEnvelope>;
  if (parsed.v !== 1 || typeof parsed.iv !== 'string' || typeof parsed.ct !== 'string') {
    throw new Error('Malformed E2E envelope.');
  }
  const iv = new Uint8Array(fromBase64(parsed.iv));
  if (iv.length !== 12) {
    throw new Error('Invalid E2E nonce length.');
  }
  const ct = new Uint8Array(fromBase64(parsed.ct));
  const aad = buildAad(fromId, toId);
  const ptBuf = await getSubtle().decrypt(
    { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
    sessionKey,
    ct
  );
  return new TextDecoder().decode(ptBuf);
}

export async function computeSafetyNumber(
  pubKeyASpkiB64: string,
  pubKeyBSpkiB64: string
): Promise<string> {
  const ordered = [pubKeyASpkiB64, pubKeyBSpkiB64].sort().join('|');
  const digest = new Uint8Array(
    await getSubtle().digest('SHA-256', new TextEncoder().encode(ordered))
  );
  // 12 groups of 5 digits = 60-digit human-verifiable fingerprint
  let digits = '';
  for (let i = 0; i < 30; i++) {
    const val = ((digest[i] << 8) | digest[(i + 1) % digest.length]) % 100;
    digits += String(val).padStart(2, '0');
  }
  return digits.slice(0, 60).replace(/(.{5})/g, '$1 ').trim();
}

export async function runE2eSelfTest(): Promise<boolean> {
  const alice = await generateE2eIdentity();
  const bob = await generateE2eIdentity();
  const aliceKey = await derivePairSessionKey(alice.keyPair.privateKey, bob.publicKeySpkiB64);
  const bobKey = await derivePairSessionKey(bob.keyPair.privateKey, alice.publicKeySpkiB64);
  const secret = 'PILIGRIM-SELFTEST-OK';
  const sealed = await encryptE2eMessage(aliceKey, 'PLN-A', 'PLN-B', secret);
  const opened = await decryptE2eMessage(bobKey, 'PLN-A', 'PLN-B', sealed);
  if (opened !== secret) return false;

  // Verify wrong sender/recipient AAD is rejected (cross-chat replay protection)
  let aadRejected = false;
  try {
    await decryptE2eMessage(bobKey, 'PLN-A', 'PLN-C', sealed);
  } catch {
    aadRejected = true;
  }
  if (!aadRejected) return false;

  // Verify tampered ciphertext is rejected
  const raw = JSON.parse(sealed.slice(E2E_PREFIX.length)) as E2eEnvelope;
  const tamperedBytes = fromBase64(raw.ct);
  tamperedBytes[0] ^= 0xff;
  const tamperedEnvelope = `${E2E_PREFIX}${JSON.stringify({ ...raw, ct: toBase64(tamperedBytes) })}`;
  let tamperRejected = false;
  try {
    await decryptE2eMessage(bobKey, 'PLN-A', 'PLN-B', tamperedEnvelope);
  } catch {
    tamperRejected = true;
  }
  return tamperRejected;
}
