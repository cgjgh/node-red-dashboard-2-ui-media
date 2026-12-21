'use strict'

const crypto = require('node:crypto')

const COLOR_PALETTE = [
    '#22c55e', // green
    '#3b82f6', // blue
    '#f59e0b', // amber
    '#ef4444', // red
    '#a855f7', // purple
    '#06b6d4', // cyan
    '#ec4899', // pink
    '#84cc16', // lime
    '#f97316', // orange
    '#14b8a6', // teal
    '#6366f1', // indigo
    '#eab308' // yellow
]

const VIDEO_EXT_RE = /\.(mp4|webm|ogv|ogg|mov|m4v)(\?|#|$)/i
const MJPEG_HINT_RE = /(\.mjpg|\.mjpeg)(\?|#|$)|action=stream|\/mjpeg\b|mjpg\/video\.cgi/i

const ALLOWED_DYNAMIC_PROPS = [
    'label',
    'fit',
    'showToolbar',
    'showOverlays',
    'enableZoom',
    'enableLightbox',
    'showThumbnails',
    'allowDrawRoi',
    'minConfidence',
    'placeholder',
    'autoplay',
    'muted',
    'loop',
    'controls',
    'cacheBust',
    'slideshow',
    'slideshowInterval'
]

const MIME_BY_EXT = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.bmp': 'image/bmp',
    '.avif': 'image/avif',
    '.heic': 'image/heic',
    '.ico': 'image/x-icon',
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.webm': 'video/webm',
    '.ogv': 'video/ogg',
    '.ogg': 'video/ogg',
    '.mov': 'video/quicktime'
}

/**
 * Deterministic high-contrast color selection for an overlay label.
 * @param {string} label
 * @returns {string}
 */
function colorForLabel (label) {
    if (!label || typeof label !== 'string') {
        return COLOR_PALETTE[0]
    }
    let hash = 0
    for (let i = 0; i < label.length; i++) {
        hash = ((hash << 5) - hash) + label.charCodeAt(i)
        hash |= 0
    }
    return COLOR_PALETTE[Math.abs(hash) % COLOR_PALETTE.length]
}

/**
 * Detect MIME type from binary magic bytes.
 * @param {Buffer|Uint8Array} input
 * @param {string} [fallbackMime='application/octet-stream']
 * @returns {string}
 */
function detectMimeFromBuffer (input, fallbackMime = 'application/octet-stream') {
    if (!input || input.length === 0) {
        return fallbackMime
    }
    const buf = Buffer.isBuffer(input) ? input : Buffer.from(input)

    // JPEG: FF D8 FF
    if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return 'image/jpeg'
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buf.length >= 8 &&
        buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
        buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
    ) {
        return 'image/png'
    }
    // GIF: GIF87a / GIF89a
    if (buf.length >= 6) {
        const sig6 = buf.subarray(0, 6).toString('ascii')
        if (sig6 === 'GIF87a' || sig6 === 'GIF89a') {
            return 'image/gif'
        }
    }
    // WebP: RIFF....WEBP
    if (
        buf.length >= 12 &&
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
        return 'image/webp'
    }
    // BMP: BM
    if (buf.length >= 2 && buf[0] === 0x42 && buf[1] === 0x4d) {
        return 'image/bmp'
    }
    // ICO: 00 00 01 00
    if (buf.length >= 4 && buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) {
        return 'image/x-icon'
    }
    // WebM / MKV: 1A 45 DF A3
    if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
        return 'video/webm'
    }
    // Ogg: OggS
    if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'OggS') {
        return 'video/ogg'
    }
    // ISO BMFF (AVIF, HEIC, MP4)
    if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
        const brand = buf.subarray(8, 12).toString('ascii').toLowerCase()
        if (brand === 'avif' || brand === 'avis') {
            return 'image/avif'
        }
        if (brand === 'heic' || brand === 'heix' || brand === 'hevc' || brand === 'mif1' || brand === 'msf1') {
            return 'image/heic'
        }
        return 'video/mp4'
    }
    // SVG: leading whitespace then <svg or <?xml ... <svg
    const headText = buf.subarray(0, Math.min(buf.length, 512)).toString('utf8').trimStart().toLowerCase()
    if (headText.startsWith('<svg') || (headText.startsWith('<?xml') && headText.includes('<svg'))) {
        return 'image/svg+xml'
    }

    return fallbackMime
}

