import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readHand, readClick, zoomFromHands, rollFromHands, swipeHitsObject, sustainOpen } from './gestures.js';

const hand = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
hand[0] = { x: 0.5, y: 0.9 };
hand[4] = { x: 0.25, y: 0.4 };
hand[5] = { x: 0.3, y: 0.6 };
hand[8] = { x: 0.3, y: 0.3 };
hand[9] = { x: 0.43, y: 0.6 };
hand[13] = { x: 0.57, y: 0.6 };
hand[17] = { x: 0.7, y: 0.6 };
for (const [mcp, pip, tip] of [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]]) {
  hand[pip] = { x: hand[mcp].x, y: 0.45 };
  hand[tip] = { x: hand[mcp].x, y: 0.28 };
}

test('index tip is a pointer and pinch is relative to palm width', () => {
  const open = readHand(hand);
  assert.deepEqual(open.pointer, hand[8]);
  assert.equal(open.pointing, true);
  assert.equal(open.open, true);
  assert.equal(open.extended, 4);
  const oneBent = hand.map(point => ({ ...point }));
  oneBent[20] = { x: oneBent[17].x, y: 0.58 };
  assert.equal(readHand(oneBent).open, true);
  oneBent[16] = { x: oneBent[13].x, y: 0.58 };
  assert.equal(readHand(oneBent).open, false);
  const pinched = hand.map(point => ({ ...point }));
  pinched[4] = { ...pinched[8] };
  assert.equal(readHand(pinched).pinch, 0);
  assert.ok(open.pinch > readHand(pinched).pinch);
  pinched[8] = { x: 0.31, y: 0.58 };
  assert.equal(readHand(pinched).pointing, false);
});

test('one uncertain frame keeps an open palm without accepting a fist', () => {
  assert.equal(sustainOpen(3, -Infinity, 100), true);
  assert.equal(sustainOpen(2, 100, 180), true);
  assert.equal(sustainOpen(2, 100, 230), false);
  assert.equal(sustainOpen(1, 100, 120), false);
});

test('two hands apart enlarge and together shrink without a startup jump', () => {
  assert.equal(zoomFromHands(1.2, 0.4, 0.4), 1.2);
  assert.ok(zoomFromHands(1.2, 0.4, 0.42) > 1.2);
  assert.ok(zoomFromHands(1.2, 0.4, 0.38) < 1.2);
  assert.ok(zoomFromHands(1.2, 0.4, 0.7) > 1.2);
  assert.ok(zoomFromHands(1.2, 0.4, 0.1) < 1.2);
  assert.equal(zoomFromHands(1.2, 0.4, 3), 3);
  assert.equal(zoomFromHands(1.2, 3, 0), 0.5);
});

test('two hands roll clockwise or counterclockwise with screen angle', () => {
  assert.equal(rollFromHands(0, 0, 0), 0);
  assert.ok(rollFromHands(0, 0, 0.05) < -0.04);
  assert.ok(rollFromHands(0, 0, Math.PI / 4) < 0);
  assert.ok(rollFromHands(0, 0, -Math.PI / 4) > 0);
  assert.ok(Math.abs(rollFromHands(0, Math.PI - 0.01, -Math.PI + 0.01)) < 0.05);
});

test('open hand remains open when its image landmarks overlap from a side view', () => {
  const edgeImage = hand.map(() => ({ x: .5, y: .5 }));
  const edgeWorld = hand.map(() => ({ x: 0, y: 0, z: 0 }));
  for (const [mcp, pip, tip] of [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]]) {
    edgeWorld[mcp].z = 0;
    edgeWorld[pip].z = .04;
    edgeWorld[tip].z = .08;
  }
  assert.equal(readHand(edgeImage, edgeWorld).open, true);
  edgeWorld[8].z = .02;
  edgeWorld[12].z = .02;
  assert.equal(readHand(edgeImage, edgeWorld).open, false);
});

test('a deliberate open-palm sweep must cross the object to delete it', () => {
  const object = { left: 400, right: 600, top: 300, bottom: 500 };
  assert.equal(swipeHitsObject({ x: 200, y: 400 }, { x: 700, y: 400 }, object, 220, 1280), true);
  assert.equal(swipeHitsObject({ x: 350, y: 400 }, { x: 440, y: 400 }, object, 180, 1280), true);
  assert.equal(swipeHitsObject({ x: 500, y: 100 }, { x: 500, y: 650 }, object, 220, 1280), true);
  assert.equal(swipeHitsObject({ x: 200, y: 200 }, { x: 700, y: 200 }, object, 220, 1280), false);
  assert.equal(swipeHitsObject({ x: 200, y: 400 }, { x: 700, y: 400 }, object, 800, 1280), false);
  assert.equal(swipeHitsObject({ x: 350, y: 400 }, { x: 390, y: 400 }, object, 50, 1280), false);
  assert.equal(swipeHitsObject({ x: 450, y: 400 }, { x: 550, y: 400 }, object, 150, 1280), false);
  assert.equal(swipeHitsObject({ x: 450, y: 400 }, { x: 700, y: 400 }, object, 100, 1280), false);
});

test('pinch selects once only when it closes over a target', () => {
  const open = readClick(false, 0.7, true, true);
  assert.equal(open.armed, true);
  const pressed = readClick(open.armed, 0.45, false, true);
  assert.deepEqual(pressed, { armed: false, click: true });
  assert.equal(readClick(pressed.armed, 0.45, false, true).click, false);
  const missed = readClick(true, 0.45, true, false);
  assert.deepEqual(missed, { armed: false, click: false });
  assert.equal(readClick(missed.armed, 0.45, true, true).click, false);
  assert.equal(readClick(readClick(false, 0.7, true, true).armed, 0.45, true, true).click, true);
});
