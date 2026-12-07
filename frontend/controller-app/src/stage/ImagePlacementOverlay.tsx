import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import type { ImagePlacement } from '../api/scene';

type Point = { x: number; y: number };
type Operation = 'move' | 'resize' | 'rotate';
const angleTo = (point: Point, center: Point) => Math.atan2(point.y - center.y, point.x - center.x) * 180 / Math.PI;
const distanceTo = (point: Point, center: Point) => Math.hypot(point.x - center.x, point.y - center.y);
const angle = (value: number) => (value % 360 + 360) % 360;

export function ImagePlacementOverlay({ placement, ratio, url, opacity, handleSize, onPlace }: {
  placement: ImagePlacement; ratio: number; url: string; opacity: number; handleSize: number;
  onPlace: (placement: ImagePlacement) => void;
}) {
  const active = useRef<{ pointer: number; origin: Point; inverse: DOMMatrix; operation: Operation; start: ImagePlacement; next: ImagePlacement } | null>(null);
  const [draft, setDraft] = useState<ImagePlacement | null>(null);
  const view = draft ?? placement;
  const height = view.width / ratio;
  const round = (value: number) => Math.round(value * 100) / 100;
  function begin(event: PointerEvent<SVGGElement>) {
    if (event.button !== 0 || active.current) return;
    const matrix = event.currentTarget.ownerSVGElement?.getScreenCTM();
    if (!matrix || !(event.target instanceof Element)) return;
    const operation = event.target.getAttribute('data-image-handle');
    if (operation !== 'move' && operation !== 'resize' && operation !== 'rotate') return;
    const inverse = matrix.inverse();
    const origin = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse);
    active.current = { pointer: event.pointerId, inverse, origin, operation, start: placement, next: placement };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.stopPropagation();
  }
  function move(event: PointerEvent<SVGGElement>) {
    const gesture = active.current;
    if (!gesture || gesture.pointer !== event.pointerId) return;
    const { start, inverse, origin, operation } = gesture;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse);
    let next = { ...start };
    if (operation === 'move') next = { ...start, x: round(start.x + point.x - origin.x), y: round(start.y + point.y - origin.y) };
    if (operation === 'resize') next.width = Math.max(handleSize, round(start.width * distanceTo(point, start) / distanceTo(origin, start)));
    if (operation === 'rotate') {
      const value = start.angle + angleTo(point, start) - angleTo(origin, start);
      next.angle = angle(event.shiftKey ? round(value) : Math.round(value / 15) * 15);
    }
    gesture.next = next;
    setDraft(next);
  }
  function finish(event: PointerEvent<SVGGElement>, apply: boolean) {
    const gesture = active.current;
    if (!gesture || gesture.pointer !== event.pointerId) return;
    active.current = null;
    setDraft(null);
    if (apply && gesture.next !== gesture.start) onPlace(gesture.next);
  }
  return <g transform={`translate(${view.x} ${view.y}) rotate(${view.angle})`} onPointerDown={begin}
    onPointerMove={move} onPointerUp={event => finish(event, true)} onLostPointerCapture={event => finish(event, false)}
    onPointerCancel={event => finish(event, false)} onClick={event => event.stopPropagation()}>
    <image data-image-handle="move" href={url} x={-view.width / 2} y={-height / 2} width={view.width} height={height}
      preserveAspectRatio="none" opacity={opacity} className="content-move" />
    <rect x={-view.width / 2} y={-height / 2} width={view.width} height={height}
      fill="none" stroke="var(--stage-sel)" vectorEffect="non-scaling-stroke" pointerEvents="none" />
    <line x1={0} y1={-height / 2} x2={0} y2={-height / 2 - handleSize * 2}
      stroke="var(--stage-sel)" vectorEffect="non-scaling-stroke" pointerEvents="none" />
    <circle data-image-handle="rotate" cx={0} cy={-height / 2 - handleSize * 2} r={handleSize * 2.4} className="content-handle-hit" />
    <circle cx={0} cy={-height / 2 - handleSize * 2} r={handleSize} className="content-rotate" />
    <circle data-image-handle="resize" cx={view.width / 2} cy={height / 2} r={handleSize * 2.4} className="content-handle-hit" />
    <rect x={view.width / 2 - handleSize} y={height / 2 - handleSize}
      width={handleSize * 2} height={handleSize * 2} className="content-resize" />
  </g>;
}
