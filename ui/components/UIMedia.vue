<template>
    <div
        class="ui-media-widget"
        :class="props.className"
        @mouseenter="isHovered = true"
        @mouseleave="isHovered = false"
    >
        <!-- Optional widget header label -->
        <div v-if="effectiveLabel" class="ui-media-header">
            <span class="ui-media-label">{{ effectiveLabel }}</span>
            <span v-if="items.length > 1" class="ui-media-counter">{{ activeIndex + 1 }} / {{ items.length }}</span>
        </div>

        <!-- Main viewer frame -->
        <div class="ui-media-frame" :style="frameStyle">
            <MediaViewport
                v-if="activeItem"
                ref="inlineViewport"
                :item="activeItem"
                :fit="effectiveFit"
                :enableZoom="effectiveEnableZoom"
                :enableLightbox="effectiveEnableLightbox"
                :showToolbar="effectiveShowToolbar"
                :alwaysShowToolbar="Boolean(props.alwaysShowToolbar)"
                :showOverlays="effectiveShowOverlays"
                :coordinateSpace="props.coordinateSpace || 'auto'"
                :minConfidence="effectiveMinConfidence"
                :allowDrawRoi="effectiveAllowDrawRoi"
                :mjpegReconnectMs="Number(props.mjpegReconnectMs ?? 3000)"
                :videoControls="effectiveControls"
                :videoAutoplay="effectiveAutoplay"
                :videoMuted="effectiveMuted"
                :videoLoop="effectiveLoop"
                :refreshToken="refreshToken"
                @media-click="onMediaClick"
                @overlay-click="onOverlayClick"
                @roi-drawn="onRoiDrawn"
                @media-load="onMediaLoad"
                @media-error="onMediaError"
                @video-event="onVideoEvent"
                @open-lightbox="openLightbox"
            />

            <!-- Empty placeholder -->
            <div v-else class="ui-media-placeholder">
                <svg viewBox="0 0 24 24" class="ui-media-state-icon" fill="none" stroke="currentColor" stroke-width="1.5">
                    <rect x="3" y="4" width="18" height="16" rx="2" />
                    <circle cx="8.5" cy="9.5" r="1.5" />
                    <path d="M21 15l-4.5-4.5a1.5 1.5 0 0 0-2.1 0L7 18" />
                </svg>
                <span>{{ effectivePlaceholder }}</span>
            </div>

            <!-- Gallery prev/next navigation arrows -->
            <template v-if="items.length > 1">
                <button
                    type="button"
                    class="ui-media-nav-btn ui-media-nav-prev"
                    title="Previous"
                    @click.stop="prevSlide"
                >
                    <svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6" /></svg>
                </button>
                <button
                    type="button"
                    class="ui-media-nav-btn ui-media-nav-next"
                    title="Next"
                    @click.stop="nextSlide"
                >
                    <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6" /></svg>
                </button>
                <div v-if="!effectiveLabel" class="ui-media-float-counter">
                    {{ activeIndex + 1 }} / {{ items.length }}
                </div>
            </template>

            <!-- Caption bar -->
            <div
                v-if="props.showCaption !== false && activeItem && (activeItem.title || activeItem.caption)"
                class="ui-media-caption"
            >
                <div v-if="activeItem.title" class="ui-media-caption-title">{{ activeItem.title }}</div>
                <div v-if="activeItem.caption" class="ui-media-caption-text">{{ activeItem.caption }}</div>
            </div>
        </div>

        <!-- Thumbnail Strip -->
        <div v-if="effectiveShowThumbnails && items.length > 1" class="ui-media-thumbs">
            <button
                v-for="(thumb, idx) in items"
                :key="thumb.id || idx"
                type="button"
                class="ui-media-thumb-btn"
                :class="{ 'is-active': idx === activeIndex }"
                :title="thumb.title || `Item ${idx + 1}`"
                @click="selectSlide(idx)"
            >
                <img
                    v-if="thumb.mediaType !== 'video'"
                    :src="thumb.src"
                    :alt="thumb.alt || thumb.title || `Slide ${idx + 1}`"
                    class="ui-media-thumb-img"
                >
                <div v-else class="ui-media-thumb-video">
                    <svg viewBox="0 0 24 24"><polygon points="6,4 20,12 6,20" fill="currentColor" /></svg>
                </div>
            </button>
        </div>

        <!-- Fullscreen Lightbox Modal -->
        <teleport to="body">
            <div
                v-if="lightboxOpen && activeItem"
                class="ui-media-lightbox-backdrop"
                role="dialog"
                aria-modal="true"
                @click.self="closeLightbox"
            >
                <div class="ui-media-lightbox-header">
                    <div class="ui-media-lightbox-title">
                        <span>{{ activeItem.title || effectiveLabel || 'Media Viewer' }}</span>
                        <span v-if="items.length > 1" class="ui-media-lightbox-counter">
                            {{ activeIndex + 1 }} / {{ items.length }}
                        </span>
                    </div>
                    <button type="button" class="ui-media-lightbox-close" title="Close (Esc)" @click="closeLightbox">
                        <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                    </button>
                </div>

                <div class="ui-media-lightbox-body">
                    <MediaViewport
                        ref="lightboxViewport"
                        :item="activeItem"
                        fit="contain"
                        :enableZoom="true"
                        :enableLightbox="false"
                        :showToolbar="true"
                        :alwaysShowToolbar="true"
                        :showOverlays="effectiveShowOverlays"
                        :coordinateSpace="props.coordinateSpace || 'auto'"
                        :minConfidence="effectiveMinConfidence"
                        :allowDrawRoi="effectiveAllowDrawRoi"
                        :mjpegReconnectMs="Number(props.mjpegReconnectMs ?? 3000)"
                        :videoControls="true"
                        :videoAutoplay="effectiveAutoplay"
                        :videoMuted="effectiveMuted"
                        :videoLoop="effectiveLoop"
                        :refreshToken="refreshToken"
                        :isLightbox="true"
                        @media-click="onMediaClick"
                        @overlay-click="onOverlayClick"
                        @roi-drawn="onRoiDrawn"
                        @close-lightbox="closeLightbox"
                    />

                    <template v-if="items.length > 1">
                        <button type="button" class="ui-media-nav-btn ui-media-nav-prev is-lightbox" @click="prevSlide">
                            <svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6" /></svg>
                        </button>
                        <button type="button" class="ui-media-nav-btn ui-media-nav-next is-lightbox" @click="nextSlide">
                            <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6" /></svg>
                        </button>
                    </template>
                </div>

                <div v-if="activeItem.caption || (activeItem.overlays && activeItem.overlays.length)" class="ui-media-lightbox-footer">
                    <span v-if="activeItem.caption" class="ui-media-lightbox-caption">{{ activeItem.caption }}</span>
                    <span v-if="activeItem.overlays && activeItem.overlays.length" class="ui-media-lightbox-chip">
                        {{ activeItem.overlays.length }} overlay{{ activeItem.overlays.length === 1 ? '' : 's' }}
                    </span>
                </div>
            </div>
        </teleport>
    </div>
