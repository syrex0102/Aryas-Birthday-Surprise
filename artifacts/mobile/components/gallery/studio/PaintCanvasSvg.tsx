import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle as SvgCircle,
  Defs,
  G,
  Line as SvgLine,
  LinearGradient as SvgLinearGradient,
  Mask,
  Path,
  Pattern,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import {
  CANVAS_BACKGROUNDS,
  type BrushStyle,
  type PaintDocumentData,
  type PaintShapeItem,
  type PaintStrokeItem,
  type StudioGuideSettings,
} from './studioTypes';
import {
  DEFAULT_GUIDE_SETTINGS,
  normalizeLegacyBrush,
  normalizePaintDocument,
  type SelectedStudioObject,
} from './studioEngine';

function buildHeartPath(x1: number, y1: number, x2: number, y2: number): string {
  const minX = Math.min(x1, x2);
  const minY = Math.min(y1, y2);
  const w = Math.max(12, Math.abs(x2 - x1));
  const h = Math.max(12, Math.abs(y2 - y1));
  const cx = minX + w * 0.5;
  const topY = minY + h * 0.3;
  return [
    `M${cx.toFixed(1)},${(minY + h).toFixed(1)}`,
    `C${minX.toFixed(1)},${(minY + h * 0.68).toFixed(1)} ${minX.toFixed(1)},${minY.toFixed(1)} ${cx.toFixed(1)},${topY.toFixed(1)}`,
    `C${(minX + w).toFixed(1)},${minY.toFixed(1)} ${(minX + w).toFixed(1)},${(minY + h * 0.68).toFixed(1)} ${cx.toFixed(1)},${(minY + h).toFixed(1)} Z`,
  ].join(' ');
}

function buildStarPath(x1: number, y1: number, x2: number, y2: number): string {
  const cx = (x1 + x2) * 0.5;
  const cy = (y1 + y2) * 0.5;
  const outer = Math.max(10, Math.min(Math.abs(x2 - x1), Math.abs(y2 - y1)) * 0.5);
  const inner = outer * 0.42;
  const pts: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
  }
  return `M${pts.join(' L')} Z`;
}

function buildArrowHeadPath(x1: number, y1: number, x2: number, y2: number, size: number): string {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const spread = Math.PI / 6;
  const len = Math.max(12, size * 2.8);
  const ax = x2 - len * Math.cos(angle - spread);
  const ay = y2 - len * Math.sin(angle - spread);
  const bx = x2 - len * Math.cos(angle + spread);
  const by = y2 - len * Math.sin(angle + spread);
  return `M${ax.toFixed(1)},${ay.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)} L${bx.toFixed(1)},${by.toFixed(1)}`;
}