/**
 * Detect MIME type from a raw base64 string.
 * @param {string} str
 * @param {string} [fallbackMime='image/jpeg']
 * @returns {string}
 */
function detectMimeFromBase64 (str, fallbackMime = 'image/jpeg') {
    if (typeof str !== 'string') {
        return fallbackMime
    }
    const clean = str.replace(/\s+/g, '')
    if (clean.startsWith('/9j/')) return 'image/jpeg'
    if (clean.startsWith('iVBORw0KGgo')) return 'image/png'
    if (clean.startsWith('R0lGOD')) return 'image/gif'
    if (clean.startsWith('UklGR')) return 'image/webp'
    if (clean.startsWith('Qk')) return 'image/bmp'
    if (clean.startsWith('AAABAA')) return 'image/x-icon'
    if (clean.startsWith('PHN2Zy') || clean.startsWith('PD94bWw')) return 'image/svg+xml'

    const sampleLen = Math.min(clean.length, 512)
    const aligned = sampleLen - (sampleLen % 4)
    if (aligned >= 4) {
        try {
            const sampleBuf = Buffer.from(clean.slice(0, aligned), 'base64')
            const detected = detectMimeFromBuffer(sampleBuf, '')
            if (detected) return detected
        } catch {
            // fall through
        }
    }
    return fallbackMime
}

/**
 * Determine whether a string looks like raw Base64 media data (not a URL, path, or data URI).
 * @param {string} str
 * @returns {boolean}
 */
function isRawBase64 (str) {
    if (typeof str !== 'string') return false
    const trimmed = str.trim()
    if (trimmed.length < 16) return false
    if (/^(data:|https?:|blob:|\/|\.\.?\/)/i.test(trimmed)) return false
    if (/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(trimmed)) return false
    const compact = trimmed.replace(/\s+/g, '')
    if (compact.length < 16) return false
    // Must only contain valid base64 chars and optional trailing padding
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) return false
    // Known media headers or long base64 blob
    if (
        compact.startsWith('/9j/') ||
        compact.startsWith('iVBORw0KGgo') ||
        compact.startsWith('R0lGOD') ||
        compact.startsWith('UklGR') ||
        compact.startsWith('Qk') ||
        compact.startsWith('PHN2Zy') ||
        compact.startsWith('PD94bWw')
    ) {
        return true
    }
    return compact.length >= 64 && compact.length % 4 === 0
}

/**
 * Guess MIME type from a URL/filename extension.
 * @param {string} src
 * @returns {string}
 */
function mimeFromUrl (src) {
    if (typeof src !== 'string') return ''
    if (src.startsWith('data:')) {
        const match = /^data:([^;,]+)/i.exec(src)
        return match ? match[1].toLowerCase() : ''
    }
    const clean = src.split('#')[0].split('?')[0].toLowerCase()
    const dotIdx = clean.lastIndexOf('.')
    if (dotIdx === -1) return ''
    const ext = clean.slice(dotIdx)
    return MIME_BY_EXT[ext] || ''
}

/**
 * Infer media type ('image' | 'video' | 'mjpeg').
 * @param {string} src
 * @param {string} [explicitType]
 * @param {string} [mimeType]
 * @returns {'image'|'video'|'mjpeg'}
 */
function inferMediaType (src, explicitType, mimeType) {
    if (explicitType && explicitType !== 'auto') {
        const lower = String(explicitType).toLowerCase()
        if (lower === 'image' || lower === 'video' || lower === 'mjpeg') {
            return lower
        }
    }
    const resolvedMime = (mimeType || mimeFromUrl(src) || '').toLowerCase()
    if (resolvedMime.startsWith('video/')) {
        return 'video'
    }
    if (typeof src === 'string' && !src.startsWith('data:')) {
        if (MJPEG_HINT_RE.test(src)) {
            return 'mjpeg'
        }
        if (VIDEO_EXT_RE.test(src)) {
            return 'video'
        }
    }
    return 'image'
}

/**
 * Append or replace a cache-busting query parameter `_t=<timestamp>` on HTTP(S) or relative URLs.
 * Never mutates data: or blob: URIs.
 * @param {string} url
 * @param {number} [timestamp=Date.now()]
 * @returns {string}
 */
