<template>
    <div
        ref="container"
        class="ui-media-viewport"
        :class="{
            'is-zoomed': zoom > 1.01,
            'is-panning': isPanning,
            'is-lightbox': isLightbox,
            'always-toolbar': alwaysShowToolbar
        }"
        @wheel="onWheel"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @dblclick="onDoubleClick"
        @click="onViewportClick"
    >
        <!-- Unified Media + Overlay Transform Stage -->
        <div class="ui-media-stage" :style="stageStyle">
            <!-- Image or MJPEG -->
            <template v-if="item && (item.mediaType === 'image' || item.mediaType === 'mjpeg')">
                <canvas
                    v-if="item.mediaType === 'mjpeg' && mjpegPaused && hasFrozenFrame"
                    ref="freezeCanvas"
                    class="ui-media-element"
                    :style="{ objectFit: fit }"
                />
                <img
                    v-show="!(item.mediaType === 'mjpeg' && mjpegPaused && hasFrozenFrame)"
                    ref="mediaEl"
                    :src="activeSrc"
                    :alt="item.alt || item.title || 'Media'"
                    class="ui-media-element"
                    :style="{ objectFit: fit }"
                    draggable="false"
                    @load="onImageLoad"
                    @error="onMediaError"
                >
            </template>

            <!-- Video -->
            <video
                v-else-if="item && item.mediaType === 'video'"
                ref="mediaEl"
                :src="activeSrc"
                class="ui-media-element"
                :style="{ objectFit: fit }"
                :controls="videoControls"
                :autoplay="videoAutoplay"
                :muted="videoMuted"
                :loop="videoLoop"
                playsinline
                @loadedmetadata="onVideoLoaded"
                @error="onMediaError"
                @play="$emit('video-event', { event: 'play', item })"
                @pause="$emit('video-event', { event: 'pause', item })"
                @ended="$emit('video-event', { event: 'ended', item })"
            />

            <!-- Aligned CV Overlay Layer -->
            <OverlayLayer
                v-if="item && (item.mediaType === 'image' || item.mediaType === 'mjpeg') && (overlayCount > 0 || drawMode)"
                :overlays="item.overlays || []"
                :renderedRect="renderedRect"
                :naturalWidth="naturalWidth"
                :naturalHeight="naturalHeight"
                :coordinateSpace="coordinateSpace"
                :minConfidence="minConfidence"
                :drawMode="drawMode"
                :visible="showOverlaysLocal"
                @overlay-click="$emit('overlay-click', $event)"
                @roi-drawn="onRoiDrawn"
            />
        </div>

        <!-- MJPEG Live / Paused Badge -->
        <div v-if="item && item.mediaType === 'mjpeg'" class="ui-media-live-badge" :class="{ 'is-paused': mjpegPaused }">
            <span class="ui-media-live-dot" />
            <span>{{ mjpegPaused ? 'PAUSED' : 'LIVE' }}</span>
        </div>

        <!-- Error overlay -->
        <div v-if="hasError" class="ui-media-error-state">
            <svg viewBox="0 0 24 24" class="ui-media-state-icon" fill="none" stroke="currentColor" stroke-width="1.8">
                <circle cx="12" cy="12" r="9" />
                <line x1="12" y1="8" x2="12" y2="13" />
                <circle cx="12" cy="16.5" r="0.6" fill="currentColor" />
            </svg>
            <div class="ui-media-error-text">{{ errorMessage }}</div>
            <button type="button" class="ui-media-pill-btn" @click.stop="retryLoad">Retry</button>
        </div>

        <!-- Floating Toolbar -->
        <div v-if="showToolbar && item" class="ui-media-toolbar" @click.stop @pointerdown.stop>
            <template v-if="enableZoom && item.mediaType !== 'video'">
                <button type="button" class="ui-media-tool-btn" title="Zoom out (-)" @click="zoomBy(1 / 1.25)">
                    <svg viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12" /></svg>
                </button>
                <button type="button" class="ui-media-tool-btn ui-media-zoom-readout" title="Reset zoom (0)" @click="resetView">
                    {{ Math.round(zoom * 100) }}%
                </button>
                <button type="button" class="ui-media-tool-btn" title="Zoom in (+)" @click="zoomBy(1.25)">
                    <svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
                </button>
            </template>

            <button
                v-if="overlayCount > 0 && item.mediaType !== 'video'"
                type="button"
                class="ui-media-tool-btn"
                :class="{ 'is-active': showOverlaysLocal }"
                :title="showOverlaysLocal ? 'Hide overlays' : 'Show overlays'"
                @click="showOverlaysLocal = !showOverlaysLocal"
            >
                <svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="4 2" /><circle cx="12" cy="12" r="2.5" /></svg>
                <span class="ui-media-badge-count">{{ overlayCount }}</span>
            </button>

            <button
                v-if="allowDrawRoi && item.mediaType !== 'video'"
                type="button"
                class="ui-media-tool-btn"
                :class="{ 'is-active': drawMode }"
                :title="drawMode ? 'Exit ROI draw mode' : 'Draw ROI box'"
                @click="drawMode = !drawMode"
            >
                <svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
            </button>

            <button
                v-if="item.mediaType === 'mjpeg'"
                type="button"
                class="ui-media-tool-btn"
                :title="mjpegPaused ? 'Resume stream' : 'Pause stream'"
                @click="toggleMjpegPause"
            >
                <svg v-if="mjpegPaused" viewBox="0 0 24 24"><polygon points="6,4 20,12 6,20" fill="currentColor" stroke="none" /></svg>
                <svg v-else viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" fill="currentColor" stroke="none" /><rect x="14" y="5" width="4" height="14" fill="currentColor" stroke="none" /></svg>
            </button>

            <button
                v-if="item.mediaType === 'image' && !isDataUri"
                type="button"
                class="ui-media-tool-btn"
                title="Refresh image"
                @click="retryLoad"
            >
                <svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><polyline points="21 3 21 9 15 9" /></svg>
            </button>

            <button
                v-if="item.mediaType !== 'video'"
                type="button"
                class="ui-media-tool-btn"
                title="Download"
                @click="downloadCurrent"
            >
                <svg viewBox="0 0 24 24"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
            </button>

            <button
                v-if="enableLightbox && !isLightbox"
                type="button"
                class="ui-media-tool-btn"
                title="Fullscreen lightbox"
                @click="$emit('open-lightbox')"
            >
                <svg viewBox="0 0 24 24"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
            </button>

            <button
                v-if="isLightbox"
                type="button"
                class="ui-media-tool-btn"
                title="Close (Esc)"
                @click="$emit('close-lightbox')"
            >
                <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
            </button>
        </div>
    </div>
