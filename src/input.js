const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space']);
const TOUCH_HOLD_MS = 300;
const TOUCH_SLOP = 6; // CSS pixels from the point of contact.

export class GameInput {
  constructor(canvas, onLook, onPause) {
    this.active = false;
    this.touch = matchMedia('(pointer: coarse)').matches;
    this.keys = new Set();
    this.canvas = canvas;
    this.stick = document.querySelector('#stick');
    this.knob = document.querySelector('#knob');
    this.jumpButton = document.querySelector('#jump');
    this.mineButton = document.querySelector('#mine');
    this.ring = document.querySelector('#mining-ring');
    this.session = 0;
    this.setTouch(this.touch);
    this.reset();

    window.addEventListener('keydown', (event) => {
      if (!this.active) return;
      if (!MOVE_KEYS.has(event.code)) return;
      event.preventDefault();
      if (event.code === 'Space' && !event.repeat) this.jumpQueued = true;
      this.keys.add(event.code);
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    document.addEventListener('mousemove', (event) => {
      if (this.active && document.pointerLockElement === canvas) {
        if (!this.locked || (!event.movementX && !event.movementY)) return;
        // Some hosts report the cursor warp into the captured canvas as a mouse delta.
        if (this.skipLockMove) { this.skipLockMove = false; return; }
        onLook(event.movementX * 0.0024, event.movementY * 0.0024);
      }
    });
    document.addEventListener('pointerlockchange', () => {
      if (this.locked && !document.pointerLockElement) onPause();
      this.locked = document.pointerLockElement === canvas;
      this.skipLockMove = this.locked;
    });

    this.stick.addEventListener('pointerdown', (event) => {
      if (!this.active || this.stickId !== null) return;
      this.stickId = event.pointerId;
      this.stick.setPointerCapture(event.pointerId);
      this.updateStick(event);
    });
    this.stick.addEventListener('pointermove', (event) => {
      if (event.pointerId === this.stickId) this.updateStick(event);
    });
    canvas.addEventListener('pointerdown', (event) => {
      if (!this.active || event.button !== 0 || this.lookId !== null) return;
      const source = event.pointerType === 'mouse' ? 'mouse' : 'touch';
      if (!this.press) this.beginMining(event, source);
      this.lookId = event.pointerId;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      if (document.pointerLockElement !== canvas) canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!this.active || event.pointerId !== this.lookId || document.pointerLockElement === canvas) return;
      if (this.press?.source === 'touch' && this.press.id === event.pointerId) {
        const moved = ({ clientX, clientY }) =>
          Math.hypot(clientX - this.press.x, clientY - this.press.y) > TOUCH_SLOP;
        if (!moved(event) && !event.getCoalescedEvents?.().some(moved)) return;
        // Keep lookId for panning. Only a new pointerdown can arm mining again.
        this.endMining();
      }
      const sensitivity = event.pointerType === 'mouse' ? 0.003 : 2.8 / Math.min(innerWidth, innerHeight);
      onLook((event.clientX - this.lastX) * sensitivity, (event.clientY - this.lastY) * sensitivity);
      this.lastX = event.clientX;
      this.lastY = event.clientY;
    });
    const release = (event) => {
      if (event.pointerId === this.stickId) {
        this.stickId = null;
        this.setStick(0, 0);
      }
      if (event.pointerId === this.lookId) this.lookId = null;
      if (event.pointerId === this.press?.id) this.endMining();
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      document.addEventListener(type, release, true);
    }
    this.jumpButton.addEventListener('pointerdown', (event) => {
      if (this.active) { event.preventDefault(); this.jumpQueued = true; }
    });
    this.mineButton.addEventListener('pointerdown', (event) => {
      if (!this.active || event.button !== 0 || this.press?.source === 'button') return;
      event.preventDefault();
      this.mineButton.setPointerCapture(event.pointerId);
      this.beginMining(event, 'button');
    });
    // Mouse chords can release the left button before pointerup (last button).
    document.addEventListener('mouseup', (event) => {
      if (event.button === 0 && this.press?.source === 'mouse') this.endMining();
    });
    canvas.addEventListener('contextmenu', event => { if (this.active) event.preventDefault(); });
    window.addEventListener('blur', onPause);
    document.addEventListener('visibilitychange', () => { if (document.hidden) onPause(); });
  }

  setTouch(value) {
    this.touch = value;
    document.body.classList.toggle('touch', value);
  }

  start() {
    this.reset();
    this.active = true;
    if (!this.touch && this.canvas.requestPointerLock) {
      // Drag-to-look stays available if the host denies pointer lock.
      try { this.canvas.requestPointerLock()?.catch(() => {}); } catch {}
    }
  }

  stop() {
    this.active = false;
    this.locked = false;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.reset();
  }

  reset() {
    this.endMining();
    this.keys.clear();
    this.jumpQueued = false;
    this.stickId = this.lookId = null;
    this.setStick(0, 0);
  }

  beginMining(event, source) {
    this.endMining();
    const waitsForHold = source === 'touch';
    this.press = {
      source, id: event.pointerId, session: ++this.session,
      x: event.clientX, y: event.clientY,
      readyAt: event.timeStamp + (waitsForHold ? TOUCH_HOLD_MS : 0),
    };
    if (waitsForHold) {
      this.ring.style.left = event.clientX + 'px';
      this.ring.style.top = event.clientY + 'px';
    }
    this.mineButton.classList.toggle('digging', source === 'button');
  }

  endMining() {
    this.press = null;
    this.ring.hidden = true;
    this.mineButton.classList.remove('digging');
    this.sweep = -1;
  }

  readMining(nowMs) {
    if (!this.press || nowMs < this.press.readyAt) return null;
    if (this.press.source === 'touch' && this.ring.hidden) this.ring.hidden = false;
    return this.press;
  }

  showMiningProgress(progress) {
    if (!this.press || this.press.source === 'mouse') return;
    const sweep = Math.round(progress * 360);
    if (sweep === this.sweep) return;
    this.sweep = sweep;
    const element = this.press.source === 'touch' ? this.ring : this.mineButton;
    element.style.setProperty('--sweep', sweep + 'deg');
  }

  setStick(x, y) {
    this.strafe = x;
    this.forward = -y;
    this.knob.style.transform = 'translate(' + 29 * x + 'px, ' + 29 * y + 'px)';
  }

  updateStick(event) {
    const rect = this.stick.getBoundingClientRect();
    const x = (event.clientX - rect.left - rect.width / 2) / (rect.width * 0.36);
    const y = (event.clientY - rect.top - rect.height / 2) / (rect.height * 0.36);
    const scale = Math.max(1, Math.hypot(x, y));
    this.setStick(x / scale, y / scale);
  }

  read() {
    const held = (a, b) => Number(this.keys.has(a) || this.keys.has(b));
    const input = {
      strafe: this.strafe + held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'),
      forward: this.forward + held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown'),
      jump: this.jumpQueued,
    };
    this.jumpQueued = false;
    return input;
  }
}
