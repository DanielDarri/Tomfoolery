// Grid pathfinding for bots on big maps.
// The floor is split into CELL-sized squares; a square is blocked if any collider covers it
// (inflated by the fighter radius). A* finds a path; bots steer toward the farthest
// waypoint they can walk to in a straight line.

const CELL = 1;

export class NavGrid {
  constructor(colliders, half, radius = 0.55) {
    this.half = half;
    this.n = Math.ceil((half * 2) / CELL);
    const n = this.n;
    this.blocked = new Uint8Array(n * n);
    for (const b of colliders) {
      if (b.max.y < 0.3) continue;
      const x0 = this.cx(b.min.x - radius), x1 = this.cx(b.max.x + radius);
      const z0 = this.cx(b.min.z - radius), z1 = this.cx(b.max.z + radius);
      for (let z = Math.max(0, z0); z <= Math.min(n - 1, z1); z++) {
        for (let x = Math.max(0, x0); x <= Math.min(n - 1, x1); x++) this.blocked[z * n + x] = 1;
      }
    }
    this.g = new Float32Array(n * n);
    this.from = new Int32Array(n * n);
    this.seen = new Uint32Array(n * n); // generation stamps, so arrays need no clearing
    this.gen = 0;
  }

  cx(v) { return Math.floor((v + this.half) / CELL); }
  center(i) { return [(i % this.n) * CELL - this.half + CELL / 2, Math.floor(i / this.n) * CELL - this.half + CELL / 2]; }
  free(x, z) { return x >= 0 && z >= 0 && x < this.n && z < this.n && !this.blocked[z * this.n + x]; }

  /** Nearest walkable cell to a world point (spiral search). */
  nearestFree(wx, wz) {
    const x = this.cx(wx), z = this.cx(wz);
    if (this.free(x, z)) return z * this.n + x;
    for (let r = 1; r < 8; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          if (this.free(x + dx, z + dz)) return (z + dz) * this.n + x + dx;
        }
      }
    }
    return -1;
  }

  /** Can a fighter walk straight from a to b? (samples the grid every half cell) */
  walkable(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(d / (CELL * 0.5));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (!this.free(this.cx(ax + (bx - ax) * t), this.cx(az + (bz - az) * t))) return false;
    }
    return true;
  }

  /** A* from world point to world point. Returns a list of [x, z] waypoints (excluding the start), or null. */
  path(ax, az, bx, bz) {
    const n = this.n;
    const start = this.nearestFree(ax, az), goal = this.nearestFree(bx, bz);
    if (start < 0 || goal < 0) return null;
    if (start === goal) return [[bx, bz]];
    const gen = ++this.gen;
    const [gx, gz] = [goal % n, Math.floor(goal / n)];
    const h = (i) => {
      const dx = Math.abs((i % n) - gx), dz = Math.abs(Math.floor(i / n) - gz);
      return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
    };
    const heap = new MinHeap();
    this.g[start] = 0;
    this.from[start] = -1;
    this.seen[start] = gen;
    heap.push(start, h(start));
    let found = false, expanded = 0;
    while (heap.size && expanded < 6000) {
      const cur = heap.pop();
      if (cur === goal) { found = true; break; }
      expanded++;
      const x = cur % n, z = Math.floor(cur / n);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = x + dx, nz = z + dz;
          if (!this.free(nx, nz)) continue;
          if (dx && dz && (!this.free(x + dx, z) || !this.free(x, z + dz))) continue; // no corner cutting
          const ni = nz * n + nx;
          const ng = this.g[cur] + (dx && dz ? 1.414 : 1);
          if (this.seen[ni] === gen && ng >= this.g[ni]) continue;
          this.seen[ni] = gen;
          this.g[ni] = ng;
          this.from[ni] = cur;
          heap.push(ni, ng + h(ni));
        }
      }
    }
    if (!found) return null;
    const out = [];
    for (let i = goal; i !== start && i >= 0; i = this.from[i]) out.push(this.center(i));
    out.reverse();
    out[out.length - 1] = [bx, bz];
    return out;
  }
}

class MinHeap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(item, pri) {
    const k = this.k, v = this.v;
    let i = k.length;
    k.push(item); v.push(pri);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (v[p] <= pri) break;
      k[i] = k[p]; v[i] = v[p];
      i = p;
    }
    k[i] = item; v[i] = pri;
  }
  pop() {
    const k = this.k, v = this.v;
    const top = k[0];
    const li = k.pop(), lv = v.pop();
    if (k.length) {
      let i = 0;
      const n = k.length;
      while (true) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && v[c + 1] < v[c]) c++;
        if (v[c] >= lv) break;
        k[i] = k[c]; v[i] = v[c];
        i = c;
      }
      k[i] = li; v[i] = lv;
    }
    return top;
  }
}
