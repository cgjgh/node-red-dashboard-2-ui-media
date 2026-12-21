'use strict'

const fs = require('node:fs')
const path = require('node:path')

const { MIME_BY_EXT } = require('./media-utils.js')

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/

const ALLOWED_EXTENSIONS = new Set([
    '.jpg',
    '.jpeg',
    '.png',
    '.gif',
    '.webp',
    '.svg',
    '.bmp',
    '.avif',
    '.mp4',
    '.webm',
    '.ogv',
    '.ogg'
])

/**
 * Validate a single path segment (category or filename).
 * Rejects path traversal, separators, null bytes, and dotfiles.
 * @param {string} segment
 * @param {string} kind
 * @returns {string}
 */
function validateSegment (segment, kind = 'name') {
    if (typeof segment !== 'string' || !SAFE_SEGMENT_RE.test(segment) || segment.includes('..')) {
        const err = new Error(`Invalid ${kind}: "${String(segment)}"`)
        err.code = 'INVALID_NAME'
        err.statusCode = 400
        throw err
    }
    return segment
}

/**
 * Ensure a resolved path stays strictly inside rootDir.
 * @param {string} rootDir
 * @param {...string} segments
 * @returns {string}
 */
function safeResolve (rootDir, ...segments) {
    const resolvedRoot = path.resolve(rootDir)
    const target = path.resolve(resolvedRoot, ...segments)
    if (target !== resolvedRoot && !target.startsWith(resolvedRoot + path.sep)) {
        const err = new Error('Path escapes media library root')
        err.code = 'PATH_TRAVERSAL'
        err.statusCode = 400
        throw err
    }
    return target
}

/**
 * Create a media library manager rooted at `<userDir>/lib/ui-media`.
 * @param {string} rootDir
 */
function createLibraryManager (rootDir) {
    const baseDir = path.resolve(rootDir)

    function ensureRoot () {
        if (!fs.existsSync(baseDir)) {
            fs.mkdirSync(baseDir, { recursive: true })
        }
    }

    function getMimeType (filename) {
        const ext = path.extname(String(filename)).toLowerCase()
        return MIME_BY_EXT[ext] || 'application/octet-stream'
    }

    function isAllowedExtension (filename) {
        const ext = path.extname(String(filename)).toLowerCase()
        return ALLOWED_EXTENSIONS.has(ext)
    }

    function listFiles (category) {
        const safeCat = validateSegment(category, 'category')
        const catDir = safeResolve(baseDir, safeCat)
        if (!fs.existsSync(catDir) || !fs.statSync(catDir).isDirectory()) {
            return []
        }
        return fs.readdirSync(catDir, { withFileTypes: true })
            .filter(entry => entry.isFile() && SAFE_SEGMENT_RE.test(entry.name) && isAllowedExtension(entry.name))
            .map(entry => {
                const filePath = safeResolve(catDir, entry.name)
                const stat = fs.statSync(filePath)
                return {
                    name: entry.name,
                    category: safeCat,
                    ref: `${safeCat}/${entry.name}`,
                    size: stat.size,
                    mimeType: getMimeType(entry.name),
                    mtime: stat.mtime.toISOString()
                }
            })
            .sort((a, b) => a.name.localeCompare(b.name))
    }

    function listCategories () {
        ensureRoot()
        return fs.readdirSync(baseDir, { withFileTypes: true })
            .filter(entry => entry.isDirectory() && SAFE_SEGMENT_RE.test(entry.name))
            .map(entry => ({
                name: entry.name,
                files: listFiles(entry.name)
            }))
            .sort((a, b) => a.name.localeCompare(b.name))
    }

    function createCategory (name) {
        const safeCat = validateSegment(name, 'category')
        ensureRoot()
        const catDir = safeResolve(baseDir, safeCat)
        if (!fs.existsSync(catDir)) {
            fs.mkdirSync(catDir, { recursive: true })
        }
        return { name: safeCat, files: listFiles(safeCat) }
    }

    function deleteCategory (name) {
        const safeCat = validateSegment(name, 'category')
        const catDir = safeResolve(baseDir, safeCat)
        if (!fs.existsSync(catDir)) {
            const err = new Error(`Category "${safeCat}" not found`)
            err.code = 'NOT_FOUND'
            err.statusCode = 404
            throw err
        }
        fs.rmSync(catDir, { recursive: true, force: true })
        return { deleted: safeCat }
    }

    function saveFile (category, filename, buffer, maxBytes = 20 * 1024 * 1024) {
        const safeCat = validateSegment(category, 'category')
        const safeFile = validateSegment(filename, 'filename')
        if (!isAllowedExtension(safeFile)) {
            const err = new Error(`Unsupported file extension for "${safeFile}"`)
            err.code = 'UNSUPPORTED_EXTENSION'
            err.statusCode = 400
            throw err
        }
        if (!Buffer.isBuffer(buffer)) {
            const err = new Error('File content must be a Buffer')
            err.code = 'INVALID_CONTENT'
            err.statusCode = 400
            throw err
        }
        if (buffer.length > maxBytes) {
            const err = new Error(`File exceeds maximum allowed size (${(maxBytes / 1048576).toFixed(1)} MB)`)
            err.code = 'PAYLOAD_TOO_LARGE'
            err.statusCode = 413
            throw err
        }
        ensureRoot()
        const catDir = safeResolve(baseDir, safeCat)
        if (!fs.existsSync(catDir)) {
            fs.mkdirSync(catDir, { recursive: true })
        }
        const filePath = safeResolve(catDir, safeFile)
        fs.writeFileSync(filePath, buffer)
        return {
            name: safeFile,
            category: safeCat,
            ref: `${safeCat}/${safeFile}`,
            size: buffer.length,
            mimeType: getMimeType(safeFile)
        }
    }

    function deleteFile (category, filename) {
        const safeCat = validateSegment(category, 'category')
        const safeFile = validateSegment(filename, 'filename')
        const filePath = safeResolve(baseDir, safeCat, safeFile)
        if (!fs.existsSync(filePath)) {
            const err = new Error(`File "${safeCat}/${safeFile}" not found`)
            err.code = 'NOT_FOUND'
            err.statusCode = 404
            throw err
        }
        fs.unlinkSync(filePath)
        return { deleted: `${safeCat}/${safeFile}` }
    }

    function resolveFilePath (category, filename) {
        const safeCat = validateSegment(category, 'category')
        const safeFile = validateSegment(filename, 'filename')
        if (!isAllowedExtension(safeFile)) {
            const err = new Error(`Unsupported file extension for "${safeFile}"`)
            err.code = 'UNSUPPORTED_EXTENSION'
            err.statusCode = 400
            throw err
        }
        const filePath = safeResolve(baseDir, safeCat, safeFile)
        if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
            const err = new Error(`File "${safeCat}/${safeFile}" not found`)
            err.code = 'NOT_FOUND'
            err.statusCode = 404
            throw err
        }
        return {
            filePath,
            mimeType: getMimeType(safeFile),
            isSvg: path.extname(safeFile).toLowerCase() === '.svg'
        }
    }

    return {
        rootDir: baseDir,
        listCategories,
        createCategory,
        deleteCategory,
        listFiles,
        saveFile,
        deleteFile,
        resolveFilePath,
        getMimeType,
        isAllowedExtension
    }
}

module.exports = {
    ALLOWED_EXTENSIONS,
    SAFE_SEGMENT_RE,
    createLibraryManager,
    validateSegment
}