</template>

<script>
import { clientPointToImageCoords, computeRenderedRect } from '../utils/overlay-geometry.js'

import OverlayLayer from './OverlayLayer.vue'

export default {
    name: 'MediaViewport',
    components: {
        OverlayLayer
    },
    props: {
        item: { type: Object, default: null },
        fit: { type: String, default: 'contain' },
        enableZoom: { type: Boolean, default: true },
        enableLightbox: { type: Boolean, default: true },
        showToolbar: { type: Boolean, default: true },
        alwaysShowToolbar: { type: Boolean, default: false },
        showOverlays: { type: Boolean, default: true },
        coordinateSpace: { type: String, default: 'auto' },
        minConfidence: { type: Number, default: 0 },
        allowDrawRoi: { type: Boolean, default: false },
        mjpegReconnectMs: { type: Number, default: 3000 },
        videoControls: { type: Boolean, default: true },
        videoAutoplay: { type: Boolean, default: false },
        videoMuted: { type: Boolean, default: true },
        videoLoop: { type: Boolean, default: false },
        refreshToken: { type: Number, default: 0 },
        isLightbox: { type: Boolean, default: false }
    },
    emits: [
        'media-click',
        'overlay-click',
        'roi-drawn',
        'media-load',
        'media-error',
        'video-event',
        'open-lightbox',
        'close-lightbox'
    ],
    data () {
        return {
            zoom: 1,
            panX: 0,
            panY: 0,
            isPanning: false,
            panStartX: 0,
            panStartY: 0,
            panMoved: false,
            activePointers: new Map(),
            pinchStartDist: 0,
            pinchStartZoom: 1,
            containerWidth: 0,
            containerHeight: 0,
            naturalWidth: 0,
            naturalHeight: 0,
            hasError: false,
            errorMessage: 'Failed to load media',
            showOverlaysLocal: this.showOverlays,
            drawMode: false,
            mjpegPaused: false,
            hasFrozenFrame: false,
            retryNonce: 0,
            reconnectTimer: null,
            resizeObserver: null
        }
    },
    computed: {
        isDataUri () {
            return Boolean(this.item?.src && this.item.src.startsWith('data:'))
        },
        activeSrc () {
            if (!this.item?.src) return ''
            if (this.item.mediaType === 'mjpeg' && this.mjpegPaused) {
                return ''
            }
            if (this.isDataUri || this.item.mediaType === 'video') {
                return this.item.src
            }
            if (this.retryNonce === 0 && this.refreshToken === 0) {
                return this.item.src
            }
            const sep = this.item.src.includes('?') ? '&' : '?'
            return `${this.item.src}${sep}_r=${this.refreshToken}-${this.retryNonce}`
        },
        overlayCount () {
            return Array.isArray(this.item?.overlays) ? this.item.overlays.length : 0
        },
        renderedRect () {
            return computeRenderedRect(
                this.containerWidth,
                this.containerHeight,
                this.naturalWidth,
                this.naturalHeight,
                this.fit
            )
        },
        stageStyle () {
            return {
                transform: `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`
            }
        }
    },
    watch: {
        showOverlays (val) {
            this.showOverlaysLocal = val
        },
        'item.id' () {
            this.hasError = false
            this.mjpegPaused = false
            this.hasFrozenFrame = false
            this.resetView()
        },
        'item.src' () {
            this.hasError = false
            this.clearReconnectTimer()
        },
        refreshToken () {
            this.hasError = false
        }
    },
    mounted () {
        this.measureContainer()
        if (typeof ResizeObserver !== 'undefined' && this.$refs.container) {
            this.resizeObserver = new ResizeObserver(() => this.measureContainer())
            this.resizeObserver.observe(this.$refs.container)
        }
    },
    beforeUnmount () {
        this.clearReconnectTimer()
        if (this.resizeObserver) {
            this.resizeObserver.disconnect()
            this.resizeObserver = null
        }
        // Release active MJPEG HTTP stream connection cleanly
        const el = this.$refs.mediaEl
        if (el && this.item?.mediaType === 'mjpeg') {
            el.src = ''
        }
    },
    methods: {
        measureContainer () {
            const el = this.$refs.container
            if (!el) return
            this.containerWidth = el.clientWidth
            this.containerHeight = el.clientHeight
        },
        onImageLoad (event) {
            const img = event.target
            this.naturalWidth = img.naturalWidth || 0
            this.naturalHeight = img.naturalHeight || 0
            this.hasError = false
            this.clearReconnectTimer()
            this.measureContainer()
            this.$emit('media-load', {
                id: this.item?.id,
                mediaType: this.item?.mediaType,
                naturalWidth: this.naturalWidth,
                naturalHeight: this.naturalHeight
            })
        },
        onVideoLoaded (event) {
            const video = event.target
            this.naturalWidth = video.videoWidth || 0
            this.naturalHeight = video.videoHeight || 0
            this.hasError = false
            this.measureContainer()
            this.$emit('media-load', {
                id: this.item?.id,
                mediaType: 'video',
                naturalWidth: this.naturalWidth,
                naturalHeight: this.naturalHeight,
                duration: video.duration
            })
        },
        onMediaError () {
            this.hasError = true
            this.errorMessage = this.item?.mediaType === 'mjpeg'
                ? 'MJPEG stream disconnected'
                : 'Failed to load media'
            this.$emit('media-error', {
                id: this.item?.id,
                mediaType: this.item?.mediaType,
                src: this.item?.src
            })
            if (this.item?.mediaType === 'mjpeg' && this.mjpegReconnectMs > 0 && !this.mjpegPaused) {
                this.clearReconnectTimer()
                this.reconnectTimer = setTimeout(() => {
                    this.retryNonce += 1
                }, this.mjpegReconnectMs)
            }
        },
        clearReconnectTimer () {
            if (this.reconnectTimer) {
                clearTimeout(this.reconnectTimer)
                this.reconnectTimer = null
            }
        },
        retryLoad () {
            this.hasError = false
            this.mjpegPaused = false
            this.retryNonce += 1
        },
        resetView () {
            this.zoom = 1
            this.panX = 0
            this.panY = 0
        },
        zoomBy (factor, focalClientX, focalClientY) {
            if (!this.enableZoom || this.item?.mediaType === 'video') return
            const nextZoom = Math.max(1, Math.min(8, this.zoom * factor))
            if (Math.abs(nextZoom - this.zoom) < 0.001) return

            const container = this.$refs.container
            if (container && focalClientX !== undefined && focalClientY !== undefined) {
                const rect = container.getBoundingClientRect()
                const cx = focalClientX - rect.left - rect.width / 2
                const cy = focalClientY - rect.top - rect.height / 2
                const ratio = nextZoom / this.zoom
                this.panX = cx - (cx - this.panX) * ratio
                this.panY = cy - (cy - this.panY) * ratio
            }

            this.zoom = nextZoom
            if (this.zoom <= 1.01) {
                this.resetView()
            } else {
                this.clampPan()
            }
        },
        clampPan () {
            const maxX = Math.max(0, (this.containerWidth * (this.zoom - 1)) / 2 + 80)
            const maxY = Math.max(0, (this.containerHeight * (this.zoom - 1)) / 2 + 80)
            this.panX = Math.max(-maxX, Math.min(maxX, this.panX))
            this.panY = Math.max(-maxY, Math.min(maxY, this.panY))
        },
        onWheel (event) {
            if (!this.enableZoom || !this.item || this.item.mediaType === 'video') return
            event.preventDefault()
            const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15
            this.zoomBy(factor, event.clientX, event.clientY)
        },
        onDoubleClick (event) {
            if (!this.enableZoom || !this.item || this.item.mediaType === 'video' || this.drawMode) return
            if (this.zoom > 1.05) {
                this.resetView()
            } else {
                this.zoomBy(2.5, event.clientX, event.clientY)
            }
        },
        onPointerDown (event) {
            if (this.drawMode || !this.enableZoom || !this.item || this.item.mediaType === 'video') return
            this.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
            if (this.activePointers.size === 2) {
                const [a, b] = Array.from(this.activePointers.values())
                this.pinchStartDist = Math.hypot(b.x - a.x, b.y - a.y)
                this.pinchStartZoom = this.zoom
                this.isPanning = false
                return
            }
            if (this.zoom > 1.01 && event.button === 0) {
                this.isPanning = true
                this.panMoved = false
                this.panStartX = event.clientX - this.panX
                this.panStartY = event.clientY - this.panY
                this.$refs.container?.setPointerCapture?.(event.pointerId)
            }
        },
        onPointerMove (event) {
            if (this.activePointers.has(event.pointerId)) {
                this.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
            }
            if (this.activePointers.size === 2 && this.pinchStartDist > 10) {
                const [a, b] = Array.from(this.activePointers.values())
                const dist = Math.hypot(b.x - a.x, b.y - a.y)
                const nextZoom = Math.max(1, Math.min(8, this.pinchStartZoom * (dist / this.pinchStartDist)))
                this.zoom = nextZoom
                this.clampPan()
                return
            }
            if (!this.isPanning) return
            const nextX = event.clientX - this.panStartX
            const nextY = event.clientY - this.panStartY
            if (Math.hypot(nextX - this.panX, nextY - this.panY) > 2) {
                this.panMoved = true
            }
            this.panX = nextX
            this.panY = nextY
            this.clampPan()
        },
        onPointerUp (event) {
            this.activePointers.delete(event.pointerId)
            if (this.activePointers.size < 2) {
                this.pinchStartDist = 0
            }
            if (this.isPanning) {
                this.isPanning = false
                this.$refs.container?.releasePointerCapture?.(event.pointerId)
            }
        },
        onViewportClick (event) {
            if (this.drawMode || this.panMoved || !this.item || this.item.mediaType === 'video') {
                this.panMoved = false
                return
            }
            const container = this.$refs.container
            if (!container) return
            const containerRect = container.getBoundingClientRect()
            // Convert renderedRect into transformed viewport coordinates
            const r = this.renderedRect
            const cx = containerRect.width / 2
            const cy = containerRect.height / 2
            const left = containerRect.left + cx + (r.x - cx) * this.zoom + this.panX
            const top = containerRect.top + cy + (r.y - cy) * this.zoom + this.panY
            const width = r.width * this.zoom
            const height = r.height * this.zoom

            const coords = clientPointToImageCoords(
                event.clientX,
                event.clientY,
                { left, top, width, height },
                this.naturalWidth,
                this.naturalHeight
            )
            this.$emit('media-click', coords)
        },
        onRoiDrawn (roi) {
            this.drawMode = false
            this.$emit('roi-drawn', roi)
        },
        toggleMjpegPause () {
            if (!this.mjpegPaused) {
                // Capture current frame into canvas before disconnecting stream
                const img = this.$refs.mediaEl
                if (img && img.naturalWidth > 0) {
                    this.mjpegPaused = true
                    this.hasFrozenFrame = true
                    this.$nextTick(() => {
                        const canvas = this.$refs.freezeCanvas
                        if (canvas) {
                            canvas.width = img.naturalWidth
                            canvas.height = img.naturalHeight
                            const ctx = canvas.getContext('2d')
                            try {
                                ctx.drawImage(img, 0, 0)
                            } catch {
                                this.hasFrozenFrame = false
                            }
                        }
                    })
                } else {
                    this.mjpegPaused = true
                }
                this.clearReconnectTimer()
            } else {
                this.mjpegPaused = false
                this.hasFrozenFrame = false
                this.retryNonce += 1
            }
        },
        downloadCurrent () {
            if (!this.item?.src) return
            const link = document.createElement('a')
            if (this.item.mediaType === 'mjpeg' && this.mjpegPaused && this.$refs.freezeCanvas) {
                try {
                    link.href = this.$refs.freezeCanvas.toDataURL('image/png')
                } catch {
                    link.href = this.item.src
                }
            } else {
                link.href = this.item.src
            }
            const ext = (this.item.mimeType?.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('+xml', '')
            const baseName = (this.item.title || this.item.id || 'media').replace(/[^a-zA-Z0-9._-]+/g, '_')
            link.download = baseName.includes('.') ? baseName : `${baseName}.${ext}`
            link.target = '_blank'
            document.body.appendChild(link)
            link.click()
            document.body.removeChild(link)
        }
    }
}
</script>
