import './styles.css';
import { GameState, HexCoord, HexType } from './types';
import { HexGridRenderer } from './hexGrid';
import { createGame, getGame, extendMycelium, undoMove, resetGame, findPath } from './api';
import { coordKey, findPathAStar, PixelCoord } from './hexUtils';

type MessageType = 'info' | 'success' | 'error';

interface GameUI {
  hexContainer: HTMLElement;
  panelContainer: HTMLElement;
}

export class FungiGame {
  private ui: GameUI;
  private gameState: GameState | null = null;
  private hexGrid: HexGridRenderer;
  private selectedLevel = 1;
  private message: { text: string; type: MessageType } | null = null;
  private tooltipEl: HTMLElement | null = null;
  private messageTimeout: any = null;
  private isProcessing = false;
  private previewPathCoord: HexCoord | null = null;

  private replayState = {
    isActive: false,
    currentStep: 0,
    isPlaying: false,
    playInterval: null as any,
    playSpeed: 800,
    originalGameState: null as GameState | null,
    replayGrid: null as HexGridRenderer | null,
  };

  constructor() {
    const hexContainer = document.getElementById('hex-container')!;
    const panelContainer = document.getElementById('panel-container')!;

    this.ui = { hexContainer, panelContainer };

    this.hexGrid = new HexGridRenderer({
      container: hexContainer,
      size: 38,
      onCellClick: (coord) => this.handleCellClick(coord),
      onCellHover: (coord, pixel) => this.handleCellHover(coord, pixel),
    });

    this.initUI();
  }

  private initUI(): void {
    this.renderPanel();
    this.startNewGame(this.selectedLevel);
  }

  private renderPanel(): void {
    this.ui.panelContainer.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'app-header';
    header.innerHTML = `
      <h1>🍄 真菌网络扩增</h1>
      <div class="subtitle">用最少步数连接所有腐木营养源</div>
    `;
    document.getElementById('app-header')!.innerHTML = '';
    document.getElementById('app-header')!.appendChild(header);

    const levelSection = this.createLevelSection();
    this.ui.panelContainer.appendChild(levelSection);

    if (this.message) {
      const msgBox = document.createElement('div');
      msgBox.className = `message-box message-${this.message.type}`;
      msgBox.textContent = this.message.text;
      this.ui.panelContainer.appendChild(msgBox);
    }

    if (this.gameState) {
      const statsSection = this.createStatsSection();
      this.ui.panelContainer.appendChild(statsSection);

      const controlsSection = this.createControlsSection();
      this.ui.panelContainer.appendChild(controlsSection);

      const legendSection = this.createLegendSection();
      this.ui.panelContainer.appendChild(legendSection);
    }

    if (this.gameState?.status === 'won') {
      this.showWinModal();
    }
  }

  private createLevelSection(): HTMLElement {
    const section = document.createElement('div');
    section.innerHTML = `<div class="section-title">选择关卡</div>`;

    const levelSelector = document.createElement('div');
    levelSelector.className = 'level-selector';

    for (let i = 1; i <= 5; i++) {
      const btn = document.createElement('button');
      btn.className = `level-btn${i === this.selectedLevel ? ' active' : ''}`;
      btn.textContent = String(i);
      btn.onclick = () => {
        this.selectedLevel = i;
        this.startNewGame(i);
      };
      levelSelector.appendChild(btn);
    }

    section.appendChild(levelSelector);
    return section;
  }

  private createStatsSection(): HTMLElement {
    const section = document.createElement('div');

    section.innerHTML = `<div class="section-title">游戏进度</div>`;

    const grid = document.createElement('div');
    grid.className = 'stats-grid';

    const progress = this.gameState!.nutrients.length > 0
      ? (this.gameState!.connectedNutrients.length / this.gameState!.nutrients.length) * 100
      : 0;

    const stepsRatio = this.gameState!.steps / Math.max(1, this.gameState!.optimalSteps);
    let stepsClass = '';
    if (stepsRatio <= 1.2) stepsClass = '';
    else if (stepsRatio <= 1.5) stepsClass = 'warning';
    else stepsClass = 'danger';

    grid.innerHTML = `
      <div class="stat-card">
        <div class="stat-label">当前步数</div>
        <div class="stat-value ${stepsClass}">${this.gameState!.steps}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">最优步数</div>
        <div class="stat-value info">${this.gameState!.optimalSteps}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">营养源</div>
        <div class="stat-value">${this.gameState!.connectedNutrients.length}/${this.gameState!.nutrients.length}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">关卡</div>
        <div class="stat-value info">${this.gameState!.level}</div>
      </div>
    `;

    section.appendChild(grid);

    const progressWrap = document.createElement('div');
    progressWrap.style.marginBottom = '24px';
    progressWrap.innerHTML = `
      <div style="display: flex; justify-content: space-between; font-size: 12px; color: #8a8a9a; margin-bottom: 4px;">
      <span>连接进度</span>
      <span>${Math.round(progress)}%</span>
    </div>
    <div class="progress-bar">
      <div class="progress-fill" style="width: ${progress}%"></div>
    </div>
    `;
    section.appendChild(progressWrap);

    return section;
  }