function applyCacheBust (url, timestamp = Date.now()) {
    if (typeof url !== 'string' || !url) return url
    if (/^(data:|blob:)/i.test(url)) return url

    const hashIdx = url.indexOf('#')
    const hash = hashIdx !== -1 ? url.slice(hashIdx) : ''
    const baseAndQuery = hashIdx !== -1 ? url.slice(0, hashIdx) : url

    const qIdx = baseAndQuery.indexOf('?')
    const pathPart = qIdx !== -1 ? baseAndQuery.slice(0, qIdx) : baseAndQuery
    const queryPart = qIdx !== -1 ? baseAndQuery.slice(qIdx + 1) : ''

    const params = new URLSearchParams(queryPart)
    params.set('_t', String(timestamp))
    return `${pathPart}?${params.toString()}${hash}`
}

/**
 * Build a URL pointing to a library file served by RED.httpNode.
 * @param {string} libraryRef - "category/filename"
 * @param {string} [httpRoot='/']
 * @returns {string}
 */
function buildLibraryUrl (libraryRef, httpRoot = '/') {
    if (typeof libraryRef !== 'string') return ''
    const parts = libraryRef.split('/').filter(Boolean)
    if (parts.length !== 2) return ''
    const root = httpRoot && httpRoot.endsWith('/') ? httpRoot : `${httpRoot || '/'}/`
    return `${root}ui-media/files/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}`
}

/**
 * Check whether value is a serialized Node.js Buffer JSON object.
 * @param {*} val
 * @returns {boolean}
 */
function isSerializedBuffer (val) {
    return (
        val !== null &&
        typeof val === 'object' &&
        val.type === 'Buffer' &&
        Array.isArray(val.data)
    )
}

/**
 * Normalize a media source into { src, mimeType, mediaType, byteSize }.
 * Throws an Error with code='PAYLOAD_TOO_LARGE' when byteSize exceeds maxPayloadBytes.
 * @param {*} input
 * @param {object} [options]
 * @returns {{ src: string, mimeType: string, mediaType: 'image'|'video'|'mjpeg', byteSize: number }}
 */
function normalizeSource (input, options = {}) {
    const maxPayloadBytes = options.maxPayloadBytes || 10 * 1024 * 1024
    const explicitType = options.explicitType || 'auto'
    const explicitMime = options.mimeType || ''
    const httpRoot = options.httpRoot || '/'

    let src = ''
    let mimeType = explicitMime
    let byteSize = 0

    if (Buffer.isBuffer(input) || input instanceof Uint8Array || isSerializedBuffer(input)) {
        const buf = Buffer.isBuffer(input)
            ? input
            : isSerializedBuffer(input)
                ? Buffer.from(input.data)
                : Buffer.from(input.buffer, input.byteOffset, input.byteLength)
        byteSize = buf.length
        if (byteSize > maxPayloadBytes) {
            const err = new Error(`Media buffer (${(byteSize / 1048576).toFixed(2)} MB) exceeds max payload limit (${(maxPayloadBytes / 1048576).toFixed(2)} MB)`)
            err.code = 'PAYLOAD_TOO_LARGE'
            throw err
        }
        mimeType = explicitMime || detectMimeFromBuffer(buf, 'image/jpeg')
        src = `data:${mimeType};base64,${buf.toString('base64')}`
    } else if (input && typeof input === 'object' && typeof input.library === 'string') {
        src = buildLibraryUrl(input.library, httpRoot)
        mimeType = explicitMime || mimeFromUrl(src)
    } else if (typeof input === 'string') {
        const trimmed = input.trim()
        if (!trimmed) {
            return { src: '', mimeType: '', mediaType: 'image', byteSize: 0 }
        }
        if (trimmed.startsWith('data:')) {
            byteSize = Buffer.byteLength(trimmed, 'utf8')
            if (byteSize > Math.ceil(maxPayloadBytes * 1.4)) {
                const err = new Error(`Media data URI exceeds max payload limit (${(maxPayloadBytes / 1048576).toFixed(2)} MB)`)
                err.code = 'PAYLOAD_TOO_LARGE'
                throw err
            }
            src = trimmed
            mimeType = explicitMime || mimeFromUrl(trimmed)
        } else if (isRawBase64(trimmed)) {
            const compact = trimmed.replace(/\s+/g, '')
            byteSize = Math.floor(compact.length * 0.75)
            if (byteSize > maxPayloadBytes) {
                const err = new Error(`Base64 media (${(byteSize / 1048576).toFixed(2)} MB) exceeds max payload limit (${(maxPayloadBytes / 1048576).toFixed(2)} MB)`)
                err.code = 'PAYLOAD_TOO_LARGE'
                throw err
            }
            mimeType = explicitMime || detectMimeFromBase64(compact, 'image/jpeg')
            src = `data:${mimeType};base64,${compact}`
        } else {
            src = trimmed
            mimeType = explicitMime || mimeFromUrl(trimmed)
        }
    }

    const mediaType = inferMediaType(src, explicitType, mimeType)
    return { src, mimeType, mediaType, byteSize }
}

