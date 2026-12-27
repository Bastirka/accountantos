// The server owns storage paths. Never normalize or decode untrusted path input.
export const DOCUMENT_BUCKET = 'documents';
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
export const DOCUMENT_TYPES = new Set(['image/jpeg', 'image/png', 'application/pdf']);
const segment = /^[A-Za-z0-9_-]{1,100}$/;
const filename = /^[A-Za-z0-9._-]{1,200}$/;
const ticketId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export function canonicalDocumentPath(path, owner, company) {
  if (typeof path !== 'string' || typeof owner !== 'string' || !segment.test(owner)) return false;
  const parts = path.split('/');
  return parts.length === 3 && parts[0] === owner && segment.test(parts[1])
    && (company === undefined || parts[1] === company)
    && filename.test(parts[2]) && parts[2] !== '.' && parts[2] !== '..';
}

export function issuedDocumentPath(doc, owner) {
  return typeof doc.id === 'string' && ticketId.test(doc.id)
    && canonicalDocumentPath(doc.storagePath, owner, doc.company)
    && doc.storagePath.split('/')[2].startsWith(doc.id + '-')
    && doc.storagePath.split('/')[2].length > doc.id.length + 1;
}

// Verify Storage's actual metadata; never trust only the browser's claimed size/type.
// This does not certify the underlying bytes or perform malware scanning.
export async function storedObjectMatches(db, doc) {
  const {data, error} = await db.storage.from(DOCUMENT_BUCKET).info(doc.storagePath);
  if (error) {
    if (Number(error.statusCode ?? error.status) === 404) return false;
    throw error;
  }
  const size = Number(data?.size);
  const type = data?.contentType ?? data?.content_type;
  return Number.isSafeInteger(size) && size > 0 && size <= DOCUMENT_MAX_BYTES
    && size === doc.size && DOCUMENT_TYPES.has(type) && type === doc.type;
}