  private createControlsSection(): HTMLElement {
    const section = document.createElement('div');
    section.innerHTML = `<div class="section-title">操作</div>`;

    const controls = document.createElement('div');
    controls.className = 'controls';

    const undoBtn = document.createElement('button');
    undoBtn.className = 'btn btn-secondary';
    undoBtn.innerHTML = '↩️ 撤销上一步';
    undoBtn.disabled = this.gameState!.myceliumCells.length <= 1 || this.isProcessing;
    undoBtn.onclick = () => this.handleUndo();
    controls.appendChild(undoBtn);

    const resetBtn = document.createElement('button');
    resetBtn.className = 'btn btn-secondary';
    resetBtn.innerHTML = '🔄 重置关卡';
    resetBtn.disabled = this.isProcessing;
    resetBtn.onclick = () => this.handleReset();
    controls.appendChild(resetBtn);

    const newGameBtn = document.createElement('button');
    newGameBtn.className = 'btn btn-primary';
    newGameBtn.innerHTML = '🎮 新游戏';
    newGameBtn.onclick = () => this.startNewGame(this.selectedLevel);
    controls.appendChild(newGameBtn);

    section.appendChild(controls);
    return section;
  }

  private createLegendSection(): HTMLElement {
    const section = document.createElement('div');
    section.innerHTML = `<div class="section-title">图例说明</div>`;

    const legend = document.createElement('div');
    legend.className = 'legend';
    legend.innerHTML = `
      <div class="legend-item">
        <div class="legend-color" style="background: #5fa8d3;"></div>
        <div class="legend-text">🏠 菌丝起点（菌落）</div>
      </div>
      <div class="legend-item">
        <div class="legend-color" style="background: #6ab04c;"></div>
        <div class="legend-text">🍄 菌丝区域</div>
      </div>
      <div class="legend-item">
        <div class="legend-color" style="background: #c68642;"></div>
        <div class="legend-text">🪵 腐木营养源（需连接）</div>
      </div>
      <div class="legend-item">
        <div class="legend-color" style="background: #8b0000;"></div>
        <div class="legend-text">☢️ 重金属污染区（禁止）</div>
      </div>
      <div class="legend-item">
        <div class="legend-color" style="background: #2a2a4a; border: 1px dashed #7ed957;"></div>
        <div class="legend-text">⬜ 可蔓延区域（虚线框）</div>
      </div>
    `;

    section.appendChild(legend);
    return section;
  }

