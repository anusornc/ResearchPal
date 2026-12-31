// Some embedded web views expose getRandomValues on a custom scheme but
// reserve randomUUID and subtle for HTTPS. Keep document IDs portable.
function hex(bytes: Uint8Array) {
  return Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('')
}

export function randomId() {
  return crypto.randomUUID?.() ?? hex(crypto.getRandomValues(new Uint8Array(16)))
}

export async function documentHash(data: ArrayBuffer) {
  if (crypto.subtle) return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', data)))
  const { sha256 } = await import('@noble/hashes/sha2.js')
  return hex(sha256(new Uint8Array(data)))
}
