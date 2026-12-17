import {afterEach, describe, expect, it, vi} from 'vitest'
import {Pl_cardcapturesService} from './generated/services/Pl_cardcapturesService'
import {dataverseBusinessCardCaptureInvoker, sanitizeDataverseUploadFileName} from './dataverseBusinessCardCaptureApi'

describe('sanitizeDataverseUploadFileName', () => {
  it('keeps safe ASCII file names unchanged', () => {
    expect(sanitizeDataverseUploadFileName('card.png', 'image/png')).toBe('card.png')
    expect(sanitizeDataverseUploadFileName('IMG_001.JPG', 'image/jpeg')).toBe('IMG_001.JPG')
  })

  it('replaces Japanese-only file names with an ASCII fallback while keeping the extension', () => {
    expect(sanitizeDataverseUploadFileName('名刺.png', 'image/png')).toBe('business-card.png')
    expect(sanitizeDataverseUploadFileName('取引先_名刺画像.jpeg', 'image/jpeg')).toBe('business-card.jpeg')
  })

  it('normalizes mixed Japanese and ASCII file names into header-safe ASCII', () => {
    expect(sanitizeDataverseUploadFileName('スクリーンショット 2026-12-17 19.00.00.png', 'image/png')).toBe('2026-12-17-19.00.00.png')
    expect(sanitizeDataverseUploadFileName('名刺_card01.jpg', 'image/jpeg')).toBe('card01.jpg')
  })

  it('falls back to MIME type extension when extension is missing or non-ASCII', () => {
    expect(sanitizeDataverseUploadFileName('名刺', 'image/jpeg')).toBe('business-card.jpg')
    expect(sanitizeDataverseUploadFileName('名刺.画像', 'image/png')).toBe('business-card.png')
    expect(sanitizeDataverseUploadFileName('名刺', 'image/webp')).toBe('business-card.webp')
    expect(sanitizeDataverseUploadFileName('', undefined)).toBe('business-card')
  })

  it('strips path segments and caps base length to safe ASCII', () => {
    expect(sanitizeDataverseUploadFileName('folder\\名刺\\card.png', 'image/png')).toBe('card.png')
    expect(sanitizeDataverseUploadFileName('../名刺/card.png', 'image/png')).toBe('card.png')
    const longName = `${'a'.repeat(120)}.png`
    const sanitized = sanitizeDataverseUploadFileName(longName, 'image/png')
    expect(sanitized).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]*$/)
    expect(sanitized.length).toBeLessThanOrEqual(84)
  })
})

describe('dataverseBusinessCardCaptureInvoker.uploadImage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('passes an ASCII-safe file name to Pl_cardcapturesService.upload for Japanese file names', async () => {
    const uploadSpy = vi.spyOn(Pl_cardcapturesService, 'upload').mockResolvedValue({success: true, data: undefined})
    const file = new File([new Uint8Array(16)], '名刺画像.png', {type: 'image/png'})

    const result = await dataverseBusinessCardCaptureInvoker.uploadImage('22222222-2222-4222-8222-222222222222', file, file.name)

    expect(result.success).toBe(true)
    expect(uploadSpy).toHaveBeenCalledWith(
      '22222222-2222-4222-8222-222222222222',
      'pl_imagefile',
      file,
      'business-card.png',
    )
  })
})
