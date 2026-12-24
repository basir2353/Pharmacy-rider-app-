export const SIGNATURE_PNG_PREFIX = 'data:image/png;base64,';

/** Mirrors SignaturePad canvas export rules (stroke count + payload size). */
export function isUsableSignatureDataUrl(dataUrl: string): boolean {
  if (!dataUrl.startsWith(SIGNATURE_PNG_PREFIX)) return false;
  const b64 = dataUrl.slice(SIGNATURE_PNG_PREFIX.length);
  return base64DecodedByteLength(b64) >= 800;
}

export function parseImageDataUrl(dataUrl: string): { mime: string; base64: string } {
  const match = dataUrl.match(/^data:([^;,]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid image data');
  }
  return { mime: match[1], base64: match[2] };
}

export function base64DecodedByteLength(base64: string): number {
  const padding = base64.match(/=+$/)?.[0]?.length ?? 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

export type ProofUploadFile = {
  uri: string;
  type: string;
  fileName: string;
  cleanup?: () => Promise<void>;
};

const MAX_PROOF_BYTES = 5 * 1024 * 1024;

type BlobUtilModule = {
  default: {
    fs: {
      dirs: { CacheDir: string };
      writeFile: (path: string, data: string, encoding: 'base64') => Promise<void>;
      unlink: (path: string) => Promise<void>;
    };
  };
};

let blobUtilPromise: Promise<BlobUtilModule['default'] | null> | null = null;

function loadBlobUtil(): Promise<BlobUtilModule['default'] | null> {
  if (!blobUtilPromise) {
    blobUtilPromise = import('react-native-blob-util')
      .then((mod) => mod.default)
      .catch(() => null);
  }
  return blobUtilPromise;
}

/**
 * React Native multipart uploads stream `{ uri, type, name }` parts.
 * `data:` URIs are unreliable on Android; write PNG signatures to cache as `file://` when possible.
 */
export async function prepareProofUploadFile(input: {
  uri: string;
  type?: string | null;
  fileName?: string | null;
  kind?: 'photo' | 'signature' | 'failed_evidence' | 'pickup_damage';
}): Promise<ProofUploadFile> {
  const rawUri = input.uri?.trim() || '';
  if (!rawUri) {
    throw new Error('Could not read the selected photo');
  }

  if (!rawUri.startsWith('data:')) {
    const mime = input.type || 'image/jpeg';
    if (!mime.startsWith('image/')) {
      throw new Error('Proof must be a JPEG, PNG, or WebP image');
    }
    return {
      uri: rawUri,
      type: mime,
      fileName: input.fileName || 'delivery-proof.jpg',
    };
  }

  if (input.kind === 'signature' && !isUsableSignatureDataUrl(rawUri)) {
    throw new Error('Signature is empty — ask the customer to sign on screen');
  }

  const { mime, base64 } = parseImageDataUrl(rawUri);
  if (!mime.startsWith('image/')) {
    throw new Error('Proof must be a JPEG, PNG, or WebP image');
  }

  const byteLen = base64DecodedByteLength(base64);
  if (byteLen > MAX_PROOF_BYTES) {
    throw new Error('Proof image must be 5 MB or smaller');
  }
  if (input.kind === 'signature' && byteLen < 800) {
    throw new Error('Signature is empty — ask the customer to sign on screen');
  }

  const blobUtil = await loadBlobUtil();
  if (!blobUtil) {
    return {
      uri: rawUri,
      type: mime,
      fileName: input.fileName || (input.kind === 'signature' ? 'customer-signature.png' : 'delivery-proof.png'),
    };
  }

  const ext =
    mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const safeName = (input.fileName || `delivery-proof.${ext}`).replace(/[^\w.-]/g, '_');
  const path = `${blobUtil.fs.dirs.CacheDir}/hera-proof-${Date.now()}-${safeName}`;
  await blobUtil.fs.writeFile(path, base64, 'base64');
  const fileUri = path.startsWith('file://') ? path : `file://${path}`;

  return {
    uri: fileUri,
    type: mime,
    fileName: safeName,
    cleanup: async () => {
      await blobUtil.fs.unlink(path).catch(() => undefined);
    },
  };
}

/** Signature pad stays open when upload fails so the rider can retry the same capture. */
export function keepSignaturePadOpenAfterUploadAttempt(uploadError: unknown | null): boolean {
  return uploadError != null;
}

export function signatureUploadErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Could not upload signature';
}