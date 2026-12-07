import test from 'node:test';
import assert from 'node:assert/strict';
import { GameInput } from '../src/input.js';

class Control extends EventTarget {
  classList = { toggle() {}, remove() {} };
  style = { setProperty(name, value) { this[name] = value; } };
  setPointerCapture() {}
}

function pointer(target, type, id, x, y, extra = {}) {
  const event = new Event(type);
  Object.assign(event, { pointerType: 'touch', button: 0, pointerId: id, clientX: x, clientY: y }, extra);
  target.dispatchEvent(event);
  return event.timeStamp;
}

test('a stationary touch arms once; a dragged finger can look but must lift to mine again', () => {
  const controls = new Map(['#stick', '#knob', '#jump', '#mine', '#mining-ring'].map(id => [id, new Control()]));
  globalThis.document = Object.assign(new EventTarget(), {
    body: new Control(), querySelector: id => controls.get(id),
  });
  globalThis.window = new EventTarget();
  globalThis.matchMedia = () => ({ matches: true });
  globalThis.innerWidth = 800;
  globalThis.innerHeight = 400;
  const canvas = new Control();
  const looks = [];
  const input = new GameInput(canvas, (dx, dy) => looks.push([dx, dy]), () => {});
  const ring = controls.get('#mining-ring');
  input.start();

  const start = pointer(canvas, 'pointerdown', 1, 150, 100);
  pointer(canvas, 'pointermove', 1, 153, 102);
  assert.equal(looks.length, 0);
  assert.equal(input.readMining(start + 299), null);
  assert.equal(ring.hidden, true);
  const first = input.readMining(start + 300);
  assert.deepEqual([first.source, first.x, first.y], ['touch', 150, 100]);
  assert.equal(ring.hidden, false);
  input.showMiningProgress(0.5);
  assert.equal(ring.style['--sweep'], '180deg');
  pointer(canvas, 'pointermove', 1, 158, 100);
  pointer(canvas, 'pointermove', 1, 150, 100);
  assert.equal(looks.length, 2);
  assert.equal(input.readMining(start + 900), null);
  assert.equal(ring.hidden, true);
  pointer(document, 'pointerup', 1, 150, 100);

  const restart = pointer(canvas, 'pointerdown', 2, 160, 101);
  const second = input.readMining(restart + 300);
  assert.notEqual(second.session, first.session);
  pointer(document, 'pointercancel', 2, 160, 101);
  assert.equal(input.readMining(restart + 600), null);
  assert.equal(ring.hidden, true);
  pointer(canvas, 'pointerdown', 3, 100, 100);
  pointer(canvas, 'pointermove', 3, 124, 100);
  assert.equal(input.readMining(restart + 1500), null);

  const button = pointer(controls.get('#mine'), 'pointerdown', 4, 600, 300);
  assert.equal(input.readMining(button).source, 'button');
  assert.equal(ring.hidden, true);
  pointer(document, 'pointerup', 3, 124, 100);
  assert.equal(input.readMining(button + 30).source, 'button');
  input.stop();
  assert.equal(input.readMining(button + 60), null);
});