/**
 * Normalize a single point from [x, y] or { x, y }.
 * @param {*} pt
 * @returns {{ x: number, y: number }|null}
 */
function normalizePoint (pt) {
    if (Array.isArray(pt) && pt.length >= 2) {
        const x = Number(pt[0])
        const y = Number(pt[1])
        if (Number.isFinite(x) && Number.isFinite(y)) {
            return { x, y }
        }
    } else if (pt && typeof pt === 'object') {
        const x = Number(pt.x)
        const y = Number(pt.y)
        if (Number.isFinite(x) && Number.isFinite(y)) {
            return { x, y }
        }
    }
    return null
}

/**
 * Normalize a computer-vision overlay annotation object.
 * Supports bbox/box/rect (tuple [x,y,w,h], xyxy [x1,y1,x2,y2], or object {x,y,width|w,height|h}),
 * polygon, polyline, point, circle, and text.
 * @param {*} raw
 * @param {number} [index=0]
 * @returns {object|null}
 */
function normalizeOverlay (raw, index = 0) {
    if (!raw || typeof raw !== 'object') return null

    const rawType = typeof raw.type === 'string' ? raw.type.toLowerCase() : ''
    let type = rawType

    if (type === 'box' || type === 'rect' || type === 'rectangle') {
        type = 'bbox'
    }
    if (!type) {
        if (raw.bbox || raw.xyxy || (raw.width !== undefined && raw.height !== undefined) || (raw.w !== undefined && raw.h !== undefined)) {
            type = 'bbox'
        } else if (Array.isArray(raw.points)) {
            type = 'polygon'
        } else if (raw.cx !== undefined && raw.cy !== undefined && (raw.r !== undefined || raw.radius !== undefined)) {
            type = 'circle'
        } else if (raw.text !== undefined && raw.x !== undefined && raw.y !== undefined) {
            type = 'text'
        } else if (raw.x !== undefined && raw.y !== undefined) {
            type = 'point'
        } else {
            return null
        }
    }

    const label = raw.label !== undefined ? String(raw.label) : (raw.class !== undefined ? String(raw.class) : '')
    const confidenceRaw = raw.confidence !== undefined ? raw.confidence : raw.score
    const confidence = confidenceRaw !== undefined && confidenceRaw !== null && Number.isFinite(Number(confidenceRaw))
        ? Number(confidenceRaw)
        : undefined
    const base = {
        id: raw.id !== undefined ? String(raw.id) : `ov-${index}`,
        type,
        label,
        confidence,
        color: typeof raw.color === 'string' && raw.color.trim() ? raw.color.trim() : colorForLabel(label),
        strokeWidth: Number.isFinite(Number(raw.strokeWidth)) ? Math.max(0.5, Number(raw.strokeWidth)) : 2,
        fillOpacity: Number.isFinite(Number(raw.fillOpacity)) ? Math.max(0, Math.min(1, Number(raw.fillOpacity))) : (type === 'polygon' ? 0.2 : 0.1),
        dashed: Boolean(raw.dashed),
        visible: raw.visible !== false,
        normalized: typeof raw.normalized === 'boolean' ? raw.normalized : undefined,
        metadata: raw.metadata && typeof raw.metadata === 'object' ? raw.metadata : undefined
    }

    if (type === 'bbox') {
        let x, y, width, height
        if (Array.isArray(raw.bbox) && raw.bbox.length >= 4) {
            const nums = raw.bbox.map(Number)
            x = nums[0]
            y = nums[1]
            width = nums[2]
            height = nums[3]
        } else if (Array.isArray(raw.xyxy) && raw.xyxy.length >= 4) {
            const [x1, y1, x2, y2] = raw.xyxy.map(Number)
            x = Math.min(x1, x2)
            y = Math.min(y1, y2)
            width = Math.abs(x2 - x1)
            height = Math.abs(y2 - y1)
        } else if (raw.bbox && typeof raw.bbox === 'object') {
            x = Number(raw.bbox.x)
            y = Number(raw.bbox.y)
            width = Number(raw.bbox.width !== undefined ? raw.bbox.width : raw.bbox.w)
            height = Number(raw.bbox.height !== undefined ? raw.bbox.height : raw.bbox.h)
        } else {
            x = Number(raw.x)
            y = Number(raw.y)
            width = Number(raw.width !== undefined ? raw.width : raw.w)
            height = Number(raw.height !== undefined ? raw.height : raw.h)
        }
        if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
            return null
        }
        return { ...base, x, y, width, height }
    }

    if (type === 'polygon' || type === 'polyline') {
        if (!Array.isArray(raw.points)) return null
        const points = raw.points.map(normalizePoint).filter(Boolean)
        const minLen = type === 'polygon' ? 3 : 2
        if (points.length < minLen) return null
        return { ...base, points }
    }

    if (type === 'circle') {
        const cx = Number(raw.cx !== undefined ? raw.cx : raw.x)
        const cy = Number(raw.cy !== undefined ? raw.cy : raw.y)
        const r = Number(raw.r !== undefined ? raw.r : raw.radius)
        if (![cx, cy, r].every(Number.isFinite) || r <= 0) return null
        return { ...base, cx, cy, r }
    }

    if (type === 'point') {
        const x = Number(raw.x)
        const y = Number(raw.y)
        const radius = Number.isFinite(Number(raw.radius)) ? Math.max(1, Number(raw.radius)) : 5
        if (![x, y].every(Number.isFinite)) return null
        return { ...base, x, y, radius }
    }

    if (type === 'text') {
        const x = Number(raw.x)
        const y = Number(raw.y)
        const text = raw.text !== undefined ? String(raw.text) : label
        if (![x, y].every(Number.isFinite) || !text) return null
        return {
            ...base,
            x,
            y,
            text,
            fontSize: Number.isFinite(Number(raw.fontSize)) ? Math.max(8, Number(raw.fontSize)) : 14
        }
    }

    return null
}