  private showWinModal(): void {
    if (document.querySelector('.win-modal')) return;

    const modal = document.createElement('div');
    modal.className = 'win-modal';

    const steps = this.gameState!.steps;
    const optimal = this.gameState!.optimalSteps;
    const ratio = steps / optimal;

    let stars = 3;
    let starText = '⭐⭐⭐';
    if (ratio > 1.5) {
      stars = 1;
      starText = '⭐☆☆';
    } else if (ratio > 1.2) {
      stars = 2;
      starText = '⭐⭐☆';
    }

    modal.innerHTML = `
      <div class="win-modal-content">
        <div class="win-title">🎉 连接成功！</div>
        <div style="margin: 16px 0;">${starText.split('').map((s, i) => `<span class="star ${s === '⭐' ? 'filled' : ''}" style="animation-delay: ${i * 0.15}s">${s}</span>`).join('')}</div>
        <div class="win-stats">
          <div class="win-stat">
            <div class="win-stat-label">你的步数</div>
            <div class="win-stat-value">${steps}</div>
          </div>
          <div class="win-stat">
            <div class="win-stat-label">最优步数</div>
            <div class="win-stat-value">${optimal}</div>
          </div>
        </div>
        <div style="color: #8a8a9a; font-size: 13px; margin-bottom: 24px;">
          ${stars === 3 ? '完美！你找到了最优解！' : stars === 2 ? '表现不错，还能更优！' : '再接再厉，寻找更短的路径！'}
        </div>
        <div style="display: flex; gap: 10px; flex-direction: column;">
          <button class="btn btn-primary" id="replay-review-btn">🎬 查看复盘</button>
          ${this.selectedLevel < 5 ? `<button class="btn btn-secondary" id="next-level-btn">🚀 下一关</button>` : ''}
          <button class="btn btn-secondary" id="replay-btn">🔄 再玩一次</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const nextBtn = modal.querySelector('#next-level-btn');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
      document.body.removeChild(modal);
      this.selectedLevel = Math.min(5, this.selectedLevel + 1);
      this.startNewGame(this.selectedLevel);
    });
    }

    const replayBtn = modal.querySelector('#replay-btn')!;
    replayBtn.addEventListener('click', () => {
      document.body.removeChild(modal);
      this.startNewGame(this.selectedLevel);
    });

    const replayReviewBtn = modal.querySelector('#replay-review-btn')!;
    replayReviewBtn.addEventListener('click', () => {
      document.body.removeChild(modal);
      this.startReplay();
    });
  }

  private async startNewGame(level: number): Promise<void> {
    this.setProcessing(true);
    this.showMessage('正在生成新地图...', 'info');

    try {
      this.gameState = await createGame(level);
      this.hexGrid.setGameState(this.gameState);
      this.showMessage(`第 ${level} 关开始！连接所有腐木营养源`, 'success');
      this.renderPanel();
    } catch (e) {
      this.showMessage('创建游戏失败：' + (e instanceof Error ? e.message : '未知错误'), 'error');
    } finally {
      this.setProcessing(false);
    }
  }

  private async handleCellClick(coord: HexCoord): Promise<void> {
    if (this.isProcessing || !this.gameState || this.gameState.status !== 'playing') return;

    const key = coordKey(coord);
    const cell = this.gameState.cells[key];
    if (!cell) return;

    if (cell.type === HexType.POLLUTED) {
      this.showMessage('⚠️ 不能蔓延到重金属污染区！', 'error');
      return;
    }

    this.setProcessing(true);

    try {
      this.gameState = await extendMycelium(this.gameState.id, coord);
      this.hexGrid.setGameState(this.gameState);
      this.hexGrid.showPathPreview(null);
      this.previewPathCoord = null;

      if (this.gameState.status === 'won') {
        this.showMessage('🎊 恭喜！成功连接所有营养源！', 'success');
      } else if (cell.type === HexType.NUTRIENT && cell.nutrientId && this.gameState.connectedNutrients.includes(cell.nutrientId)) {
        this.showMessage('✅ 成功连接一个营养源！', 'success');
      }

      this.renderPanel();
    } catch (e) {
      this.showMessage(e instanceof Error ? e.message : '操作失败', 'error');
    } finally {
      this.setProcessing(false);
    }
  }

  private handleCellHover(coord: HexCoord | null, pixel: PixelCoord | null): void {
    if (!this.gameState) return;

    if (this.tooltipEl) {
      this.tooltipEl.remove();
      this.tooltipEl = null;
    }

    if (!coord || !pixel) {
      this.hexGrid.showPathPreview(null);
      this.previewPathCoord = null;
      return;
    }

    const key = coordKey(coord);
    const cell = this.gameState.cells[key];
    if (!cell) return;

    const myceliumSet = new Set(this.gameState.myceliumCells.map(coordKey));
    if (!myceliumSet.has(key)) {
      if (cell.type !== HexType.POLLUTED) {
        const fromCoord = this.gameState.myceliumCells[this.gameState.myceliumCells.length - 1];
        const path = findPathAStar(fromCoord, coord, this.gameState.cells, this.gameState.gridRadius, [HexType.POLLUTED]);
        if (path) {
          this.hexGrid.showPathPreview(path);
          this.previewPathCoord = coord;

          this.tooltipEl = document.createElement('div');
          this.tooltipEl.className = 'hex-tooltip';
          this.tooltipEl.style.left = `${pixel.x}px`;
          this.tooltipEl.style.top = `${pixel.y}px`;
          const cellName = this.getCellDisplayName(cell);
          const reachable = this.hexGrid['reachableKeys']?.has(key) ? '（可直接蔓延）' : '';
          this.tooltipEl.textContent = `${cellName} ${reachable} • 路径长度: ${path.length - 1} 步`;
          document.body.appendChild(this.tooltipEl);
        }
      }
    }
  }

  private getCellDisplayName(cell: any): string {
    switch (cell.type) {
      case HexType.EMPTY: return '空白区域';
      case HexType.NUTRIENT: return '🪵 腐木营养源';
      case HexType.POLLUTED: return '☢️ 污染区';
      case HexType.MYCELIUM: return '🍄 菌丝区';
      case HexType.START: return '🏠 起点菌落';
      default: return '未知';
    }
  }

  private async handleUndo(): Promise<void> {
    if (!this.gameState) return;
    this.setProcessing(true);

    try {
      this.gameState = await undoMove(this.gameState.id);
      this.hexGrid.setGameState(this.gameState);
      this.hexGrid.showPathPreview(null);
      this.showMessage('↩️ 已撤销上一步', 'info');
      this.renderPanel();
    } catch (e) {
      this.showMessage(e instanceof Error ? e.message : '撤销失败', 'error');
    } finally {
      this.setProcessing(false);
    }
  }

  private async handleReset(): Promise<void> {
    if (!this.gameState) return;
    this.setProcessing(true);
    this.showMessage('正在重置...', 'info');

    try {
      this.gameState = await resetGame(this.gameState.id);
      this.hexGrid.setGameState(this.gameState);
      this.hexGrid.showPathPreview(null);
      this.showMessage('🔄 关卡已重置', 'info');
      this.renderPanel();
    } catch (e) {
      this.showMessage(e instanceof Error ? e.message : '重置失败', 'error');
    } finally {
      this.setProcessing(false);
    }
  }

  private showMessage(text: string, type: MessageType = 'info'): void {
    this.message = { text, type };
    if (this.messageTimeout) {
      clearTimeout(this.messageTimeout);
    }
    this.renderPanel();

    if (!(type === 'success' && this.gameState?.status === 'won')) {
      this.messageTimeout = setTimeout(() => {
        this.message = null;
        this.renderPanel();
      }, 3000);
    }
  }

  private setProcessing(processing: boolean): void {
    this.isProcessing = processing;
    if (processing || this.gameState) {
      this.renderPanel();
    }
  }

  private startReplay(): void {
    if (!this.gameState) return;

    this.replayState.originalGameState = JSON.parse(JSON.stringify(this.gameState));
    this.replayState.isActive = true;
    this.replayState.currentStep = 0;
    this.replayState.isPlaying = false;

    const modal = document.createElement('div');
    modal.className = 'replay-modal';
    modal.id = 'replay-modal';

    const totalSteps = this.gameState.myceliumCells.length - 1;

    modal.innerHTML = `
      <div class="replay-modal-content">
        <div class="replay-header">
          <div class="replay-title">🎬 本局复盘</div>
          <div class="replay-subtitle">第 ${this.gameState.level} 关 · 共 ${totalSteps} 步</div>
          <button class="replay-close-btn" id="replay-close-btn">✕</button>
        </div>
        <div class="replay-body">
          <div id="replay-hex-container" class="replay-hex-container"></div>
          <div class="replay-sidebar">
            <div class="replay-info-card">
              <div class="replay-info-label">当前步数</div>
              <div class="replay-info-value" id="replay-current-step">0</div>
              <div class="replay-info-divider">/</div>
              <div class="replay-info-label">总步数</div>
              <div class="replay-info-value" id="replay-total-steps">${totalSteps}</div>
            </div>
            <div class="replay-info-card">
              <div class="replay-info-label">最优步数</div>
              <div class="replay-info-value info">${this.gameState.optimalSteps}</div>
            </div>
            <div class="replay-info-card">
              <div class="replay-info-label">已连接营养源</div>
              <div class="replay-info-value" id="replay-nutrient-count">0/${this.gameState.nutrients.length}</div>
            </div>
            <div class="replay-legend">
              <div class="section-title">步骤说明</div>
              <div id="replay-step-description" class="replay-step-description">点击播放按钮开始复盘</div>
            </div>
          </div>
        </div>
        <div class="replay-controls">
          <button class="replay-control-btn" id="replay-speed-btn" title="播放速度">1x</button>
          <button class="replay-control-btn" id="replay-first-btn" title="跳到开始">⏮</button>
          <button class="replay-control-btn" id="replay-prev-btn" title="上一步">◀</button>
          <button class="replay-control-btn replay-play-btn" id="replay-play-btn" title="播放">▶</button>
          <button class="replay-control-btn" id="replay-next-btn" title="下一步">▶</button>
          <button class="replay-control-btn" id="replay-last-btn" title="跳到结尾">⏭</button>
        </div>
        <div class="replay-progress">
          <input type="range" id="replay-slider" min="0" max="${totalSteps}" value="0" step="1">
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const replayContainer = modal.querySelector('#replay-hex-container') as HTMLElement;
    this.replayState.replayGrid = new HexGridRenderer({
      container: replayContainer,
      size: 32,
    });

    this.renderReplayStep(0);

    this.bindReplayControls(modal);
  }