function renderShapeNode(shape: PaintShapeItem, key: string, selected: boolean) {
  const strokeOpacity = shape.opacity ?? 1;
  const width = shape.width ?? 4;
  const cx = (shape.x1 + shape.x2) * 0.5;
  const cy = (shape.y1 + shape.y2) * 0.5;
  const transformAttr = shape.rotationDeg ? `rotate(${shape.rotationDeg} ${cx} ${cy})` : undefined;

  let inner: React.ReactNode = null;
  if (shape.shape === 'line') {
    inner = (
      <SvgLine
        x1={shape.x1}
        y1={shape.y1}
        x2={shape.x2}
        y2={shape.y2}
        stroke={shape.color}
        strokeWidth={width}
        strokeOpacity={strokeOpacity}
        strokeLinecap="round"
      />
    );
  } else if (shape.shape === 'arrow') {
    inner = (
      <G>
        <SvgLine
          x1={shape.x1}
          y1={shape.y1}
          x2={shape.x2}
          y2={shape.y2}
          stroke={shape.color}
          strokeWidth={width}
          strokeOpacity={strokeOpacity}
          strokeLinecap="round"
        />
        <Path
          d={buildArrowHeadPath(shape.x1, shape.y1, shape.x2, shape.y2, width)}
          stroke={shape.color}
          strokeWidth={width}
          strokeOpacity={strokeOpacity}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </G>
    );
  } else if (shape.shape === 'circle') {
    const r = Math.max(4, Math.hypot(shape.x2 - shape.x1, shape.y2 - shape.y1) * 0.5);
    inner = (
      <SvgCircle
        cx={cx}
        cy={cy}
        r={r}
        stroke={shape.color}
        strokeWidth={width}
        strokeOpacity={strokeOpacity}
        fill={shape.filled ? shape.color : 'none'}
        fillOpacity={shape.filled ? Math.min(0.45, strokeOpacity * 0.6) : 0}
      />
    );
  } else if (shape.shape === 'rect') {
    const rx = Math.min(shape.x1, shape.x2);
    const ry = Math.min(shape.y1, shape.y2);
    const rw = Math.max(6, Math.abs(shape.x2 - shape.x1));
    const rh = Math.max(6, Math.abs(shape.y2 - shape.y1));
    inner = (
      <Rect
        x={rx}
        y={ry}
        width={rw}
        height={rh}
        rx={8}
        stroke={shape.color}
        strokeWidth={width}
        strokeOpacity={strokeOpacity}
        fill={shape.filled ? shape.color : 'none'}
        fillOpacity={shape.filled ? Math.min(0.45, strokeOpacity * 0.6) : 0}
      />
    );
  } else if (shape.shape === 'star') {
    inner = (
      <Path
        d={buildStarPath(shape.x1, shape.y1, shape.x2, shape.y2)}
        stroke={shape.color}
        strokeWidth={width}
        strokeOpacity={strokeOpacity}
        strokeLinejoin="round"
        fill={shape.filled ? shape.color : 'none'}
        fillOpacity={shape.filled ? Math.min(0.5, strokeOpacity * 0.65) : 0}
      />
    );
  } else {
    inner = (
      <Path
        d={buildHeartPath(shape.x1, shape.y1, shape.x2, shape.y2)}
        stroke={shape.color}
        strokeWidth={width}
        strokeOpacity={strokeOpacity}
        strokeLinejoin="round"
        fill={shape.filled ? shape.color : 'none'}
        fillOpacity={shape.filled ? Math.min(0.5, strokeOpacity * 0.65) : 0}
      />
    );
  }

  return (
    <G key={key} transform={transformAttr}>
      {inner}
      {selected && (
        <Rect
          x={Math.min(shape.x1, shape.x2) - 8}
          y={Math.min(shape.y1, shape.y2) - 8}
          width={Math.max(24, Math.abs(shape.x2 - shape.x1) + 16)}
          height={Math.max(24, Math.abs(shape.y2 - shape.y1) + 16)}
          stroke="#5EEAD4"
          strokeWidth={2}
          strokeDasharray="6 4"
          fill="none"
        />
      )}
    </G>
  );
}

