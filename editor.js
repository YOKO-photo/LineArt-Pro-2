/**
 * LineArt Pro - Interactive Editor Engine
 * Manages Zoom, Pan, Manual Touch-ups (Brush/Eraser), and Undo/Redo history.
 */

class LineEditor {
  constructor(app) {
    this.app = app;
    
    // Zoom and Pan States
    this.zoomLevel = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.isPanning = false;
    this.startX = 0;
    this.startY = 0;
    
    // Editor Tools: 'pan', 'brush', 'eraser'
    this.currentTool = 'pan';
    this.brushSize = 4;
    this.isDrawing = false;
    
    // History Stack (limit to 15 states for memory)
    this.historyStack = [];
    this.redoStack = [];
    this.maxHistory = 15;
    
    // Track drawing coordinates
    this.lastDrawX = null;
    this.lastDrawY = null;
  }

  init() {
    this.setupEventListeners();
  }

  setupEventListeners() {
    const viewContainer = document.getElementById('workspace-views');
    
    // Mouse Down (for Panning & Drawing)
    viewContainer.addEventListener('mousedown', (e) => {
      if (!this.app.imageLoaded) return;
      
      const rect = viewContainer.getBoundingClientRect();
      const clientX = e.clientX - rect.left;
      const clientY = e.clientY - rect.top;
      
      // Determine active workspace layer coords
      if (this.currentTool === 'pan' || e.button === 1 || e.spaceKey) {
        this.isPanning = true;
        this.startX = e.clientX - this.panX;
        this.startY = e.clientY - this.panY;
        viewContainer.classList.add('cursor-pan-active');
      } else if (this.currentTool === 'brush' || this.currentTool === 'eraser') {
        this.isDrawing = true;
        this.saveHistoryState(); // Save state before edit
        
        const coords = this.getCanvasCoordinates(e);
        if (coords) {
          this.draw(coords.x, coords.y, false);
          this.lastDrawX = coords.x;
          this.lastDrawY = coords.y;
        }
      }
    });

    // Mouse Move
    window.addEventListener('mousemove', (e) => {
      if (this.isPanning) {
        this.panX = e.clientX - this.startX;
        this.panY = e.clientY - this.startY;
        this.applyTransforms();
      } else if (this.isDrawing) {
        const coords = this.getCanvasCoordinates(e);
        if (coords) {
          this.draw(coords.x, coords.y, true);
          this.lastDrawX = coords.x;
          this.lastDrawY = coords.y;
        }
      }
    });

    // Mouse Up
    window.addEventListener('mouseup', () => {
      if (this.isPanning) {
        this.isPanning = false;
        viewContainer.classList.remove('cursor-pan-active');
      }
      if (this.isDrawing) {
        this.isDrawing = false;
        this.lastDrawX = null;
        this.lastDrawY = null;
        
        // Notify Orchestrator to redraw / re-compose final preview
        this.app.composeFinalPreview();
      }
    });

    // Mouse Wheel (Zoom)
    viewContainer.addEventListener('wheel', (e) => {
      if (!this.app.imageLoaded) return;
      e.preventDefault();
      
      const zoomFactor = 1.1;
      const oldZoom = this.zoomLevel;
      
      if (e.deltaY < 0) {
        this.zoomLevel = Math.min(this.zoomLevel * zoomFactor, 10.0);
      } else {
        this.zoomLevel = Math.max(this.zoomLevel / zoomFactor, 0.1);
      }
      
      // Adjust panning so zoom is centered around the mouse pointer
      const rect = viewContainer.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      
      this.panX = mouseX - (mouseX - this.panX) * (this.zoomLevel / oldZoom);
      this.panY = mouseY - (mouseY - this.panY) * (this.zoomLevel / oldZoom);
      
      this.applyTransforms();
      this.updateZoomPercentage();
    }, { passive: false });
    
    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        if (this.currentTool !== 'pan') {
          viewContainer.style.cursor = 'grab';
        }
      }
      // Undo/Redo checks
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        this.undo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
        e.preventDefault();
        this.redo();
      }
      // Shortcuts for tools
      if (e.key.toLowerCase() === 'b') {
        document.getElementById('tool-brush').click();
      }
      if (e.key.toLowerCase() === 'e') {
        document.getElementById('tool-eraser').click();
      }
      if (e.key.toLowerCase() === 'h') {
        document.getElementById('tool-pan').click();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        this.updateCursor();
      }
    });
  }

  /**
   * Translates screen-space mouse events into canvas-space coordinates,
   * accounting for Zoom and Pan transforms.
   */
  getCanvasCoordinates(e) {
    const viewContainer = document.getElementById('workspace-views');
    const containerRect = viewContainer.getBoundingClientRect();
    
    // Get display container element (the active view container wrapper)
    const activeWrapper = document.querySelector('.view-wrapper.active');
    if (!activeWrapper) return null;
    
    const canvasContainer = activeWrapper.querySelector('.canvas-container') || activeWrapper.querySelector('.viewport-layer');
    if (!canvasContainer) return null;
    
    // Get target canvas (line canvas) bounding rectangle
    const canvas = activeWrapper.querySelector('canvas');
    if (!canvas) return null;
    
    const canvasRect = canvas.getBoundingClientRect();
    
    // Calculate mouse position relative to canvas
    const x = (e.clientX - canvasRect.left) * (canvas.width / canvasRect.width);
    const y = (e.clientY - canvasRect.top) * (canvas.height / canvasRect.height);
    
    // Verify boundaries
    if (x >= 0 && x <= canvas.width && y >= 0 && y <= canvas.height) {
      return { x, y };
    }
    
    return null;
  }

  /**
   * Applies CSS transformations (Translate + Scale) to all active workspaces
   */
  applyTransforms() {
    const activeWrapper = document.querySelector('.view-wrapper.active');
    if (!activeWrapper) return;
    
    // Split View has two viewport layers that must be transformed in sync
    if (activeWrapper.id === 'split-view-container') {
      const photoCanvas = document.getElementById('photo-canvas');
      const container = activeWrapper.querySelector('.canvas-container');
      
      const transformString = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoomLevel})`;
      
      photoCanvas.style.transform = transformString;
      container.style.transform = transformString;
      
      // Update Split Divider position clip paths or widths
      this.app.updateSplitPosition();
    } else {
      // Side-by-side or Single View canvases
      const containers = activeWrapper.querySelectorAll('.canvas-container, .pane-content canvas');
      containers.forEach(el => {
        el.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoomLevel})`;
      });
    }
  }

  resetTransforms() {
    this.zoomLevel = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.applyTransforms();
    this.updateZoomPercentage();
  }

  zoomFit() {
    const viewContainer = document.getElementById('workspace-views');
    const activeWrapper = document.querySelector('.view-wrapper.active');
    if (!activeWrapper) return;
    
    const canvas = activeWrapper.querySelector('canvas');
    if (!canvas) return;
    
    const cWidth = canvas.width;
    const cHeight = canvas.height;
    
    const vWidth = viewContainer.clientWidth;
    const vHeight = viewContainer.clientHeight;
    
    // Fit with 40px padding
    const ratioX = (vWidth - 80) / cWidth;
    const ratioY = (vHeight - 80) / cHeight;
    this.zoomLevel = Math.min(ratioX, ratioY, 1.5); // Cap fit at 150%
    
    // Center pan
    this.panX = (vWidth - cWidth * this.zoomLevel) / 2;
    this.panY = (vHeight - cHeight * this.zoomLevel) / 2;
    
    this.applyTransforms();
    this.updateZoomPercentage();
  }

  updateZoomPercentage() {
    document.getElementById('zoom-percent').innerText = `${Math.round(this.zoomLevel * 100)}%`;
  }

  updateCursor() {
    const container = document.getElementById('workspace-views');
    container.className = 'workspace-views'; // Clear drawing/pan cursors
    
    if (this.currentTool === 'pan') {
      container.classList.add('cursor-pan');
    } else if (this.currentTool === 'brush' || this.currentTool === 'eraser') {
      container.classList.add('cursor-draw');
    }
  }

  /**
   * Draws onto brush-canvas or erase-canvas.
   */
  draw(x, y, isDrawingLine = true) {
    // We draw onto app's dynamic brushCanvas or eraseCanvas
    const brushCtx = this.app.brushCanvas.getContext('2d');
    const eraseCtx = this.app.eraseCanvas.getContext('2d');
    
    const activeCtx = this.currentTool === 'brush' ? brushCtx : eraseCtx;
    
    activeCtx.lineWidth = this.brushSize;
    activeCtx.lineCap = 'round';
    activeCtx.lineJoin = 'round';
    
    // Erase canvas lines are drawn as pure black to subtract from base.
    // Brush canvas lines are drawn as pure black (we colorize them in composition if inverted).
    activeCtx.strokeStyle = '#000000';
    
    activeCtx.beginPath();
    if (isDrawingLine && this.lastDrawX !== null && this.lastDrawY !== null) {
      activeCtx.moveTo(this.lastDrawX, this.lastDrawY);
      activeCtx.lineTo(x, y);
      activeCtx.stroke();
    } else {
      activeCtx.arc(x, y, this.brushSize / 2, 0, Math.PI * 2);
      activeCtx.fill();
    }
    
    // Quick local composite (not final) just for real-time visual feedback!
    this.app.localComposition();
  }

  /* --- History Stack Operations --- */

  saveHistoryState() {
    // Store current state of brushCanvas and eraseCanvas as serialized ImageData
    const brushData = this.app.brushCanvas.getContext('2d').getImageData(0, 0, this.app.brushCanvas.width, this.app.brushCanvas.height);
    const eraseData = this.app.eraseCanvas.getContext('2d').getImageData(0, 0, this.app.eraseCanvas.width, this.app.eraseCanvas.height);
    
    this.historyStack.push({
      brush: brushData,
      erase: eraseData
    });
    
    // Cap history
    if (this.historyStack.length > this.maxHistory) {
      this.historyStack.shift();
    }
    
    this.redoStack = []; // Clear redo stack on new action
    this.updateUndoRedoButtons();
  }

  undo() {
    if (this.historyStack.length === 0) return;
    
    // Current state (before undo) goes to Redo
    const brushData = this.app.brushCanvas.getContext('2d').getImageData(0, 0, this.app.brushCanvas.width, this.app.brushCanvas.height);
    const eraseData = this.app.eraseCanvas.getContext('2d').getImageData(0, 0, this.app.eraseCanvas.width, this.app.eraseCanvas.height);
    this.redoStack.push({
      brush: brushData,
      erase: eraseData
    });
    
    // Restore previous state
    const prevState = this.historyStack.pop();
    this.app.brushCanvas.getContext('2d').putImageData(prevState.brush, 0, 0);
    this.app.eraseCanvas.getContext('2d').putImageData(prevState.erase, 0, 0);
    
    this.app.composeFinalPreview();
    this.updateUndoRedoButtons();
  }

  redo() {
    if (this.redoStack.length === 0) return;
    
    // Store current state to Undo stack
    const brushData = this.app.brushCanvas.getContext('2d').getImageData(0, 0, this.app.brushCanvas.width, this.app.brushCanvas.height);
    const eraseData = this.app.eraseCanvas.getContext('2d').getImageData(0, 0, this.app.eraseCanvas.width, this.app.eraseCanvas.height);
    this.historyStack.push({
      brush: brushData,
      erase: eraseData
    });
    
    // Restore next state
    const nextState = this.redoStack.pop();
    this.app.brushCanvas.getContext('2d').putImageData(nextState.brush, 0, 0);
    this.app.eraseCanvas.getContext('2d').putImageData(nextState.erase, 0, 0);
    
    this.app.composeFinalPreview();
    this.updateUndoRedoButtons();
  }

  clearHistory() {
    this.historyStack = [];
    this.redoStack = [];
    this.updateUndoRedoButtons();
  }

  updateUndoRedoButtons() {
    document.getElementById('btn-undo').disabled = this.historyStack.length === 0;
    document.getElementById('btn-redo').disabled = this.redoStack.length === 0;
  }
}
