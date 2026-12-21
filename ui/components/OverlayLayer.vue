<template>
    <div
        ref="overlayRoot"
        class="ui-media-overlay-layer"
        :class="{ 'is-drawing': drawMode }"
        :style="layerStyle"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointerleave="onPointerLeave"
    >
        <svg
            v-if="naturalWidth > 0 && naturalHeight > 0"
            class="ui-media-overlay-svg"
            :viewBox="`0 0 ${naturalWidth} ${naturalHeight}`"
            preserveAspectRatio="none"
        >
            <g
                v-for="(item, idx) in renderedOverlays"
                :key="item.id || idx"
                class="ui-media-overlay-item"
                :class="{ 'is-hovered': hoveredId === item.id }"
                @mouseenter="onHoverEnter(item, $event)"
                @mousemove="onHoverMove($event)"
                @mouseleave="onHoverLeave"
                @click.stop="onOverlayClick(item, idx)"
            >
                <!-- Bounding Box -->
                <template v-if="item.type === 'bbox'">
                    <rect
                        :x="item._px.x"
                        :y="item._px.y"
                        :width="item._px.width"
                        :height="item._px.height"
                        :fill="item.color"
                        :fill-opacity="hoveredId === item.id ? Math.min(0.35, item.fillOpacity + 0.15) : item.fillOpacity"
                        :stroke="item.color"
                        :stroke-width="scaledStroke(item.strokeWidth)"
                        :stroke-dasharray="item.dashed ? `${scaledStroke(6)} ${scaledStroke(4)}` : undefined"
                        vector-effect="non-scaling-stroke"
                    />
                    <!-- Corner accent ticks -->
                    <path
                        :d="cornerTicksPath(item._px)"
                        fill="none"
                        :stroke="item.color"
                        :stroke-width="scaledStroke(item.strokeWidth + 1.2)"
                        stroke-linecap="square"
                        vector-effect="non-scaling-stroke"
                    />
                    <!-- Label pill -->
                    <g v-if="formatLabel(item)" :transform="`translate(${item._px.x}, ${labelY(item._px.y)})`">
                        <rect
                            x="0"
                            :y="-labelHeight"
                            :width="estimateLabelWidth(formatLabel(item))"
                            :height="labelHeight"
                            :rx="scaledUnit(3)"
                            :fill="item.color"
                        />
                        <text
                            :x="scaledUnit(6)"
                            :y="-scaledUnit(5)"
                            fill="#0f172a"
                            :font-size="labelFontSize"
                            font-weight="700"
                            font-family="system-ui, -apple-system, sans-serif"
                        >
                            {{ formatLabel(item) }}
                        </text>
                    </g>
                </template>

                <!-- Polygon -->
                <template v-else-if="item.type === 'polygon'">
                    <polygon
                        :points="item._px.pointsAttr"
                        :fill="item.color"
                        :fill-opacity="hoveredId === item.id ? Math.min(0.45, item.fillOpacity + 0.15) : item.fillOpacity"
                        :stroke="item.color"
                        :stroke-width="scaledStroke(item.strokeWidth)"
                        :stroke-dasharray="item.dashed ? `${scaledStroke(6)} ${scaledStroke(4)}` : undefined"
                        vector-effect="non-scaling-stroke"
                    />
                    <g v-if="formatLabel(item) && item._px.points.length" :transform="`translate(${item._px.points[0].x}, ${labelY(item._px.points[0].y)})`">
                        <rect
                            x="0"
                            :y="-labelHeight"
                            :width="estimateLabelWidth(formatLabel(item))"
                            :height="labelHeight"
                            :rx="scaledUnit(3)"
                            :fill="item.color"
                        />
                        <text
                            :x="scaledUnit(6)"
                            :y="-scaledUnit(5)"
                            fill="#0f172a"
                            :font-size="labelFontSize"
                            font-weight="700"
                            font-family="system-ui, -apple-system, sans-serif"
                        >
                            {{ formatLabel(item) }}
                        </text>
                    </g>
                </template>

                <!-- Polyline -->
                <template v-else-if="item.type === 'polyline'">
                    <polyline
                        :points="item._px.pointsAttr"
                        fill="none"
                        :stroke="item.color"
                        :stroke-width="scaledStroke(item.strokeWidth)"
                        :stroke-dasharray="item.dashed ? `${scaledStroke(6)} ${scaledStroke(4)}` : undefined"
                        vector-effect="non-scaling-stroke"
                    />
                </template>

                <!-- Circle -->
                <template v-else-if="item.type === 'circle'">
                    <circle
                        :cx="item._px.cx"
                        :cy="item._px.cy"
                        :r="item._px.r"
                        :fill="item.color"
                        :fill-opacity="item.fillOpacity"
                        :stroke="item.color"
                        :stroke-width="scaledStroke(item.strokeWidth)"
                        vector-effect="non-scaling-stroke"
                    />
                    <text
                        v-if="formatLabel(item)"
                        :x="item._px.cx"
                        :y="item._px.cy - item._px.r - scaledUnit(6)"
                        text-anchor="middle"
                        :fill="item.color"
                        :font-size="labelFontSize"
                        font-weight="700"
                        class="ui-media-svg-halo-text"
                    >
                        {{ formatLabel(item) }}
                    </text>
                </template>

                <!-- Point -->
                <template v-else-if="item.type === 'point'">
                    <circle
                        :cx="item._px.x"
                        :cy="item._px.y"
                        :r="scaledUnit(item.radius || 5)"
                        :fill="item.color"
                        stroke="#ffffff"
                        :stroke-width="scaledStroke(1.5)"
                        vector-effect="non-scaling-stroke"
                    />
                    <text
                        v-if="formatLabel(item)"
                        :x="item._px.x + scaledUnit(8)"
                        :y="item._px.y + scaledUnit(4)"
                        :fill="item.color"
                        :font-size="labelFontSize"
                        font-weight="700"
                        class="ui-media-svg-halo-text"
                    >
                        {{ formatLabel(item) }}
                    </text>
                </template>

                <!-- Text -->
                <template v-else-if="item.type === 'text'">
                    <text
                        :x="item._px.x"
                        :y="item._px.y"
                        :fill="item.color"
                        :font-size="scaledUnit(item.fontSize || 14)"
                        font-weight="700"
                        class="ui-media-svg-halo-text"
                    >
                        {{ item.text }}
                    </text>
                </template>
            </g>

            <!-- Active ROI draft box -->
            <rect
                v-if="draftRect"
                :x="draftRect.x * naturalWidth"
                :y="draftRect.y * naturalHeight"
                :width="draftRect.width * naturalWidth"
                :height="draftRect.height * naturalHeight"
                fill="#38bdf8"
                fill-opacity="0.18"
                stroke="#38bdf8"
                stroke-width="2"
                stroke-dasharray="6 4"
                vector-effect="non-scaling-stroke"
            />
        </svg>

        <!-- Floating tooltip on overlay hover -->
        <div
            v-if="hoveredOverlay && !drawMode"
            class="ui-media-overlay-tooltip"
            :style="tooltipStyle"
        >
            <div class="ui-media-tooltip-head">
                <span class="ui-media-tooltip-dot" :style="{ backgroundColor: hoveredOverlay.color }" />
                <span>{{ hoveredOverlay.label || hoveredOverlay.type }}</span>
                <span v-if="hoveredOverlay.confidence !== undefined" class="ui-media-tooltip-score">
                    {{ Math.round(hoveredOverlay.confidence * 100) }}%
                </span>
            </div>
            <div v-if="hoveredMetaEntries.length" class="ui-media-tooltip-meta">
                <div v-for="[k, v] in hoveredMetaEntries" :key="k">
                    <strong>{{ k }}:</strong> {{ v }}
                </div>
            </div>
        </div>
    </div>
