'use strict'

const fs = require('node:fs')
const path = require('node:path')

const { createLibraryManager } = require('./lib/library-manager.js')
const { applyIncomingMessage, createInitialState } = require('./lib/media-utils.js')

const ADMIN_UPLOAD_LIMIT_BYTES = 20 * 1024 * 1024

module.exports = function (RED) {
    const userDir = RED.settings?.userDir || process.cwd()
    const libraryRoot = path.join(userDir, 'lib', 'ui-media')
    const library = createLibraryManager(libraryRoot)
    const httpNodeRoot = RED.settings?.httpNodeRoot || '/'

    const readPerm = RED.auth?.needsPermission ? RED.auth.needsPermission('ui-media.read') : (_req, _res, next) => next()
    const writePerm = RED.auth?.needsPermission ? RED.auth.needsPermission('ui-media.write') : (_req, _res, next) => next()

    function sendError (res, err) {
        const status = err.statusCode || 500
        res.status(status).json({ error: err.message || 'Internal server error', code: err.code || 'ERROR' })
    }

    // Admin routes for Media Library tab
    if (RED.httpAdmin) {
        RED.httpAdmin.get('/ui-media/library', readPerm, (_req, res) => {
            try {
                res.json({ categories: library.listCategories() })
            } catch (err) {
                sendError(res, err)
            }
        })

        RED.httpAdmin.post('/ui-media/library/category', writePerm, (req, res) => {
            try {
                const name = req.body?.name
                const created = library.createCategory(name)
                res.status(201).json(created)
            } catch (err) {
                sendError(res, err)
            }
        })

        RED.httpAdmin.delete('/ui-media/library/category/:category', writePerm, (req, res) => {
            try {
                const result = library.deleteCategory(req.params.category)
                res.json(result)
            } catch (err) {
                sendError(res, err)
            }
        })

        RED.httpAdmin.post('/ui-media/library/upload', writePerm, (req, res) => {
            try {
                const { category, filename, data } = req.body || {}
                if (typeof data !== 'string' || !data.length) {
                    return res.status(400).json({ error: 'Missing base64 file data', code: 'INVALID_CONTENT' })
                }
                const cleanBase64 = data.includes(',') ? data.split(',').pop() : data
                const buffer = Buffer.from(cleanBase64, 'base64')
                const saved = library.saveFile(category, filename, buffer, ADMIN_UPLOAD_LIMIT_BYTES)
                res.status(201).json(saved)
            } catch (err) {
                sendError(res, err)
            }
        })

        RED.httpAdmin.delete('/ui-media/library/file/:category/:filename', writePerm, (req, res) => {
            try {
                const result = library.deleteFile(req.params.category, req.params.filename)
                res.json(result)
            } catch (err) {
                sendError(res, err)
            }
        })
    }

    // Public/runtime route for serving uploaded media library assets
    if (RED.httpNode) {
        RED.httpNode.get('/ui-media/files/:category/:filename', (req, res) => {
            try {
                const { filePath, mimeType, isSvg } = library.resolveFilePath(req.params.category, req.params.filename)
                res.setHeader('Content-Type', mimeType)
                res.setHeader('X-Content-Type-Options', 'nosniff')
                res.setHeader('Cache-Control', 'public, max-age=3600')
                if (isSvg) {
                    // Prevent script execution if SVG is opened directly
                    res.setHeader('Content-Security-Policy', 'sandbox')
                }
                const stream = fs.createReadStream(filePath)
                stream.on('error', (err) => {
                    if (!res.headersSent) {
                        sendError(res, err)
                    } else {
                        res.end()
                    }
                })
                stream.pipe(res)
            } catch (err) {
                sendError(res, err)
            }
        })
    }

    function UIMediaNode (config) {
        RED.nodes.createNode(this, config)
        const node = this

        const group = RED.nodes.getNode(config.group)
        if (!group) {
            node.error('No group configured')
            return
        }

        const base = group.getBase()
        let nodeState = createInitialState(config, httpNodeRoot)

        // Seed initial static media (default URL or library file) if configured
        if (nodeState.items.length > 0 && base?.stores?.data) {
            base.stores.data.save(base, node, {
                payload: nodeState,
                _uiMedia: nodeState,
                topic: config.topic || ''
            })
        }

        const evts = {
            onAction: true,
            beforeSend: function (msg) {
                const result = applyIncomingMessage(nodeState, msg, config, { httpRoot: httpNodeRoot })

                if (result.warning) {
                    node.warn(result.warning)
                }

                // Persist any dynamic property overrides in Dashboard 2.0 statestore
                if (base?.stores?.state && result.uiUpdate) {
                    for (const [key, val] of Object.entries(result.uiUpdate)) {
                        base.stores.state.set(base, node, msg, key, val)
                    }
                }

                if (result.mediaUpdated) {
                    nodeState = result.state
                    const outMsg = {
                        ...msg,
                        _uiMedia: nodeState
                    }
                    // Keep payload clean for the browser when binary Buffer was provided
                    if (Buffer.isBuffer(outMsg.payload) || outMsg.payload instanceof Uint8Array) {
                        outMsg.payload = nodeState
                    }
                    return outMsg
                }

                return msg
            },
            onInput: function (msg, send) {
                if (msg && msg._uiMedia && base?.stores?.data) {
                    base.stores.data.save(base, node, {
                        payload: msg._uiMedia,
                        _uiMedia: msg._uiMedia,
                        topic: msg.topic || ''
                    })
                }
                if (config.passthru && send) {
                    send(msg)
                }
            },
            onSocket: {
                'ui-media:slide': function (_conn, id, payload) {
                    if (id !== node.id) return
                    const idx = Number(payload?.index)
                    if (!Number.isInteger(idx) || idx < 0 || idx >= nodeState.items.length) return
                    nodeState = {
                        ...nodeState,
                        activeIndex: idx
                    }
                    if (base?.stores?.data) {
                        base.stores.data.save(base, node, {
                            payload: nodeState,
                            _uiMedia: nodeState
                        })
                    }
                    if (base?.emit) {
                        base.emit('widget-sync:' + node.id, {
                            payload: { activeIndex: idx }
                        }, node)
                    }
                }
            }
        }

        group.register(node, config, evts)
    }

    RED.nodes.registerType('ui-media', UIMediaNode)
}
