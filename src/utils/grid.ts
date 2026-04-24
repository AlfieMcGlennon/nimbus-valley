// Grid — row-major 2-D storage backed by a typed or untyped array.
//
// The simulation stores per-tile fields (elevation, moisture, temperature, ...)
// in this structure. It is deliberately minimal: no iteration helpers that
// allocate, no functional transforms. The hot path is a nested for-loop.

export interface GridDims {
  width: number;
  height: number;
}

/** Immutable reading surface over grid data — passed to renderers and read-only consumers. */
export interface ReadonlyGrid<T> extends GridDims {
  get(x: number, y: number): T;
  inBounds(x: number, y: number): boolean;
}

export class Grid<T> implements ReadonlyGrid<T> {
  readonly width: number;
  readonly height: number;
  private readonly data: T[];

  constructor(width: number, height: number, fill: T) {
    if (width <= 0 || height <= 0) throw new Error(`Grid dims must be positive (${width}x${height})`);
    this.width = width;
    this.height = height;
    this.data = new Array<T>(width * height).fill(fill);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  /** Unchecked read. Callers outside hot loops should prefer inBounds() first. */
  get(x: number, y: number): T {
    // Non-null: Grid always has a T at every index because fill is typed T.
    return this.data[y * this.width + x]!;
  }

  set(x: number, y: number, value: T): void {
    this.data[y * this.width + x] = value;
  }

  fill(value: T): void {
    for (let i = 0; i < this.data.length; i++) this.data[i] = value;
  }

  /** Iterate once, callback receives (x, y, value). Single allocation of the callback closure. */
  forEach(fn: (x: number, y: number, value: T) => void): void {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        fn(x, y, this.data[y * this.width + x]!);
      }
    }
  }
}

/** Float32 grid — used for weather fields where memory and speed matter. */
export class FloatGrid implements ReadonlyGrid<number> {
  readonly width: number;
  readonly height: number;
  private readonly data: Float32Array;

  constructor(width: number, height: number, fill = 0) {
    if (width <= 0 || height <= 0) throw new Error(`FloatGrid dims must be positive (${width}x${height})`);
    this.width = width;
    this.height = height;
    this.data = new Float32Array(width * height);
    if (fill !== 0) this.data.fill(fill);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  get(x: number, y: number): number {
    return this.data[y * this.width + x]!;
  }

  set(x: number, y: number, value: number): void {
    this.data[y * this.width + x] = value;
  }

  fill(value: number): void {
    this.data.fill(value);
  }

  /** Return the raw buffer. Callers MUST NOT mutate via a stale reference across ticks. */
  get raw(): Float32Array {
    return this.data;
  }

  mean(): number {
    let sum = 0;
    for (let i = 0; i < this.data.length; i++) sum += this.data[i]!;
    return sum / this.data.length;
  }
}
