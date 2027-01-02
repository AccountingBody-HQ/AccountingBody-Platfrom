// An answer of the desk is sealed before it goes into the post box (release DS1). The post box is a repository: what was once
// written there stays in its history, also when the file is taken away. So the request brings the public half of a key that
// the adviser made for this one request, and the answer is written for the other half alone, which never leaves the
// adviser's own workspace and is thrown away after the check: then nobody can read the answer any more (UK GDPR: kept no
// longer than needed; seen by nobody else).
// P-256 ECDH with a key of our own for each answer, HKDF-SHA-256, AES-256-GCM; the request's name is bound to it.
const KEY_FORM = /^B[A-Za-z0-9_-]{86}$/
const INFO = 'accountingbody adviser desk v1'
const b64 = (bytes: Uint8Array): string => { let t = ''; for (let i = 0; i < bytes.length; i += 0x8000) t += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
const bytesOf = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
/** The public half as the request brings it: the point, uncompressed (65 bytes), in the web's own base64. */
export const isSealKey = (v: unknown): v is string => typeof v === 'string' && KEY_FORM.test(v)
export interface Sealed { key: string; salt: string; iv: string; text: string }

export async function sealFor(publicKey: string, name: string, body: unknown): Promise<Sealed> {
  const curve = { name: 'ECDH', namedCurve: 'P-256' } as const, utf8 = new TextEncoder()
  // A point that is not on the curve is refused here by the platform itself.
  const theirs = await crypto.subtle.importKey('raw', bytesOf(publicKey), curve, false, [])
  const ours = await crypto.subtle.generateKey(curve, false, ['deriveBits'])
  const shared = await crypto.subtle.importKey('raw', await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, ours.privateKey, 256), 'HKDF', false, ['deriveKey'])
  const salt = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: utf8.encode(INFO) }, shared, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
  const text = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(name) }, key, utf8.encode(JSON.stringify(body)))
  return { key: b64(new Uint8Array(await crypto.subtle.exportKey('raw', ours.publicKey))), salt: b64(salt), iv: b64(iv), text: b64(new Uint8Array(text)) }
}
