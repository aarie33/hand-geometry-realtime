function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

const FINGERS = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]];

function straight(a, b, c) {
  const ab = { x: a.x - b.x, y: a.y - b.y, z: (a.z ?? 0) - (b.z ?? 0) };
  const cb = { x: c.x - b.x, y: c.y - b.y, z: (c.z ?? 0) - (b.z ?? 0) };
  const denominator = Math.hypot(ab.x, ab.y, ab.z) * Math.hypot(cb.x, cb.y, cb.z);
  return denominator > 0 && (ab.x * cb.x + ab.y * cb.y + ab.z * cb.z) / denominator < -0.78;
}

export function readHand(points, pose = points) {
  const palm = [0, 5, 9, 13, 17].reduce((sum, index) => ({
    x: sum.x + points[index].x / 5,
    y: sum.y + points[index].y / 5,
  }), { x: 0, y: 0 });
  const palmWidth = distance(points[5], points[17]);
  const extended = FINGERS.filter(([mcp, pip, tip]) => straight(pose[mcp], pose[pip], pose[tip])).length;
  return {
    palm,
    pointer: points[8],
    pointing: palmWidth > 0 && distance(points[8], points[5]) > palmWidth * 0.38,
    pinch: palmWidth > 0 ? distance(points[4], points[8]) / palmWidth : Infinity,
    extended,
    open: extended >= 3,
  };
}

export function sustainOpen(extended, lastConfirmedAt, now) {
  return extended >= 3 || (extended === 2 && now - lastConfirmedAt <= 100);
}

export function zoomFromHands(startScale, startSpan, span) {
  const change = span - startSpan;
  const activeChange = Math.max(0, Math.abs(change) - 0.008);
  return Math.max(0.5, Math.min(3, startScale * Math.exp(Math.sign(change) * activeChange * 3.2)));
}

export function rollFromHands(startRoll, startAngle, angle) {
  const change = Math.atan2(Math.sin(angle - startAngle), Math.cos(angle - startAngle));
  const activeChange = Math.max(0, Math.abs(change) - 0.01);
  return Math.max(-Math.PI, Math.min(Math.PI, startRoll - Math.sign(change) * activeChange * 1.5));
}

export function swipeHitsObject(start, end, bounds, elapsedMs, width) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const travel = Math.hypot(dx, dy);
  if (elapsedMs <= 0 || elapsedMs > 400 || travel < Math.max(65, width * .055) || travel / elapsedMs < .45) return false;
  if (start.x >= bounds.left - 24 && start.x <= bounds.right + 24 &&
      start.y >= bounds.top - 24 && start.y <= bounds.bottom + 24) return false;
  let enter = 0;
  let exit = 1;
  for (const [origin, delta, min, max] of [
    [start.x, dx, bounds.left - 24, bounds.right + 24],
    [start.y, dy, bounds.top - 24, bounds.bottom + 24],
  ]) {
    if (Math.abs(delta) < .001) {
      if (origin < min || origin > max) return false;
    } else {
      const a = (min - origin) / delta;
      const b = (max - origin) / delta;
      enter = Math.max(enter, Math.min(a, b));
      exit = Math.min(exit, Math.max(a, b));
      if (enter > exit) return false;
    }
  }
  return true;
}

export function readClick(armed, pinch, pointing, hasTarget) {
  if (pinch > 0.62) return { armed: pointing, click: false };
  if (pinch < 0.48) return { armed: false, click: armed && hasTarget };
  return { armed, click: false };
}