/**
 * Normalize an array of overlay entries, filtering out invalid items.
 * @param {*} list
 * @returns {Array<object>}
 */
function normalizeOverlays (list) {
    if (!Array.isArray(list)) return []
    const out = []
    for (let i = 0; i < list.length; i++) {
        const norm = normalizeOverlay(list[i], i)
        if (norm) out.push(norm)
    }
    return out
}

/**
 * Generate a stable short ID for a media item when none is supplied.
 * @param {number} [idx=0]
 * @returns {string}
 */
function generateItemId (idx = 0) {
    if (typeof crypto.randomUUID === 'function') {
        return `m-${crypto.randomUUID().slice(0, 8)}`
    }
    return `m-${Date.now().toString(36)}-${idx}`
}

/**
 * Check if a raw value is a plain media wrapper object (not Buffer/Array/Uint8Array/serialized Buffer).
 * @param {*} raw
 * @returns {boolean}
 */
function isMediaDescriptorObject (raw) {
    return (
        raw !== null &&
        typeof raw === 'object' &&
        !Buffer.isBuffer(raw) &&
        !(raw instanceof Uint8Array) &&
        !Array.isArray(raw) &&
        !isSerializedBuffer(raw)
    )
}

/**
 * Normalize a single media item (string, Buffer, Uint8Array, serialized Buffer, or object).
 * @param {*} raw
 * @param {object} [options]
 * @returns {object|null}
 */
