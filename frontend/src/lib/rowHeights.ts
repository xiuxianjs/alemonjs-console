// A Fenwick tree tracks measured heights. Both a resize and a scroll seek
// visit at most log2(n) nodes, even for a jump straight to the last row.
export class RowHeights {
  private readonly sums: Float64Array;
  private readonly sizes: Float64Array;

  readonly count: number;

  constructor(count: number, estimate: number, previous?: RowHeights) {
    this.count = count;
    this.sizes = new Float64Array(count).fill(estimate);
    if (previous) this.sizes.set(previous.sizes.subarray(0, count));
    this.sums = new Float64Array(count + 1);
    for (let i = 1; i <= count; i++) {
      this.sums[i] += this.sizes[i - 1];
      const parent = i + (i & -i);
      if (parent <= count) this.sums[parent] += this.sums[i];
    }
  }

  measure(index: number, height: number) {
    if (index < 0 || index >= this.count || !(height > 0) || !Number.isFinite(height)) return false;
    const delta = height - this.sizes[index];
    if (!delta) return false;
    this.sizes[index] = height;
    for (let i = index + 1; i <= this.count; i += i & -i) this.sums[i] += delta;
    return true;
  }

  offset(end: number) {
    let sum = 0;
    for (let i = Math.min(end, this.count); i > 0; i -= i & -i) sum += this.sums[i];
    return sum;
  }

  // First row whose bottom reaches the requested coordinate.
  indexAt(y: number) {
    let index = 0;
    for (let bit = 1 << (31 - Math.clz32(this.count)); bit > 0; bit >>>= 1) {
      const next = index + bit;
      if (next <= this.count && this.sums[next] < y) {
        index = next;
        y -= this.sums[next];
      }
    }
    return Math.min(index, Math.max(0, this.count - 1));
  }
}