</template>

<script>
import { mapState } from 'vuex'

import MediaViewport from './MediaViewport.vue'

export default {
    name: 'UIMedia',
    components: {
        MediaViewport
    },
    inject: ['$socket', '$dataTracker'],
    props: {
        id: { type: String, required: true },
        props: { type: Object, default: () => ({}) },
        state: { type: Object, default: () => ({ enabled: true, visible: true }) }
    },
    data () {
        return {
            items: [],
            activeIndex: 0,
            refreshToken: 0,
            lightboxOpen: false,
            isHovered: false,
            slideshowTimer: null
        }
    },
    computed: {
        ...mapState('data', ['messages']),
        activeItem () {
            if (!this.items.length) return null
            const idx = Math.max(0, Math.min(this.items.length - 1, this.activeIndex))
            return this.items[idx]
        },
        frameStyle () {
            const minH = Number(this.props.minHeight) || 260
            return {
                minHeight: `${minH}px`
            }
        },
        effectiveLabel () {
            return this.readProp('label', '')
        },
        effectiveFit () {
            return this.readProp('fit', 'contain')
        },
        effectivePlaceholder () {
            return this.readProp('placeholder', 'No media loaded')
        },
        effectiveEnableZoom () {
            return this.readProp('enableZoom', true) !== false
        },
        effectiveEnableLightbox () {
            return this.readProp('enableLightbox', true) !== false
        },
        effectiveShowToolbar () {
            return this.readProp('showToolbar', true) !== false
        },
        effectiveShowOverlays () {
            return this.readProp('showOverlays', true) !== false
        },
        effectiveShowThumbnails () {
            return this.readProp('showThumbnails', true) !== false
        },
        effectiveAllowDrawRoi () {
            return Boolean(this.readProp('allowDrawRoi', false))
        },
        effectiveMinConfidence () {
            return Number(this.readProp('minConfidence', 0)) || 0
        },
        effectiveControls () {
            return this.readProp('controls', true) !== false
        },
        effectiveAutoplay () {
            return Boolean(this.readProp('autoplay', false))
        },
        effectiveMuted () {
            return this.readProp('muted', true) !== false
        },
        effectiveLoop () {
            return Boolean(this.readProp('loop', false))
        },
        effectiveSlideshow () {
            return Boolean(this.readProp('slideshow', false))
        },
        effectiveSlideshowInterval () {
            return Math.max(500, Number(this.readProp('slideshowInterval', 5000)) || 5000)
        }
    },
    watch: {
        effectiveSlideshow () {
            this.syncSlideshowTimer()
        },
        effectiveSlideshowInterval () {
            this.syncSlideshowTimer()
        },
        'items.length' () {
            this.syncSlideshowTimer()
        },
        lightboxOpen (isOpen) {
            if (isOpen) {
                window.addEventListener('keydown', this.onKeyDown)
            } else {
                window.removeEventListener('keydown', this.onKeyDown)
            }
            this.syncSlideshowTimer()
        }
    },
    created () {
        this.$dataTracker(this.id, this.onInput, this.onLoad, this.onDynamicProperties, this.onSync)
    },
    mounted () {
        // Hydrate from Vuex if already populated (e.g. route navigation)
        const existing = this.messages && this.messages[this.id]
        if (existing) {
            this.applyServerState(existing)
        }
        this.syncSlideshowTimer()
    },
    beforeUnmount () {
        this.stopSlideshowTimer()
        window.removeEventListener('keydown', this.onKeyDown)
    },
    methods: {
        readProp (name, fallback) {
            if (typeof this.getProperty === 'function') {
                const val = this.getProperty(name)
                if (val !== undefined) return val
            }
            if (this.state && this.state[name] !== undefined) return this.state[name]
            if (this.props && this.props[name] !== undefined) return this.props[name]
            return fallback
        },
        applyServerState (msg) {
            if (!msg || typeof msg !== 'object') return
            const mediaState = msg._uiMedia || (msg.payload && Array.isArray(msg.payload.items) ? msg.payload : null)
            if (!mediaState || !Array.isArray(mediaState.items)) return

            this.items = mediaState.items
            if (Number.isInteger(mediaState.activeIndex)) {
                this.activeIndex = mediaState.items.length
                    ? Math.max(0, Math.min(mediaState.items.length - 1, mediaState.activeIndex))
                    : 0
            }
            if (Number.isInteger(mediaState.refreshToken)) {
                this.refreshToken = mediaState.refreshToken
            }
        },
        onInput (msg) {
            if (msg && msg._uiMedia) {
                this.applyServerState(msg)
                this.$store.commit('data/bind', { widgetId: this.id, msg })
            }
        },
        onLoad (msg) {
            if (msg) {
                this.applyServerState(msg)
                this.$store.commit('data/bind', { widgetId: this.id, msg })
            }
        },
        onSync (msg) {
            if (msg?.payload && Number.isInteger(msg.payload.activeIndex)) {
                const idx = msg.payload.activeIndex
                if (idx >= 0 && idx < this.items.length) {
                    this.activeIndex = idx
                }
            }
        },
        onDynamicProperties (msg) {
            const updates = msg?.ui_update
            if (!updates || typeof updates !== 'object') return
            if (typeof this.setDynamicProperties === 'function') {
                this.setDynamicProperties(updates)
            }
        },
        selectSlide (idx, notifyServer = true) {
            if (!this.items.length) return
            const bounded = Math.max(0, Math.min(this.items.length - 1, idx))
            if (bounded === this.activeIndex) return
            this.activeIndex = bounded
            if (notifyServer && this.$socket) {
                this.$socket.emit('ui-media:slide', this.id, { index: bounded })
            }
            if (this.props.emitSlideChange !== false) {
                this.emitAction('slide-change', {
                    index: bounded,
                    total: this.items.length,
                    id: this.activeItem?.id,
                    title: this.activeItem?.title
                })
            }
        },
        nextSlide () {
            if (this.items.length <= 1) return
            this.selectSlide((this.activeIndex + 1) % this.items.length)
        },
        prevSlide () {
            if (this.items.length <= 1) return
            this.selectSlide((this.activeIndex - 1 + this.items.length) % this.items.length)
        },
        openLightbox () {
            if (!this.effectiveEnableLightbox || !this.activeItem) return
            this.lightboxOpen = true
        },
        closeLightbox () {
            this.lightboxOpen = false
        },
        onKeyDown (event) {
            if (!this.lightboxOpen) return
            if (event.key === 'Escape') {
                this.closeLightbox()
            } else if (event.key === 'ArrowRight') {
                this.nextSlide()
            } else if (event.key === 'ArrowLeft') {
                this.prevSlide()
            } else if (event.key === '+' || event.key === '=') {
                this.$refs.lightboxViewport?.zoomBy(1.25)
            } else if (event.key === '-') {
                this.$refs.lightboxViewport?.zoomBy(1 / 1.25)
            } else if (event.key === '0') {
                this.$refs.lightboxViewport?.resetView()
            }
        },
        syncSlideshowTimer () {
            this.stopSlideshowTimer()
            if (this.effectiveSlideshow && this.items.length > 1 && !this.lightboxOpen) {
                this.slideshowTimer = setInterval(() => {
                    if (!this.isHovered && !this.lightboxOpen) {
                        this.nextSlide()
                    }
                }, this.effectiveSlideshowInterval)
            }
        },
        stopSlideshowTimer () {
            if (this.slideshowTimer) {
                clearInterval(this.slideshowTimer)
                this.slideshowTimer = null
            }
        },
        emitAction (eventName, detail) {
            if (!this.$socket) return
            this.$socket.emit('widget-action', this.id, {
                payload: {
                    event: eventName,
                    ...detail,
                    itemId: this.activeItem?.id,
                    index: this.activeIndex,
                    timestamp: Date.now()
                },
                topic: this.activeItem?.title || ''
            })
        },
        onMediaClick (coords) {
            if (this.props.emitClick === false) return
            this.emitAction('click', coords)
        },
        onOverlayClick ({ overlay, index }) {
            if (this.props.emitOverlayClick === false) return
            this.emitAction('overlay-click', { overlay, overlayIndex: index })
        },
        onRoiDrawn (roi) {
            this.emitAction('roi-drawn', roi)
        },
        onMediaLoad (info) {
            if (!this.props.emitLifecycle) return
            this.emitAction('media-load', info)
        },
        onMediaError (info) {
            if (!this.props.emitLifecycle) return
            this.emitAction('media-error', info)
        },
        onVideoEvent (info) {
            if (!this.props.emitLifecycle) return
            this.emitAction('video-event', { videoEvent: info.event })
        }
    }
}
</script>

<style>
@import "../stylesheets/ui-media.css";
</style>