function normalizeMediaItem (raw, options = {}) {
    if (raw === null || raw === undefined) return null

    const cacheBust = Boolean(options.cacheBust)
    const timestamp = options.timestamp || Date.now()
    const baseOpts = {
        maxPayloadBytes: options.maxPayloadBytes || 10 * 1024 * 1024,
        explicitType: options.explicitType || 'auto',
        mimeType: options.mimeType || '',
        httpRoot: options.httpRoot || '/'
    }

    let descriptor = {}
    let sourceInput = raw

    if (isMediaDescriptorObject(raw)) {
        descriptor = raw
        if (raw.src !== undefined) {
            sourceInput = raw.src
        } else if (raw.url !== undefined) {
            sourceInput = raw.url
        } else if (raw.image !== undefined) {
            sourceInput = raw.image
        } else if (raw.data !== undefined) {
            sourceInput = raw.data
        } else if (raw.buffer !== undefined) {
            sourceInput = raw.buffer
        } else if (raw.library !== undefined) {
            sourceInput = { library: raw.library }
        } else {
            return null
        }
        if (raw.type !== undefined) {
            baseOpts.explicitType = raw.type
        }
        if (raw.mimeType !== undefined) {
            baseOpts.mimeType = raw.mimeType
        }
    }

    const normalized = normalizeSource(sourceInput, baseOpts)
    if (!normalized.src) return null

    let finalSrc = normalized.src
    if (cacheBust && normalized.mediaType === 'image' && !finalSrc.startsWith('data:')) {
        finalSrc = applyCacheBust(finalSrc, timestamp)
    }

    const rawOverlays = descriptor.overlays !== undefined
        ? descriptor.overlays
        : (descriptor.annotations !== undefined ? descriptor.annotations : options.overlays)

    return {
        id: descriptor.id !== undefined ? String(descriptor.id) : generateItemId(options.index || 0),
        src: finalSrc,
        mediaType: normalized.mediaType,
        mimeType: normalized.mimeType,
        title: descriptor.title !== undefined ? String(descriptor.title) : (options.title !== undefined ? String(options.title) : ''),
        caption: descriptor.caption !== undefined ? String(descriptor.caption) : (options.caption !== undefined ? String(options.caption) : ''),
        alt: descriptor.alt !== undefined ? String(descriptor.alt) : (descriptor.title !== undefined ? String(descriptor.title) : ''),
        overlays: normalizeOverlays(rawOverlays),
        timestamp: descriptor.timestamp || timestamp,
        metadata: descriptor.metadata && typeof descriptor.metadata === 'object' ? descriptor.metadata : undefined
    }
}

/**
 * Create initial server-side media state from node configuration.
 * @param {object} config
 * @param {string} [httpRoot='/']
 * @returns {{ items: Array<object>, activeIndex: number, refreshToken: number }}
 */
function createInitialState (config = {}, httpRoot = '/') {
    const items = []
    const mode = config.sourceMode || 'dynamic'
    const explicitType = config.mediaType || 'auto'

    if (mode === 'url' && config.defaultUrl && String(config.defaultUrl).trim()) {
        const item = normalizeMediaItem(String(config.defaultUrl).trim(), {
            explicitType,
            httpRoot,
            title: config.label || ''
        })
        if (item) {
            item.id = 'default-url'
            items.push(item)
        }
    } else if (mode === 'library' && config.libraryFile && String(config.libraryFile).trim()) {
        const item = normalizeMediaItem({ library: String(config.libraryFile).trim() }, {
            explicitType,
            httpRoot,
            title: config.label || ''
        })
        if (item) {
            item.id = 'default-library'
            items.push(item)
        }
    }

    return {
        items,
        activeIndex: 0,
        refreshToken: 0
    }
}

/**
 * Resolve target index from an id or index argument, falling back to activeIndex.
 * @param {Array<object>} items
 * @param {number} activeIndex
 * @param {object} ref
 * @returns {number}
 */
function resolveTargetIndex (items, activeIndex, ref = {}) {
    if (!items.length) return -1
    if (ref.id !== undefined) {
        const found = items.findIndex(item => item.id === String(ref.id))
        return found
    }
    if (ref.index !== undefined && Number.isInteger(Number(ref.index))) {
        const idx = Number(ref.index)
        return Math.max(0, Math.min(items.length - 1, idx))
    }
    return Math.max(0, Math.min(items.length - 1, activeIndex))
}

/**
 * Pure reducer that applies an incoming Node-RED msg to the current media state.
 * @param {{ items: Array<object>, activeIndex: number, refreshToken: number }} currentState
 * @param {object} msg
 * @param {object} config
 * @param {object} [options]
 * @returns {{ state: object, changed: boolean, mediaUpdated: boolean, uiUpdate: object, warning: string|null }}
 */
