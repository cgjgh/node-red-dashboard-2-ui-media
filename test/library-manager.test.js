const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { afterEach, describe, it } = require('node:test')

const { createLibraryManager, validateSegment } = require('../nodes/lib/library-manager.js')

const tempDirs = []

function makeTempDir () {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-media-lib-'))
    tempDirs.push(dir)
    return dir
}

afterEach(() => {
    while (tempDirs.length) {
        const dir = tempDirs.pop()
        fs.rmSync(dir, { recursive: true, force: true })
    }
})

describe('library-manager security and CRUD', () => {
    it('rejects traversal, slashes, dotfiles, and invalid characters', () => {
        for (const bad of ['..', '../etc', 'a/b', 'a\\b', '.hidden', 'foo..bar', '', 'has space']) {
            assert.throws(() => validateSegment(bad, 'category'), { code: 'INVALID_NAME' })
        }
        assert.equal(validateSegment('cameras-01', 'category'), 'cameras-01')
        assert.equal(validateSegment('snapshot_2026.png', 'filename'), 'snapshot_2026.png')
    })

    it('creates categories, saves/lists/resolves/deletes allowed files, rejects bad extensions', () => {
        const root = makeTempDir()
        const lib = createLibraryManager(root)

        lib.createCategory('cams')
        assert.throws(
            () => lib.saveFile('cams', 'evil.html', Buffer.from('<script>')),
            { code: 'UNSUPPORTED_EXTENSION' }
        )

        const saved = lib.saveFile('cams', 'gate.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]))
        assert.equal(saved.ref, 'cams/gate.png')
        assert.equal(saved.mimeType, 'image/png')

        const svgSaved = lib.saveFile('cams', 'plan.svg', Buffer.from('<svg></svg>'))
        assert.equal(svgSaved.mimeType, 'image/svg+xml')
        const resolvedSvg = lib.resolveFilePath('cams', 'plan.svg')
        assert.equal(resolvedSvg.isSvg, true)

        const cats = lib.listCategories()
        assert.equal(cats.length, 1)
        assert.equal(cats[0].files.length, 2)

        lib.deleteFile('cams', 'gate.png')
        assert.equal(lib.listFiles('cams').length, 1)

        lib.deleteCategory('cams')
        assert.equal(lib.listCategories().length, 0)
    })
})