export function renderStrokeNode(
  s: PaintStrokeItem,
  key: string,
  canvasW: number,
  canvasH: number,
  selected: boolean,
  eraserColor: string,
  gradSuffix: string,
) {
  const width = typeof s.width === 'number' && Number.isFinite(s.width) ? s.width : 4;
  const opacity = typeof s.opacity === 'number' ? s.opacity : 1;
  const style: BrushStyle = normalizeLegacyBrush(s.style);
  const strokePaint = style === 'eraser' ? eraserColor : s.gradient?.enabled ? `url(#sg-${gradSuffix})` : s.color;

  const transformParts: string[] = [];
  if (s.translateX || s.translateY) {
    transformParts.push(`translate(${s.translateX ?? 0} ${s.translateY ?? 0})`);
  }
  if (s.rotationDeg) {
    transformParts.push(`rotate(${s.rotationDeg} ${canvasW * 0.5} ${canvasH * 0.5})`);
  }
  if (s.scale && s.scale !== 1) {
    transformParts.push(`scale(${s.scale})`);
  }
  if (s.flipX || s.flipY) {
    transformParts.push(
      `translate(${s.flipX ? canvasW : 0} ${s.flipY ? canvasH : 0}) scale(${s.flipX ? -1 : 1} ${s.flipY ? -1 : 1})`,
    );
  }
  const transformAttr = transformParts.length > 0 ? transformParts.join(' ') : undefined;

  let body: React.ReactNode;
  if ((style === 'airbrush' || style === 'spray') && Array.isArray(s.sprayDots) && s.sprayDots.length > 0) {
    body = (
      <G opacity={opacity}>
        {s.sprayDots.map((pt, di) => (
          <SvgCircle key={di} cx={pt.cx} cy={pt.cy} r={pt.r} fill={s.color} />
        ))}
      </G>
    );
  } else if (style === 'charcoal') {
    body = (
      <G opacity={opacity}>
        <Path
          d={s.d}
          stroke={strokePaint}
          strokeWidth={Math.max(1.5, width * 0.72)}
          strokeOpacity={0.78}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="2 1.8"
          fill="none"
        />
        {Array.isArray(s.sprayDots) &&
          s.sprayDots.map((pt, di) => (
            <SvgCircle key={di} cx={pt.cx} cy={pt.cy} r={pt.r} fill={s.color} fillOpacity={0.48} />
          ))}
      </G>
    );
  } else if (style === 'neon') {
    body = (
      <G>
        <Path
          d={s.d}
          stroke={s.color}
          strokeWidth={width * 2.8}
          strokeOpacity={0.22 * opacity}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <Path
          d={s.d}
          stroke={s.color}
          strokeWidth={width * 1.55}
          strokeOpacity={0.68 * opacity}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <Path
          d={s.d}
          stroke="#FFF9FD"
          strokeWidth={Math.max(1.6, width * 0.54)}
          strokeOpacity={0.98 * opacity}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </G>
    );
  } else if (style === 'watercolor') {
    body = (
      <G>
        <Path
          d={s.d}
          stroke={strokePaint}
          strokeWidth={width * 1.55}
          strokeOpacity={Math.min(0.45, opacity * 0.42)}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <Path
          d={s.d}
          stroke={strokePaint}
          strokeWidth={width * 0.92}
          strokeOpacity={Math.min(0.68, opacity * 0.68)}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </G>
    );
  } else if (style === 'oil') {
    body = (
      <G>
        <Path
          d={s.d}
          stroke={strokePaint}
          strokeWidth={width * 1.2}
          strokeOpacity={opacity}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <Path
          d={s.d}
          stroke="#FFFFFF"
          strokeWidth={Math.max(1.2, width * 0.24)}
          strokeOpacity={0.22 * opacity}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </G>
    );
  } else if (style === 'textured') {
    body = (
      <G>
        <Path
          d={s.d}
          stroke={strokePaint}
          strokeWidth={width}
          strokeOpacity={opacity * 0.68}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <Path
          d={s.d}
          stroke={strokePaint}
          strokeWidth={Math.max(1, width * 0.45)}
          strokeOpacity={opacity * 0.92}
          strokeDasharray="6 3 2 3"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </G>
    );
  } else if (style === 'marker') {
    body = (
      <Path
        d={s.d}
        stroke={strokePaint}
        strokeWidth={width * 1.4}
        strokeOpacity={Math.min(0.84, opacity * 0.78)}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    );
  } else {
    const effOpacity = style === 'highlighter' ? Math.min(0.45, opacity * 0.52) : opacity;
    const effWidth =
      style === 'highlighter'
        ? width * 2.15
        : style === 'fineliner' || style === 'pencil'
          ? Math.max(1.3, width * 0.72)
          : width;
    body = (
      <Path
        d={s.d}
        stroke={strokePaint}
        strokeWidth={effWidth}
        strokeOpacity={effOpacity}
        strokeLinecap={style === 'highlighter' ? 'butt' : 'round'}
        strokeLinejoin="round"
        strokeDasharray={style === 'pencil' ? '3 0.9' : undefined}
        fill="none"
      />
    );
  }

  return (
    <G key={key} transform={transformAttr}>
      {body}
      {selected && (
        <Path
          d={s.d}
          stroke="#5EEAD4"
          strokeWidth={2}
          strokeDasharray="5 4"
          fill="none"
        />
      )}
    </G>
  );
}