</template>

<script>
import { clampNormalizedBbox, clientPointToImageCoords, toImagePixels } from '../utils/overlay-geometry.js'

export default {
    name: 'OverlayLayer',
    props: {
        overlays: { type: Array, default: () => [] },
        renderedRect: { type: Object, required: true },
        naturalWidth: { type: Number, default: 0 },
        naturalHeight: { type: Number, default: 0 },
        coordinateSpace: { type: String, default: 'auto' },
        minConfidence: { type: Number, default: 0 },
        drawMode: { type: Boolean, default: false },
        visible: { type: Boolean, default: true }
    },
    emits: ['overlay-click', 'roi-drawn'],
    data () {
        return {
            hoveredId: null,
            hoveredOverlay: null,
            tooltipPos: { x: 0, y: 0 },
            dragStart: null,
            draftRect: null
        }
    },
    computed: {
        layerStyle () {
            const r = this.renderedRect || { x: 0, y: 0, width: 0, height: 0 }
            return {
                left: `${r.x}px`,
                top: `${r.y}px`,
                width: `${r.width}px`,
                height: `${r.height}px`,
                display: (this.visible || this.drawMode) ? 'block' : 'none'
            }
        },
        pixelScale () {
            const w = this.renderedRect?.width || 1
            if (!this.naturalWidth || !w) return 1
            return this.naturalWidth / w
        },
        labelFontSize () {
            return this.scaledUnit(11.5)
        },
        labelHeight () {
            return this.scaledUnit(18)
        },
        renderedOverlays () {
            if (!this.visible || !this.naturalWidth || !this.naturalHeight) {
                return []
            }
            const minConf = Number(this.minConfidence) || 0
            return this.overlays
                .filter(ov => ov && ov.visible !== false && (ov.confidence === undefined || ov.confidence >= minConf))
                .map(ov => toImagePixels(ov, this.naturalWidth, this.naturalHeight, this.coordinateSpace))
        },
        hoveredMetaEntries () {
            if (!this.hoveredOverlay?.metadata) return []
            return Object.entries(this.hoveredOverlay.metadata).slice(0, 5)
        },
        tooltipStyle () {
            return {
                left: `${this.tooltipPos.x + 12}px`,
                top: `${this.tooltipPos.y + 12}px`
            }
        }
    },
    methods: {
        scaledUnit (px) {
            return Number((px * this.pixelScale).toFixed(2))
        },
        scaledStroke (px) {
            // Non-scaling-stroke uses CSS pixels directly
            return px || 2
        },
        formatLabel (item) {
            const parts = []
            if (item.label) parts.push(item.label)
            if (item.confidence !== undefined) parts.push(`${Math.round(item.confidence * 100)}%`)
            return parts.join(' ')
        },
        estimateLabelWidth (text) {
            return this.scaledUnit(Math.max(32, text.length * 7.6 + 16))
        },
        labelY (topY) {
            const h = this.labelHeight
            return topY < h + 2 ? topY + h : topY
        },
        cornerTicksPath (px) {
            const len = Math.min(this.scaledUnit(14), px.width * 0.28, px.height * 0.28)
            const x1 = px.x
            const y1 = px.y
            const x2 = px.x + px.width
            const y2 = px.y + px.height
            return [
                `M ${x1} ${y1 + len} L ${x1} ${y1} L ${x1 + len} ${y1}`,
                `M ${x2 - len} ${y1} L ${x2} ${y1} L ${x2} ${y1 + len}`,
                `M ${x1} ${y2 - len} L ${x1} ${y2} L ${x1 + len} ${y2}`,
                `M ${x2 - len} ${y2} L ${x2} ${y2} L ${x2} ${y2 - len}`
            ].join(' ')
        },
        onHoverEnter (item, event) {
            this.hoveredId = item.id
            this.hoveredOverlay = item
            this.updateTooltipPos(event)
        },
        onHoverMove (event) {
            if (this.hoveredOverlay) {
                this.updateTooltipPos(event)
            }
        },
        onHoverLeave () {
            this.hoveredId = null
            this.hoveredOverlay = null
        },
        updateTooltipPos (event) {
            const root = this.$refs.overlayRoot
            if (!root) return
            const rect = root.getBoundingClientRect()
            this.tooltipPos = {
                x: Math.min(rect.width - 140, Math.max(4, event.clientX - rect.left)),
                y: Math.min(rect.height - 48, Math.max(4, event.clientY - rect.top))
            }
        },
        onOverlayClick (item, index) {
            if (this.drawMode) return
            const { _px, ...clean } = item
            this.$emit('overlay-click', { overlay: clean, index })
        },
        onPointerDown (event) {
            if (!this.drawMode || event.button !== 0) return
            const root = this.$refs.overlayRoot
            if (!root) return
            event.stopPropagation()
            event.preventDefault()
            root.setPointerCapture?.(event.pointerId)
            const rect = root.getBoundingClientRect()
            const pt = clientPointToImageCoords(event.clientX, event.clientY, rect, this.naturalWidth, this.naturalHeight)
            this.dragStart = { x: pt.x, y: pt.y }
            this.draftRect = { x: pt.x, y: pt.y, width: 0, height: 0 }
        },
        onPointerMove (event) {
            if (!this.drawMode || !this.dragStart) return
            const root = this.$refs.overlayRoot
            if (!root) return
            const rect = root.getBoundingClientRect()
            const pt = clientPointToImageCoords(event.clientX, event.clientY, rect, this.naturalWidth, this.naturalHeight)
            this.draftRect = clampNormalizedBbox(this.dragStart.x, this.dragStart.y, pt.x, pt.y)
        },
        onPointerUp (event) {
            if (!this.drawMode || !this.dragStart) return
            const root = this.$refs.overlayRoot
            if (root) {
                root.releasePointerCapture?.(event.pointerId)
            }
            const rect = this.draftRect
            this.dragStart = null
            this.draftRect = null
            if (rect && rect.width >= 0.01 && rect.height >= 0.01) {
                const pixelBbox = {
                    x: Math.round(rect.x * this.naturalWidth),
                    y: Math.round(rect.y * this.naturalHeight),
                    width: Math.round(rect.width * this.naturalWidth),
                    height: Math.round(rect.height * this.naturalHeight)
                }
                this.$emit('roi-drawn', {
                    bbox: rect,
                    pixelBbox,
                    normalized: true
                })
            }
        },
        onPointerLeave () {
            this.onHoverLeave()
        }
    }
}
</script>
