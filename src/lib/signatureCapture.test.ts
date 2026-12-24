import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  base64DecodedByteLength,
  isUsableSignatureDataUrl,
  keepSignaturePadOpenAfterUploadAttempt,
  parseImageDataUrl,
  prepareProofUploadFile,
  signatureUploadErrorMessage,
  SIGNATURE_PNG_PREFIX,
} from './signatureCapture'

describe('signatureCapture', () => {
  it('rejects empty or tiny signature payloads', () => {
    assert.equal(isUsableSignatureDataUrl(''), false)
    assert.equal(isUsableSignatureDataUrl('data:image/png;base64,aaa'), false)
    assert.equal(
      isUsableSignatureDataUrl(`${SIGNATURE_PNG_PREFIX}${'a'.repeat(799)}`),
      false,
    )
  })

  it('accepts PNG payloads with at least 800 decoded bytes (backend rule)', () => {
    const b64 = 'a'.repeat(1067)
    assert.equal(base64DecodedByteLength(b64), 800)
    const pad = `${SIGNATURE_PNG_PREFIX}${b64}`
    assert.equal(isUsableSignatureDataUrl(pad), true)
  })

  it('parses PNG data URLs', () => {
    const parsed = parseImageDataUrl(`${SIGNATURE_PNG_PREFIX}YWJj`)
    assert.equal(parsed.mime, 'image/png')
    assert.equal(parsed.base64, 'YWJj')
  })

  it('keeps the signature pad open after upload failure', () => {
    assert.equal(keepSignaturePadOpenAfterUploadAttempt(null), false)
    assert.equal(keepSignaturePadOpenAfterUploadAttempt(new Error('network')), true)
  })

  it('formats signature upload errors', () => {
    assert.equal(signatureUploadErrorMessage(new Error('Offline')), 'Offline')
    assert.equal(signatureUploadErrorMessage('x'), 'Could not upload signature')
  })

  it('passes through file URIs for multipart without conversion', async () => {
    const out = await prepareProofUploadFile({
      uri: 'file:///cache/photo.jpg',
      type: 'image/jpeg',
      fileName: 'photo.jpg',
      kind: 'photo',
    })
    assert.equal(out.uri, 'file:///cache/photo.jpg')
    assert.equal(out.type, 'image/jpeg')
    assert.equal(out.fileName, 'photo.jpg')
    assert.equal(out.cleanup, undefined)
  })

  it('rejects unusable signature data URLs before upload', async () => {
    await assert.rejects(
      () =>
        prepareProofUploadFile({
          uri: `${SIGNATURE_PNG_PREFIX}tiny`,
          kind: 'signature',
        }),
      /empty/i,
    )
  })
})