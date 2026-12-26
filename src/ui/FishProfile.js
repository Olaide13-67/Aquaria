/**
 * AQUARIA — Stage 3: Minimal Glass Fish Profile Panel
 * Renders grounded species details and individual stats for the currently
 * selected fish, with zero per-frame DOM thrashing and safe textContent bindings.
 */

export class FishProfile {
  /**
   * @param {HTMLElement} container
   * @param {() => void} onClose
   */
  constructor(container, onClose) {
    this.container = container;
    this.onClose = onClose;
    this._currentFish = null;

    this.root = this._buildDom();
    this.container.appendChild(this.root);

    // Prevent clicks/taps inside the profile panel from falling through to the canvas.
    this.root.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
    });
  }

  _buildDom() {
    const panel = document.createElement('aside');
    panel.className = 'fish-profile';
    panel.id = 'fish-profile';
    panel.setAttribute('aria-label', 'Selected fish profile');
    panel.setAttribute('aria-hidden', 'true');

    // Header row: name + close button
    const header = document.createElement('div');
    header.className = 'profile-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'profile-title-wrap';

    this.nameEl = document.createElement('h2');
    this.nameEl.className = 'profile-name';

    this.speciesEl = document.createElement('p');
    this.speciesEl.className = 'profile-species';

    titleWrap.appendChild(this.nameEl);
    titleWrap.appendChild(this.speciesEl);

    this.closeBtn = document.createElement('button');
    this.closeBtn.type = 'button';
    this.closeBtn.className = 'profile-close';
    this.closeBtn.id = 'btn-profile-close';
    this.closeBtn.setAttribute('aria-label', 'Close fish profile');
    this.closeBtn.title = 'Close profile (Esc)';
    this.closeBtn.textContent = '\u00D7';
    this.closeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.onClose();
    });

    header.appendChild(titleWrap);
    header.appendChild(this.closeBtn);

    // Compact grounded metric strip (Size · Swim speed · Layer)
    const stats = document.createElement('div');
    stats.className = 'profile-stats';

    const sizeCell = this._createStat('Size');
    this.sizeVal = sizeCell.value;
    const speedCell = this._createStat('Speed');
    this.speedVal = speedCell.value;
    const layerCell = this._createStat('Layer');
    this.layerVal = layerCell.value;

    stats.appendChild(sizeCell.wrap);
    stats.appendChild(speedCell.wrap);
    stats.appendChild(layerCell.wrap);

    // Short description
    this.descEl = document.createElement('p');
    this.descEl.className = 'profile-description';

    // Distinctive characteristics list
    this.traitsList = document.createElement('ul');
    this.traitsList.className = 'profile-traits';

    panel.appendChild(header);
    panel.appendChild(stats);
    panel.appendChild(this.descEl);
    panel.appendChild(this.traitsList);

    return panel;
  }

  _createStat(labelText) {
    const wrap = document.createElement('div');
    wrap.className = 'profile-stat';

    const label = document.createElement('span');
    label.className = 'profile-stat-label';
    label.textContent = labelText;

    const value = document.createElement('span');
    value.className = 'profile-stat-value tabular';

    wrap.appendChild(label);
    wrap.appendChild(value);
    return { wrap, value };
  }

  /**
   * Show and populate the profile panel for the selected fish, or hide when null.
   * Uses textContent exclusively (safe DOM binding).
   */
  update(fish) {
    this._currentFish = fish;
    if (!fish) {
      this.root.classList.remove('is-open');
      this.root.setAttribute('aria-hidden', 'true');
      return;
    }

    const sp = fish.species;
    this.nameEl.textContent = fish.name;
    this.speciesEl.textContent = sp.name;

    // Grounded measurements derived directly from each fish instance's real parameters.
    const displaySize = Math.round(fish.effectiveSize);
    const displaySpeed = Math.round(fish.baseSpeed);
    this.sizeVal.textContent = `${displaySize} px`;
    this.speedVal.textContent = `${displaySpeed} px/s`;
    this.layerVal.textContent = fish.layer === 'back' ? 'Background' : 'Midground';

    this.descEl.textContent = sp.description || '';

    // Rebuild concise traits list cleanly.
    this.traitsList.textContent = '';
    const traits = sp.characteristics || [];
    for (let i = 0; i < traits.length; i++) {
      const li = document.createElement('li');
      li.textContent = traits[i];
      this.traitsList.appendChild(li);
    }

    this.root.classList.add('is-open');
    this.root.setAttribute('aria-hidden', 'false');
  }

  get currentFish() {
    return this._currentFish;
  }

  dispose() {
    this.root.remove();
  }
}