  private bindReplayControls(modal: HTMLElement): void {
    const playBtn = modal.querySelector('#replay-play-btn') as HTMLButtonElement;
    const prevBtn = modal.querySelector('#replay-prev-btn') as HTMLButtonElement;
    const nextBtn = modal.querySelector('#replay-next-btn') as HTMLButtonElement;
    const firstBtn = modal.querySelector('#replay-first-btn') as HTMLButtonElement;
    const lastBtn = modal.querySelector('#replay-last-btn') as HTMLButtonElement;
    const speedBtn = modal.querySelector('#replay-speed-btn') as HTMLButtonElement;
    const closeBtn = modal.querySelector('#replay-close-btn') as HTMLButtonElement;
    const slider = modal.querySelector('#replay-slider') as HTMLInputElement;

    const speeds = [400, 800, 1200, 2000];
    const speedLabels = ['2x', '1x', '0.5x', '0.25x'];
    let speedIndex = 1;

    playBtn.addEventListener('click', () => {
      if (this.replayState.isPlaying) {
        this.pauseReplay();
        playBtn.textContent = '▶';
        playBtn.title = '播放';
      } else {
        this.playReplay();
        playBtn.textContent = '⏸';
        playBtn.title = '暂停';
      }
    });

    prevBtn.addEventListener('click', () => this.prevStep());
    nextBtn.addEventListener('click', () => this.nextStep());
    firstBtn.addEventListener('click', () => this.goToStep(0));
    lastBtn.addEventListener('click', () => {
      const totalSteps = this.replayState.originalGameState!.myceliumCells.length - 1;
      this.goToStep(totalSteps);
    });

    speedBtn.addEventListener('click', () => {
      speedIndex = (speedIndex + 1) % speeds.length;
      this.replayState.playSpeed = speeds[speedIndex];
      speedBtn.textContent = speedLabels[speedIndex];
    });

    slider.addEventListener('input', (e) => {
      const step = parseInt((e.target as HTMLInputElement).value);
      this.goToStep(step);
    });

    closeBtn.addEventListener('click', () => this.closeReplay());

    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        this.closeReplay();
      }
    });
  }

  private createReplayState(stepIndex: number): GameState {
    const original = this.replayState.originalGameState!;
    const state = JSON.parse(JSON.stringify(original)) as GameState;

    const cellsToShow = state.myceliumCells.slice(0, stepIndex + 1);
    state.myceliumCells = cellsToShow;
    state.steps = stepIndex;

    for (const key of Object.keys(state.cells)) {
      const cell = state.cells[key];
      if (cell.type === HexType.MYCELIUM) {
        cell.type = HexType.EMPTY;
      }
    }

    const connectedNutrients: string[] = [];
    for (let i = 1; i <= stepIndex; i++) {
      const coord = original.myceliumCells[i];
      const key = coordKey(coord);
      const cell = state.cells[key];
      if (cell) {
        if (cell.nutrientId) {
          connectedNutrients.push(cell.nutrientId);
        }
        if (cell.type !== HexType.START) {
          cell.type = HexType.MYCELIUM;
        }
      }
    }

    state.connectedNutrients = connectedNutrients;

    return state;
  }

  private renderReplayStep(stepIndex: number): void {
    if (!this.replayState.replayGrid || !this.replayState.originalGameState) return;

    this.replayState.currentStep = stepIndex;
    const replayState = this.createReplayState(stepIndex);
    this.replayState.replayGrid.setGameState(replayState);

    const currentStepEl = document.getElementById('replay-current-step');
    const nutrientCountEl = document.getElementById('replay-nutrient-count');
    const stepDescEl = document.getElementById('replay-step-description');
    const slider = document.getElementById('replay-slider') as HTMLInputElement;

    if (currentStepEl) currentStepEl.textContent = String(stepIndex);
    if (slider) slider.value = String(stepIndex);
    if (nutrientCountEl) {
      nutrientCountEl.textContent = `${replayState.connectedNutrients.length}/${replayState.nutrients.length}`;
    }

    if (stepDescEl) {
      if (stepIndex === 0) {
        stepDescEl.textContent = '🏠 初始状态：菌丝从起点开始';
      } else {
        const coord = this.replayState.originalGameState.myceliumCells[stepIndex];
        const originalCell = this.replayState.originalGameState.cells[coordKey(coord)];
        const isNutrient = originalCell?.nutrientId;

        if (isNutrient) {
          const nutrientNum = replayState.connectedNutrients.length;
          stepDescEl.textContent = `第 ${stepIndex} 步：蔓延到 (${coord.q}, ${coord.r})，连接第 ${nutrientNum} 个营养源 🎉`;
        } else {
          stepDescEl.textContent = `第 ${stepIndex} 步：蔓延到 (${coord.q}, ${coord.r})`;
        }
      }
    }

    const totalSteps = this.replayState.originalGameState.myceliumCells.length - 1;
    if (stepIndex >= totalSteps && this.replayState.isPlaying) {
      this.pauseReplay();
      const playBtn = document.getElementById('replay-play-btn') as HTMLButtonElement;
      if (playBtn) {
        playBtn.textContent = '▶';
        playBtn.title = '播放';
      }
    }
  }

  private playReplay(): void {
    if (this.replayState.isPlaying) return;

    const totalSteps = this.replayState.originalGameState!.myceliumCells.length - 1;
    if (this.replayState.currentStep >= totalSteps) {
      this.replayState.currentStep = 0;
      this.renderReplayStep(0);
    }

    this.replayState.isPlaying = true;
    this.replayState.playInterval = setInterval(() => {
      const nextStep = this.replayState.currentStep + 1;
      if (nextStep <= totalSteps) {
        this.renderReplayStep(nextStep);
      } else {
        this.pauseReplay();
        const playBtn = document.getElementById('replay-play-btn') as HTMLButtonElement;
        if (playBtn) {
          playBtn.textContent = '▶';
          playBtn.title = '播放';
        }
      }
    }, this.replayState.playSpeed);
  }

  private pauseReplay(): void {
    this.replayState.isPlaying = false;
    if (this.replayState.playInterval) {
      clearInterval(this.replayState.playInterval);
      this.replayState.playInterval = null;
    }
  }

  private prevStep(): void {
    if (this.replayState.isPlaying) {
      this.pauseReplay();
      const playBtn = document.getElementById('replay-play-btn') as HTMLButtonElement;
      if (playBtn) {
        playBtn.textContent = '▶';
        playBtn.title = '播放';
      }
    }
    const newStep = Math.max(0, this.replayState.currentStep - 1);
    this.renderReplayStep(newStep);
  }

  private nextStep(): void {
    if (this.replayState.isPlaying) {
      this.pauseReplay();
      const playBtn = document.getElementById('replay-play-btn') as HTMLButtonElement;
      if (playBtn) {
        playBtn.textContent = '▶';
        playBtn.title = '播放';
      }
    }
    const totalSteps = this.replayState.originalGameState!.myceliumCells.length - 1;
    const newStep = Math.min(totalSteps, this.replayState.currentStep + 1);
    this.renderReplayStep(newStep);
  }

  private goToStep(step: number): void {
    if (this.replayState.isPlaying) {
      this.pauseReplay();
      const playBtn = document.getElementById('replay-play-btn') as HTMLButtonElement;
      if (playBtn) {
        playBtn.textContent = '▶';
        playBtn.title = '播放';
      }
    }
    const totalSteps = this.replayState.originalGameState!.myceliumCells.length - 1;
    const clampedStep = Math.max(0, Math.min(totalSteps, step));
    this.renderReplayStep(clampedStep);
  }

  private closeReplay(): void {
    this.pauseReplay();
    this.replayState.isActive = false;

    if (this.replayState.replayGrid) {
      this.replayState.replayGrid.destroy();
      this.replayState.replayGrid = null;
    }

    const modal = document.getElementById('replay-modal');
    if (modal && modal.parentNode) {
      modal.parentNode.removeChild(modal);
    }

    this.replayState.originalGameState = null;
  }
}
