const assert = require('node:assert/strict')
const { describe, it } = require('node:test')

const {
    applyCacheBust,
    applyIncomingMessage,
    createInitialState,
    detectMimeFromBase64,
    detectMimeFromBuffer,
    inferMediaType,
    isRawBase64,
    normalizeOverlay,
    normalizeSource
} = require('../nodes/lib/media-utils.js')

describe('media-utils MIME detection', () => {
    it('detects JPEG, PNG, GIF, WebP, SVG, MP4, WebM from Buffer magic bytes', () => {
        assert.equal(detectMimeFromBuffer(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
        assert.equal(detectMimeFromBuffer(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png')
        assert.equal(detectMimeFromBuffer(Buffer.from('GIF89a\x01\x00', 'ascii')), 'image/gif')
        assert.equal(detectMimeFromBuffer(Buffer.from('RIFF\x00\x00\x00\x00WEBP', 'ascii')), 'image/webp')
        assert.equal(detectMimeFromBuffer(Buffer.from('  <svg xmlns="http://www.w3.org/2000/svg"></svg>')), 'image/svg+xml')
        assert.equal(detectMimeFromBuffer(Buffer.from('\x00\x00\x00\x18ftypisom\x00\x00', 'binary')), 'video/mp4')
        assert.equal(detectMimeFromBuffer(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])), 'video/webm')
    })

    it('detects MIME from raw base64 prefixes', () => {
        const pngB64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).toString('base64')
        assert.equal(detectMimeFromBase64(pngB64), 'image/png')
        assert.equal(detectMimeFromBase64('/9j/4AAQSkZJRgABAQAAAQABAAD/'), 'image/jpeg')
        assert.equal(isRawBase64(pngB64), true)
        assert.equal(isRawBase64('https://example.com/photo.jpg'), false)
        assert.equal(isRawBase64('/ui-media/files/cams/a.jpg'), false)
        assert.equal(isRawBase64('data:image/png;base64,abc'), false)
    })

    it('infers mediaType accurately', () => {
        assert.equal(inferMediaType('https://cam.local/live.mjpeg'), 'mjpeg')
        assert.equal(inferMediaType('https://cam.local/video?action=stream'), 'mjpeg')
        assert.equal(inferMediaType('https://cdn.local/clip.mp4?token=1'), 'video')
        assert.equal(inferMediaType('data:video/webm;base64,AAAA'), 'video')
        assert.equal(inferMediaType('https://cdn.local/photo.png'), 'image')
        assert.equal(inferMediaType('https://cdn.local/noext', 'mjpeg'), 'mjpeg')
    })
})

describe('media-utils source normalization and cache busting', () => {
    it('preserves query params and hash when cache busting URLs, skips data URIs', () => {
        assert.equal(
            applyCacheBust('https://example.com/cam.jpg?ch=1#top', 12345),
            'https://example.com/cam.jpg?ch=1&_t=12345#top'
        )
        assert.equal(
            applyCacheBust('https://example.com/cam.jpg?_t=1&ch=2', 999),
            'https://example.com/cam.jpg?_t=999&ch=2'
        )
        const dataUri = 'data:image/png;base64,iVBORw0KGgo='
        assert.equal(applyCacheBust(dataUri, 555), dataUri)
    })

    it('normalizes Buffer and serialized Buffer into data URIs and enforces max size', () => {
        const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        const norm1 = normalizeSource(pngBuf)
        assert.ok(norm1.src.startsWith('data:image/png;base64,'))
        assert.equal(norm1.mediaType, 'image')

        const norm2 = normalizeSource({ type: 'Buffer', data: Array.from(pngBuf) })
        assert.equal(norm2.src, norm1.src)

        assert.throws(
            () => normalizeSource(Buffer.alloc(2048), { maxPayloadBytes: 1024 }),
            { code: 'PAYLOAD_TOO_LARGE' }
        )
    })
})

describe('media-utils overlay normalization', () => {
    it('normalizes bbox tuple, xyxy, polygon, circle, point, and text overlays', () => {
        const b1 = normalizeOverlay({ bbox: [0.1, 0.2, 0.3, 0.4], label: 'person', confidence: 0.92 })
        assert.equal(b1.type, 'bbox')
        assert.equal(b1.x, 0.1)
        assert.equal(b1.width, 0.3)
        assert.equal(b1.confidence, 0.92)

        const b2 = normalizeOverlay({ xyxy: [0.5, 0.4, 0.2, 0.8], class: 'car' })
        assert.equal(b2.type, 'bbox')
        assert.equal(b2.x, 0.2)
        assert.equal(b2.y, 0.4)
        assert.ok(Math.abs(b2.width - 0.3) < 1e-6)
        assert.ok(Math.abs(b2.height - 0.4) < 1e-6)
        assert.equal(b2.label, 'car')

        const poly = normalizeOverlay({ type: 'polygon', points: [[0, 0], [1, 0], [0.5, 1]] })
        assert.equal(poly.type, 'polygon')
        assert.equal(poly.points.length, 3)

        const badPoly = normalizeOverlay({ type: 'polygon', points: [[0, 0], [1, 0]] })
        assert.equal(badPoly, null)

        const circ = normalizeOverlay({ type: 'circle', cx: 50, cy: 60, r: 20 })
        assert.equal(circ.type, 'circle')
        assert.equal(circ.r, 20)

        const pt = normalizeOverlay({ type: 'point', x: 0.5, y: 0.5, label: 'center' })
        assert.equal(pt.type, 'point')

        const txt = normalizeOverlay({ type: 'text', x: 10, y: 20, text: 'Hello' })
        assert.equal(txt.type, 'text')
        assert.equal(txt.text, 'Hello')
    })
})

describe('media-utils state reducer', () => {
    it('supports gallery array, append/prepend trimming, select/next/prev, remove, clear', () => {
        const config = { maxGallerySize: 3, autoSelectLatest: true }
        let state = createInitialState(config)

        let res = applyIncomingMessage(state, {
            payload: [
                { id: 'a', src: 'https://x/1.jpg' },
                { id: 'b', src: 'https://x/2.jpg' }
            ]
        }, config)
        state = res.state
        assert.equal(state.items.length, 2)
        assert.equal(state.activeIndex, 0)

        res = applyIncomingMessage(state, { action: 'append', payload: { id: 'c', src: 'https://x/3.jpg' } }, config)
        state = res.state
        assert.equal(state.items.length, 3)
        assert.equal(state.activeIndex, 2)

        res = applyIncomingMessage(state, { action: 'append', payload: { id: 'd', src: 'https://x/4.jpg' } }, config)
        state = res.state
        assert.deepEqual(state.items.map(i => i.id), ['b', 'c', 'd'])

        res = applyIncomingMessage(state, { action: 'next' }, config)
        state = res.state
        assert.equal(state.activeIndex, 0)

        res = applyIncomingMessage(state, { action: 'prev' }, config)
        state = res.state
        assert.equal(state.activeIndex, 2)

        res = applyIncomingMessage(state, { action: 'select', id: 'c' }, config)
        state = res.state
        assert.equal(state.activeIndex, 1)

        res = applyIncomingMessage(state, { action: 'remove', id: 'c' }, config)
        state = res.state
        assert.deepEqual(state.items.map(i => i.id), ['b', 'd'])

        res = applyIncomingMessage(state, { action: 'clear' }, config)
        assert.equal(res.state.items.length, 0)
    })

    it('supports setOverlays, addOverlay, clearOverlays, and ui_update without overwriting media', () => {
        const config = {}
        let state = createInitialState({ sourceMode: 'url', defaultUrl: 'https://x/scene.jpg' })

        let res = applyIncomingMessage(state, {
            ui_update: { minConfidence: 0.5, label: 'Cam A' }
        }, config)
        assert.equal(res.mediaUpdated, false)
        assert.deepEqual(res.uiUpdate, { minConfidence: 0.5, label: 'Cam A' })

        res = applyIncomingMessage(state, {
            action: 'setOverlays',
            overlays: [{ id: 'o1', bbox: [0.1, 0.1, 0.2, 0.2], label: 'box' }]
        }, config)
        state = res.state
        assert.equal(res.mediaUpdated, true)
        assert.equal(state.items[0].overlays.length, 1)

        res = applyIncomingMessage(state, {
            action: 'addOverlay',
            overlay: { id: 'o2', type: 'point', x: 0.5, y: 0.5 }
        }, config)
        state = res.state
        assert.equal(state.items[0].overlays.length, 2)

        res = applyIncomingMessage(state, { action: 'clearOverlays' }, config)
        assert.equal(res.state.items[0].overlays.length, 0)
    })
})
