// RAM Guard – Apple Fluid Interfaces Spring & Gesture Physics (Zero Dependencies)
// Based on WWDC "Designing Fluid Interfaces":
// - Designer-friendly parameters: dampingRatio (1.0 = critically damped, ~0.8 = momentum bounce) + response (seconds)
// - Velocity-preserving re-targeting (interruptible mid-flight with zero discontinuity)
// - Exponential momentum projection & progressive rubber-band boundary resistance

(() => {
  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Apple's exact projection formula: current + (v / 1000) * d / (1 - d)
  function project(initialVelocityPxPerSec, decelerationRate = 0.996) {
    return (initialVelocityPxPerSec / 1000) * decelerationRate / (1 - decelerationRate);
  }

  // Progressive rubber-band resistance past a boundary
  function rubberband(overshoot, dimension = 300, constant = 0.55) {
    if (dimension <= 0) return 0;
    return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
  }

  // Interruptible 1D Spring with Apple (dampingRatio, response) parameters
  class AppleSpring {
    constructor({ value = 0, dampingRatio = 1.0, response = 0.35, onUpdate, onRest } = {}) {
      this.value = value;
      this.target = value;
      this.velocity = 0;
      this.dampingRatio = dampingRatio;
      this.response = response;
      this.onUpdate = onUpdate;
      this.onRest = onRest;
      this._raf = null;
      this._lastTime = 0;
    }

    set(value) {
      this.stop();
      this.value = value;
      this.target = value;
      this.velocity = 0;
      this.onUpdate?.(value);
    }

    to(target, { velocity, dampingRatio, response, onRest } = {}) {
      if (typeof dampingRatio === 'number') this.dampingRatio = dampingRatio;
      if (typeof response === 'number') this.response = response;
      if (typeof velocity === 'number') this.velocity = velocity;
      if (typeof onRest === 'function') this.onRest = onRest;
      this.target = target;

      if (prefersReducedMotion()) {
        this.value = target;
        this.velocity = 0;
        this.onUpdate?.(target);
        this.onRest?.();
        return;
      }

      if (!this._raf) {
        this._lastTime = performance.now();
        this._raf = requestAnimationFrame((t) => this._step(t));
      }
    }

    stop() {
      if (this._raf) {
        cancelAnimationFrame(this._raf);
        this._raf = null;
      }
    }

    _step(now) {
      const dt = Math.min((now - this._lastTime) / 1000, 0.04); // Clamp to avoid jump after tab sleep
      this._lastTime = now;

      // Convert Apple (dampingRatio, response) -> angular frequency omega & stiffness/damping
      const omega = (2 * Math.PI) / Math.max(this.response, 0.05);
      const stiffness = omega * omega;
      const damping = 2 * this.dampingRatio * omega;

      // Semi-implicit Euler integration in small substeps for rock-solid stability
      const substeps = 2;
      const h = dt / substeps;
      for (let i = 0; i < substeps; i++) {
        const displacement = this.value - this.target;
        const accel = -stiffness * displacement - damping * this.velocity;
        this.velocity += accel * h;
        this.value += this.velocity * h;
      }

      this.onUpdate?.(this.value);

      const settled =
        Math.abs(this.value - this.target) < 0.08 &&
        Math.abs(this.velocity) < 0.5;

      if (settled) {
        this.value = this.target;
        this.velocity = 0;
        this._raf = null;
        this.onUpdate?.(this.value);
        this.onRest?.();
      } else {
        this._raf = requestAnimationFrame((t) => this._step(t));
      }
    }
  }

  window.RAMGuardPhysics = {
    AppleSpring,
    project,
    rubberband,
    prefersReducedMotion
  };
})();