interface PaintCanvasSvgProps {
  data: PaintDocumentData;
  svgRef?: React.RefObject<Svg | null>;
  liveStroke?: PaintStrokeItem | null;
  liveSymmetryStrokes?: PaintStrokeItem[];
  liveShape?: PaintShapeItem | null;
  selectedObject?: SelectedStudioObject | null;
  showGuides?: boolean;
  exportTransparent?: boolean;
  patternIdSuffix?: string;
}

/**
 * Full multi-layer SVG artwork renderer shared across the redesigned Drawing Studio canvas,
 * timelapse replay player, version previews, Gallery thumbnails, and Diary sketches.
 */
export const PaintCanvasSvg = React.memo(function PaintCanvasSvg({
  data,
  svgRef,
  liveStroke,
  liveSymmetryStrokes = [],
  liveShape,
  selectedObject = null,
  showGuides = false,
  exportTransparent = false,
  patternIdSuffix = 'view',
}: PaintCanvasSvgProps) {
  const doc = React.useMemo(() => normalizePaintDocument(data), [data]);
  const canvasW = doc.canvasWidth ?? 900;
  const canvasH = doc.canvasHeight ?? 1120;
  const isTransparent = Boolean(doc.transparentBg || doc.canvasBg === 'transparent');
  const eraserColor = isTransparent ? '#120521' : doc.canvasBg || '#120521';
  const guides: StudioGuideSettings = { ...DEFAULT_GUIDE_SETTINGS, ...(doc.guides ?? {}) };
  const gridColor =
    CANVAS_BACKGROUNDS.find((c) => c.bg.toLowerCase() === eraserColor.toLowerCase())?.gridColor ??
    'rgba(245,210,138,0.16)';
  const patId = `paint-grid-${patternIdSuffix}`;
  const checkerId = `paint-check-${patternIdSuffix}`;
  const bgGradId = `paint-bggrad-${patternIdSuffix}`;

  const { collectGradientDefs, layerEraserMasks } = React.useMemo(() => {
    const grads: Array<{ id: string; start: string; end: string }> = [];
    const masks: Array<{ maskId: string; erasers: PaintStrokeItem[] }> = [];
    const liveIsEraserOn = (layerId: string) =>
      Boolean(
        liveStroke &&
          normalizeLegacyBrush(liveStroke.style) === 'eraser' &&
          doc.activeLayerId === layerId,
      );

    for (const lay of doc.layers ?? []) {
      const erasers = lay.strokes.filter((s) => normalizeLegacyBrush(s.style) === 'eraser');
      if (liveIsEraserOn(lay.id) && liveStroke) {
        erasers.push(liveStroke);
      }
      if (erasers.length > 0) {
        masks.push({
          maskId: `erase-mask-${patternIdSuffix}-${lay.id}`,
          erasers,
        });
      }
      for (const s of lay.strokes) {
        if (s.gradient?.enabled) {
          grads.push({
            id: `${patternIdSuffix}-${s.id}`,
            start: s.gradient.startColor,
            end: s.gradient.endColor,
          });
        }
      }
    }
    return { collectGradientDefs: grads, layerEraserMasks: masks };
  }, [doc.activeLayerId, doc.layers, liveStroke, patternIdSuffix]);

  const liveIsEraserOnLayer = (layerId: string) =>
    Boolean(liveStroke && normalizeLegacyBrush(liveStroke.style) === 'eraser' && doc.activeLayerId === layerId);

  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: exportTransparent && isTransparent ? 'transparent' : isTransparent ? '#1B1626' : eraserColor },
      ]}
    >
      <Svg
        ref={svgRef}
        style={StyleSheet.absoluteFill}
        viewBox={`0 0 ${canvasW} ${canvasH}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <Defs>
          <Pattern id={checkerId} width={28} height={28} patternUnits="userSpaceOnUse">
            <Rect x={0} y={0} width={14} height={14} fill="rgba(255,255,255,0.09)" />
            <Rect x={14} y={14} width={14} height={14} fill="rgba(255,255,255,0.09)" />
          </Pattern>
          <Pattern id={patId} width={guides.gridSize} height={guides.gridSize} patternUnits="userSpaceOnUse">
            {guides.gridKind === 'dots' && (
              <SvgCircle
                cx={guides.gridSize * 0.5}
                cy={guides.gridSize * 0.5}
                r={1.4}
                fill={gridColor}
                fillOpacity={Math.min(1, guides.gridOpacity * 2)}
              />
            )}
            {guides.gridKind === 'grid' && (
              <Path
                d={`M ${guides.gridSize} 0 L 0 0 0 ${guides.gridSize}`}
                fill="none"
                stroke={gridColor}
                strokeWidth={1}
                strokeOpacity={Math.min(1, guides.gridOpacity * 1.6)}
              />
            )}
            {guides.gridKind === 'lined' && (
              <SvgLine
                x1={0}
                y1={guides.gridSize}
                x2={guides.gridSize}
                y2={guides.gridSize}
                stroke={gridColor}
                strokeWidth={1}
                strokeOpacity={Math.min(1, guides.gridOpacity * 1.8)}
              />
            )}
          </Pattern>
          {doc.bgGradient?.enabled && (
            <SvgLinearGradient id={bgGradId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={doc.bgGradient.startColor} />
              <Stop offset="1" stopColor={doc.bgGradient.endColor} />
            </SvgLinearGradient>
          )}
          {collectGradientDefs.map((gd) => (
            <SvgLinearGradient key={gd.id} id={`sg-${gd.id}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={gd.start} />
              <Stop offset="1" stopColor={gd.end} />
            </SvgLinearGradient>
          ))}
          {layerEraserMasks.map((em) => (
            <Mask key={em.maskId} id={em.maskId} x={0} y={0} width={canvasW} height={canvasH}>
              <Rect x={0} y={0} width={canvasW} height={canvasH} fill="#FFFFFF" />
              {em.erasers.map((er, ei) => (
                <Path
                  key={`${em.maskId}-${er.id || ei}`}
                  d={er.d}
                  stroke="#000000"
                  strokeWidth={(typeof er.width === 'number' ? er.width : 8) * 1.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              ))}
            </Mask>
          ))}
        </Defs>

        {/* Canvas Background / Checkerboard */}
        {isTransparent && !exportTransparent && (
          <Rect x={0} y={0} width={canvasW} height={canvasH} fill={`url(#${checkerId})`} />
        )}
        {!isTransparent && doc.bgGradient?.enabled && (
          <Rect x={0} y={0} width={canvasW} height={canvasH} fill={`url(#${bgGradId})`} />
        )}
        {!isTransparent && !doc.bgGradient?.enabled && (
          <Rect x={0} y={0} width={canvasW} height={canvasH} fill={eraserColor} />
        )}

        {/* Optional Grid / Lined / Dot Guides */}
        {showGuides && guides.gridEnabled && (
          <Rect x={0} y={0} width={canvasW} height={canvasH} fill={`url(#${patId})`} />
        )}

        {/* Multi-layer artwork stack (erasers mask ONLY their own layer, preserving lower layers & backdrop!) */}
        {(doc.layers ?? []).map((layer) => {
          if (!layer.visible) return null;
          const layerMaskId = layerEraserMasks.find(
            (em) => em.maskId === `erase-mask-${patternIdSuffix}-${layer.id}`,
          )?.maskId;
          const lastEraserIdx = layer.strokes.reduce(
            (best, st, idx) => (normalizeLegacyBrush(st.style) === 'eraser' ? idx : best),
            -1,
          );
          const preEraserStrokes = layerMaskId
            ? layer.strokes.slice(0, liveIsEraserOnLayer(layer.id) ? layer.strokes.length : lastEraserIdx + 1)
            : layer.strokes;
          const postEraserStrokes = layerMaskId && !liveIsEraserOnLayer(layer.id)
            ? layer.strokes.slice(lastEraserIdx + 1)
            : [];

          const renderNonEraserStrokes = (list: PaintStrokeItem[], offset: number) =>
            list.map((st, idx) => {
              if (normalizeLegacyBrush(st.style) === 'eraser') return null;
              return renderStrokeNode(
                st as PaintStrokeItem,
                st.id || `st-${offset + idx}`,
                canvasW,
                canvasH,
                Boolean(
                  selectedObject &&
                    selectedObject.layerId === layer.id &&
                    selectedObject.kind === 'stroke' &&
                    selectedObject.id === st.id,
                ),
                eraserColor,
                `${patternIdSuffix}-${st.id}`,
              );
            });

          return (
            <G key={layer.id} opacity={layer.opacity}>
              <G mask={layerMaskId ? `url(#${layerMaskId})` : undefined}>
                {layer.shapes.map((sh, i) =>
                  renderShapeNode(
                    sh,
                    sh.id || `sh-${i}`,
                    Boolean(
                      selectedObject &&
                        selectedObject.layerId === layer.id &&
                        selectedObject.kind === 'shape' &&
                        selectedObject.id === sh.id,
                    ),
                  ),
                )}

                {renderNonEraserStrokes(preEraserStrokes, 0)}

                {layer.stickers.map((stk) => {
                  const isSel = Boolean(
                    selectedObject &&
                      selectedObject.layerId === layer.id &&
                      selectedObject.kind === 'sticker' &&
                      selectedObject.id === stk.id,
                  );
                  return (
                    <G
                      key={stk.id}
                      transform={
                        stk.rotationDeg ? `rotate(${stk.rotationDeg} ${stk.x} ${stk.y})` : undefined
                      }
                    >
                      {Array.isArray(stk.customSvgPaths) && stk.customSvgPaths.length > 0 ? (
                        <G
                          transform={`translate(${stk.x - 40} ${stk.y - 40}) scale(${((stk.size ?? 44) / 480).toFixed(3)})`}
                        >
                          {stk.customSvgPaths.map((p, pi) => (
                            <Path
                              key={pi}
                              d={p.d}
                              stroke={p.color}
                              strokeWidth={p.width}
                              strokeOpacity={p.opacity ?? 1}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              fill="none"
                            />
                          ))}
                        </G>
                      ) : (
                        <SvgText
                          x={stk.x}
                          y={stk.y}
                          fill={stk.color ?? '#F5D28A'}
                          fontSize={stk.size ?? 38}
                          fontWeight="700"
                          textAnchor="middle"
                        >
                          {stk.glyph}
                        </SvgText>
                      )}
                      {isSel && (
                        <SvgCircle
                          cx={stk.x}
                          cy={stk.y - 8}
                          r={Math.max(24, (stk.size ?? 38) * 0.72)}
                          stroke="#5EEAD4"
                          strokeWidth={2}
                          strokeDasharray="5 4"
                          fill="none"
                        />
                      )}
                    </G>
                  );
                })}

                {(layer.textItems ?? []).map((txt) => {
                  const isSel = Boolean(
                    selectedObject &&
                      selectedObject.layerId === layer.id &&
                      selectedObject.kind === 'text' &&
                      selectedObject.id === txt.id,
                  );
                  return (
                    <G
                      key={txt.id}
                      transform={
                        txt.rotationDeg ? `rotate(${txt.rotationDeg} ${txt.x} ${txt.y})` : undefined
                      }
                    >
                      <SvgText
                        x={txt.x}
                        y={txt.y}
                        fill={txt.color}
                        fontSize={txt.fontSize}
                        fontWeight="700"
                        fontFamily={txt.fontFamily === 'serif' ? 'serif' : undefined}
                        textAnchor={txt.align ?? 'middle'}
                      >
                        {txt.text}
                      </SvgText>
                      {isSel && (
                        <SvgCircle
                          cx={txt.x}
                          cy={txt.y - txt.fontSize * 0.3}
                          r={txt.fontSize * 0.85}
                          stroke="#5EEAD4"
                          strokeWidth={2}
                          strokeDasharray="5 4"
                          fill="none"
                        />
                      )}
                    </G>
                  );
                })}
              </G>
              {postEraserStrokes.length > 0 && renderNonEraserStrokes(postEraserStrokes, lastEraserIdx + 1)}
            </G>
          );
        })}

        {/* Active interactive in-flight preview (skip live eraser because mask already shows it punching live holes!) */}
        {liveStroke &&
          normalizeLegacyBrush(liveStroke.style) !== 'eraser' &&
          renderStrokeNode(liveStroke, 'live-stroke', canvasW, canvasH, false, eraserColor, 'live')}
        {liveSymmetryStrokes.map((st, idx) =>
          renderStrokeNode(st, `live-sym-${idx}`, canvasW, canvasH, false, eraserColor, `sym-${idx}`),
        )}
        {liveShape && renderShapeNode(liveShape, 'live-shape', false)}

        {/* Interactive Symmetry & Ruler Guides */}
        {showGuides && (guides.symmetry === 'horizontal' || guides.symmetry === 'quad') && (
          <SvgLine
            x1={canvasW * 0.5}
            y1={0}
            x2={canvasW * 0.5}
            y2={canvasH}
            stroke="#FF5AA8"
            strokeWidth={1.6}
            strokeOpacity={0.55}
            strokeDasharray="8 6"
          />
        )}
        {showGuides && (guides.symmetry === 'vertical' || guides.symmetry === 'quad') && (
          <SvgLine
            x1={0}
            y1={canvasH * 0.5}
            x2={canvasW}
            y2={canvasH * 0.5}
            stroke="#38BDF8"
            strokeWidth={1.6}
            strokeOpacity={0.55}
            strokeDasharray="8 6"
          />
        )}
        {showGuides && guides.rulerEnabled && (
          <G transform={`rotate(${guides.rulerAngleDeg} ${canvasW * 0.5} ${canvasH * guides.rulerPositionYRatio})`}>
            <Rect
              x={-canvasW * 0.2}
              y={canvasH * guides.rulerPositionYRatio - 18}
              width={canvasW * 1.4}
              height={36}
              fill="rgba(56, 189, 248, 0.14)"
              stroke="#38BDF8"
              strokeWidth={1.5}
            />
            <SvgLine
              x1={0}
              y1={canvasH * guides.rulerPositionYRatio}
              x2={canvasW}
              y2={canvasH * guides.rulerPositionYRatio}
              stroke="#38BDF8"
              strokeWidth={2}
            />
          </G>
        )}
      </Svg>
    </View>
  );
});