function applyIncomingMessage (currentState, msg, config = {}, options = {}) {
    const state = {
        items: Array.isArray(currentState?.items) ? currentState.items.map(item => ({ ...item })) : [],
        activeIndex: Number.isInteger(currentState?.activeIndex) ? currentState.activeIndex : 0,
        refreshToken: Number.isInteger(currentState?.refreshToken) ? currentState.refreshToken : 0
    }

    const uiUpdate = {}
    let warning = null
    let mediaUpdated = false
    let changed = false

    if (!msg || typeof msg !== 'object') {
        return { state, changed, mediaUpdated, uiUpdate, warning }
    }

    if (msg.ui_update && typeof msg.ui_update === 'object') {
        for (const key of ALLOWED_DYNAMIC_PROPS) {
            if (Object.prototype.hasOwnProperty.call(msg.ui_update, key) && msg.ui_update[key] !== undefined) {
                uiUpdate[key] = msg.ui_update[key]
                changed = true
            }
        }
    }

    const maxGallerySize = Math.max(1, Number(config.maxGallerySize) || 50)
    const maxPayloadBytes = Math.max(1024, (Number(config.maxPayloadMB) || 10) * 1024 * 1024)
    const explicitType = msg.mediaType || config.mediaType || 'auto'
    const cacheBust = msg.cacheBust !== undefined ? Boolean(msg.cacheBust) : Boolean(config.cacheBust)
    const autoSelectLatest = Boolean(config.autoSelectLatest)
    const httpRoot = options.httpRoot || '/'
    const timestamp = options.timestamp || Date.now()

    const payloadObj = isMediaDescriptorObject(msg.payload) ? msg.payload : null
    const actionRaw = msg.action || (payloadObj && payloadObj.action)
    const action = typeof actionRaw === 'string' ? actionRaw.trim() : ''

    const itemOpts = {
        maxPayloadBytes,
        explicitType,
        mimeType: msg.mimeType || '',
        httpRoot,
        cacheBust,
        timestamp,
        title: msg.title,
        caption: msg.caption,
        overlays: msg.overlays !== undefined ? msg.overlays : msg.annotations
    }

    try {
        if (action === 'clear') {
            state.items = []
            state.activeIndex = 0
            mediaUpdated = true
            changed = true
        } else if (action === 'select') {
            const ref = {
                id: msg.id !== undefined ? msg.id : payloadObj?.id,
                index: msg.index !== undefined ? msg.index : payloadObj?.index
            }
            const idx = resolveTargetIndex(state.items, state.activeIndex, ref)
            if (idx >= 0) {
                state.activeIndex = idx
                mediaUpdated = true
                changed = true
            }
        } else if (action === 'next') {
            if (state.items.length > 0) {
                state.activeIndex = (state.activeIndex + 1) % state.items.length
                mediaUpdated = true
                changed = true
            }
        } else if (action === 'prev') {
            if (state.items.length > 0) {
                state.activeIndex = (state.activeIndex - 1 + state.items.length) % state.items.length
                mediaUpdated = true
                changed = true
            }
        } else if (action === 'remove') {
            const ref = {
                id: msg.id !== undefined ? msg.id : payloadObj?.id,
                index: msg.index !== undefined ? msg.index : payloadObj?.index
            }
            const idx = resolveTargetIndex(state.items, state.activeIndex, ref)
            if (idx >= 0) {
                state.items.splice(idx, 1)
                state.activeIndex = state.items.length
                    ? Math.max(0, Math.min(state.activeIndex, state.items.length - 1))
                    : 0
                mediaUpdated = true
                changed = true
            }
        } else if (action === 'append' || action === 'prepend') {
            const rawItems = payloadObj && payloadObj.items !== undefined
                ? payloadObj.items
                : (payloadObj && payloadObj.item !== undefined ? [payloadObj.item] : (Array.isArray(msg.payload) ? msg.payload : [msg.payload]))
            const list = Array.isArray(rawItems) ? rawItems : [rawItems]
            const normalized = list
                .map((entry, idx) => normalizeMediaItem(entry, { ...itemOpts, index: idx }))
                .filter(Boolean)

            if (normalized.length > 0) {
                if (action === 'append') {
                    state.items = state.items.concat(normalized)
                    if (state.items.length > maxGallerySize) {
                        state.items = state.items.slice(state.items.length - maxGallerySize)
                    }
                    if (autoSelectLatest) {
                        state.activeIndex = state.items.length - 1
                    }
                } else {
                    state.items = normalized.concat(state.items).slice(0, maxGallerySize)
                    if (autoSelectLatest) {
                        state.activeIndex = 0
                    } else {
                        state.activeIndex = Math.min(state.items.length - 1, state.activeIndex + normalized.length)
                    }
                }
                mediaUpdated = true
                changed = true
            }
        } else if (action === 'setOverlays') {
            const ref = {
                id: msg.id !== undefined ? msg.id : payloadObj?.id,
                index: msg.index !== undefined ? msg.index : payloadObj?.index
            }
            const idx = resolveTargetIndex(state.items, state.activeIndex, ref)
            if (idx >= 0) {
                const rawList = msg.overlays !== undefined
                    ? msg.overlays
                    : (msg.annotations !== undefined ? msg.annotations : (payloadObj?.overlays !== undefined ? payloadObj.overlays : payloadObj?.annotations))
                state.items[idx] = {
                    ...state.items[idx],
                    overlays: normalizeOverlays(rawList)
                }
                mediaUpdated = true
                changed = true
            }
        } else if (action === 'addOverlay') {
            const ref = {
                id: msg.id !== undefined ? msg.id : payloadObj?.id,
                index: msg.index !== undefined ? msg.index : payloadObj?.index
            }
            const idx = resolveTargetIndex(state.items, state.activeIndex, ref)
            if (idx >= 0) {
                const addition = msg.overlay || msg.overlays || payloadObj?.overlay || payloadObj?.overlays
                const addList = Array.isArray(addition) ? addition : (addition ? [addition] : [])
                const existing = Array.isArray(state.items[idx].overlays) ? state.items[idx].overlays : []
                const nextOverlays = existing.concat(normalizeOverlays(addList))
                state.items[idx] = {
                    ...state.items[idx],
                    overlays: nextOverlays
                }
                mediaUpdated = true
                changed = true
            }
        } else if (action === 'clearOverlays') {
            const ref = {
                id: msg.id !== undefined ? msg.id : payloadObj?.id,
                index: msg.index !== undefined ? msg.index : payloadObj?.index
            }
            const idx = resolveTargetIndex(state.items, state.activeIndex, ref)
            if (idx >= 0) {
                state.items[idx] = { ...state.items[idx], overlays: [] }
                mediaUpdated = true
                changed = true
            }
        } else if (action === 'refresh') {
            state.refreshToken += 1
            if (state.items.length > 0 && state.items[state.activeIndex]) {
                const active = state.items[state.activeIndex]
                if (active.src && !active.src.startsWith('data:') && active.mediaType === 'image') {
                    state.items[state.activeIndex] = {
                        ...active,
                        src: applyCacheBust(active.src, timestamp),
                        timestamp
                    }
                }
            }
            mediaUpdated = true
            changed = true
        } else if (msg.payload !== undefined) {
            if (Array.isArray(msg.payload)) {
                const normalized = msg.payload
                    .map((entry, idx) => normalizeMediaItem(entry, {
                        ...itemOpts,
                        overlays: undefined,
                        title: undefined,
                        caption: undefined,
                        index: idx
                    }))
                    .filter(Boolean)
                    .slice(0, maxGallerySize)
                state.items = normalized
                const requestedIdx = Number(msg.index)
                state.activeIndex = normalized.length
                    ? (Number.isInteger(requestedIdx) ? Math.max(0, Math.min(normalized.length - 1, requestedIdx)) : 0)
                    : 0
                mediaUpdated = true
                changed = true
            } else if (msg.payload === null || msg.payload === '') {
                state.items = []
                state.activeIndex = 0
                mediaUpdated = true
                changed = true
            } else {
                const item = normalizeMediaItem(msg.payload, itemOpts)
                if (item) {
                    state.items = [item]
                    state.activeIndex = 0
                    mediaUpdated = true
                    changed = true
                }
            }
        } else if (msg.overlays !== undefined || msg.annotations !== undefined) {
            if (state.items.length > 0 && state.items[state.activeIndex]) {
                const rawList = msg.overlays !== undefined ? msg.overlays : msg.annotations
                state.items[state.activeIndex] = {
                    ...state.items[state.activeIndex],
                    overlays: normalizeOverlays(rawList)
                }
                mediaUpdated = true
                changed = true
            }
        }
    } catch (err) {
        warning = err.message || String(err)
    }

    return { state, changed, mediaUpdated, uiUpdate, warning }
}

module.exports = {
    ALLOWED_DYNAMIC_PROPS,
    COLOR_PALETTE,
    MIME_BY_EXT,
    applyCacheBust,
    applyIncomingMessage,
    buildLibraryUrl,
    colorForLabel,
    createInitialState,
    detectMimeFromBase64,
    detectMimeFromBuffer,
    inferMediaType,
    isRawBase64,
    isSerializedBuffer,
    mimeFromUrl,
    normalizeMediaItem,
    normalizeOverlay,
    normalizeOverlays,
    normalizeSource
}
