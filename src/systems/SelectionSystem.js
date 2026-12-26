/**
 * AQUARIA — Stage 3: Fish Selection & Hit-Testing System
 * Performs silhouette-aware hit testing (front-to-back, honoring adaptive low
 * quality visibility) and manages selected fish state with clean listener updates.
 */

export class SelectionSystem {
  /**
   * @param {import('./FishSystem.js').FishSystem} fishSystem
   * @param {(fish: import('../entities/Fish.js').Fish | null) => void} [onChange]
   */
  constructor(fishSystem, onChange = null) {
    this.fishSystem = fishSystem;
    this.onChange = onChange;
    /** @type {import('../entities/Fish.js').Fish | null} */
    this.selectedFish = null;
  }

  /**
   * Test canvas coordinates (x, y) against visible fish from foreground to background.
   */
  hitTest(x, y, qualityTier) {
    const primary = this.fishSystem.primaryFish;
    for (let i = primary.length - 1; i >= 0; i--) {
      if (primary[i].hitTest(x, y)) return primary[i];
    }

    const back = this.fishSystem.backFish;
    const backLimit =
      qualityTier === 'low' ? Math.max(2, back.length - 2) : back.length;
    for (let i = backLimit - 1; i >= 0; i--) {
      if (back[i].hitTest(x, y)) return back[i];
    }

    return null;
  }

  /**
   * Handle a pointer tap/click on the canvas.
   * Returns:
   * - 'selected' if a new fish was selected
   * - 'deselected' if the already-selected fish was clicked again
   * - 'empty' if empty water was clicked (caller should drop food!)
   */
  handlePointer(x, y, qualityTier) {
    const hit = this.hitTest(x, y, qualityTier);
    if (!hit) {
      return 'empty';
    }

    if (hit === this.selectedFish) {
      this.select(null);
      return 'deselected';
    }

    this.select(hit);
    return 'selected';
  }

  select(fish) {
    if (this.selectedFish === fish) return;
    this.selectedFish = fish;
    if (this.onChange) {
      this.onChange(fish);
    }
  }

  clear() {
    this.select(null);
  }
}