export interface LiveBrushCursorSpec {
  x: number;
  y: number;
  radius: number;
  color: string;
  isEraser?: boolean;
}

export interface LiveStrokeOverlayPayload {
  liveStroke?: PaintStrokeItem | null;
  liveSymmetryStrokes?: PaintStrokeItem[];
  liveShape?: PaintShapeItem | null;
  cursor?: LiveBrushCursorSpec | null;
}

export interface LiveStrokeOverlayHandle {
  update: (payload: LiveStrokeOverlayPayload) => void;
  clear: () => void;
}

interface LiveStrokeOverlaySvgProps {
  canvasW: number;
  canvasH: number;
  liveStroke?: PaintStrokeItem | null;
  liveSymmetryStrokes?: PaintStrokeItem[];
  liveShape?: PaintShapeItem | null;
  cursor?: LiveBrushCursorSpec | null;
  eraserColor?: string;
}

/**
 * Isolated 60fps overlay SVG for in-flight strokes and shapes so dragging a brush
 * never forces a full reconciliation of committed layers, masks, and background grids.
 */
export const LiveStrokeOverlaySvg = React.memo(function LiveStrokeOverlaySvg({
  canvasW,
  canvasH,
  liveStroke,
  liveSymmetryStrokes = [],
  liveShape,
  cursor = null,
  eraserColor = '#120521',
}: LiveStrokeOverlaySvgProps) {
  const hasStroke = Boolean(liveStroke && normalizeLegacyBrush(liveStroke.style) !== 'eraser');
  const hasSym = liveSymmetryStrokes.length > 0;
  if (!hasStroke && !hasSym && !liveShape && !cursor) {
    return null;
  }

  const gradientDefs: Array<{ id: string; start: string; end: string }> = [];
  if (hasStroke && liveStroke?.gradient?.enabled) {
    gradientDefs.push({
      id: 'live',
      start: liveStroke.gradient.startColor,
      end: liveStroke.gradient.endColor,
    });
  }
  liveSymmetryStrokes.forEach((st, idx) => {
    if (st.gradient?.enabled && normalizeLegacyBrush(st.style) !== 'eraser') {
      gradientDefs.push({
        id: `sym-${idx}`,
        start: st.gradient.startColor,
        end: st.gradient.endColor,
      });
    }
  });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${canvasW} ${canvasH}`}
        preserveAspectRatio="xMidYMid meet"
      >
        {gradientDefs.length > 0 && (
          <Defs>
            {gradientDefs.map((gd) => (
              <SvgLinearGradient key={gd.id} id={`sg-${gd.id}`} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={gd.start} />
                <Stop offset="1" stopColor={gd.end} />
              </SvgLinearGradient>
            ))}
          </Defs>
        )}
        {hasStroke &&
          liveStroke &&
          renderStrokeNode(liveStroke, 'live-stroke', canvasW, canvasH, false, eraserColor, 'live')}
        {liveSymmetryStrokes.map((st, idx) =>
          normalizeLegacyBrush(st.style) !== 'eraser'
            ? renderStrokeNode(st, `live-sym-${idx}`, canvasW, canvasH, false, eraserColor, `sym-${idx}`)
            : null,
        )}
        {liveShape && renderShapeNode(liveShape, 'live-shape', false)}
        {cursor && (
          <G>
            <SvgCircle
              cx={cursor.x}
              cy={cursor.y}
              r={Math.max(4, cursor.radius)}
              stroke={cursor.isEraser ? '#FFFFFF' : cursor.color}
              strokeWidth={2}
              strokeDasharray={cursor.isEraser ? '5 4' : undefined}
              fill={cursor.isEraser ? 'rgba(255,255,255,0.12)' : 'none'}
            />
            <SvgCircle
              cx={cursor.x}
              cy={cursor.y}
              r={Math.max(5.5, cursor.radius + 1.5)}
              stroke="rgba(0,0,0,0.45)"
              strokeWidth={1}
              fill="none"
            />
          </G>
        )}
      </Svg>
    </View>
  );
});

/**
 * Self-contained imperative host so dragging a stylus or finger updates ONLY this
 * tiny overlay SVG — zero re-renders of RealPaintStudioModal or committed layers!
 */
export const LiveStrokeOverlayHost = React.memo(
  React.forwardRef<LiveStrokeOverlayHandle, { canvasW: number; canvasH: number; eraserColor?: string }>(
    function LiveStrokeOverlayHost({ canvasW, canvasH, eraserColor }, ref) {
      const [payload, setPayload] = React.useState<LiveStrokeOverlayPayload>({});
      React.useImperativeHandle(
        ref,
        () => ({
          update(next) {
            setPayload(next);
          },
          clear() {
            setPayload({});
          },
        }),
        [],
      );
      return (
        <LiveStrokeOverlaySvg
          canvasW={canvasW}
          canvasH={canvasH}
          liveStroke={payload.liveStroke}
          liveSymmetryStrokes={payload.liveSymmetryStrokes}
          liveShape={payload.liveShape}
          cursor={payload.cursor}
          eraserColor={eraserColor}
        />
      );
    },
  ),
);
