/**
 * LineArt Pro - Core Orchestrator
 * Integrates filters, editor, vectorizer, presets, and sample generators.
 */

class LineArtApp {
  constructor() {
    this.imageLoaded = false;
    this.originalImage = null;
    this.currentTheme = 'dark';
    
    // Core canvas references
    this.photoCanvas = document.getElementById('photo-canvas');
    this.lineCanvas = document.getElementById('line-canvas');
    this.drawCanvas = document.getElementById('draw-canvas');
    
    // Offscreen Canvas Buffers (Non-destructive manual brush layers)
    this.brushCanvas = document.createElement('canvas');
    this.eraseCanvas = document.createElement('canvas');
    
    // Split screen slider state
    this.splitRatio = 0.5; // Starts in the middle
    this.isDraggingSplit = false;
    
    // Export configurations
    this.exportBgColor = '#ffffff';
    this.isTransparent = false;
    this.isInverted = false;
    
    // Instantiate editor sub-system
    this.editor = new LineEditor(this);
  }

  init() {
    this.editor.init();
    this.setupUIHandlers();
    this.setupDragAndDrop();
    this.setupViewControls();
    
    // Auto-update Lucide icons
    lucide.createIcons();
    
    // Trigger window resize to align containers
    window.addEventListener('resize', () => {
      if (this.imageLoaded) {
        this.updateSplitPosition();
        this.editor.applyTransforms();
      }
    });
  }

  setupUIHandlers() {
    // Theme toggle
    document.getElementById('theme-toggle-btn').addEventListener('click', () => {
      const body = document.body;
      if (body.classList.contains('dark-theme')) {
        body.classList.replace('dark-theme', 'light-theme');
        document.getElementById('theme-toggle-btn').innerHTML = '<i data-lucide="moon"></i>';
      } else {
        body.classList.replace('light-theme', 'dark-theme');
        document.getElementById('theme-toggle-btn').innerHTML = '<i data-lucide="sun"></i>';
      }
      lucide.createIcons();
    });

    // Reset Workspace
    document.getElementById('reset-btn').addEventListener('click', () => {
      if (confirm('すべての編集、手書き線をリセットしますか？')) {
        this.clearManualDrawings();
        this.editor.resetTransforms();
        this.applyFilters();
      }
    });

    // Filter Sliders Event Listeners with Debounce or requestAnimationFrame
    const sliders = [
      { id: 'blur-slider', valId: 'blur-val', suffix: 'px' },
      { id: 'brightness-slider', valId: 'brightness-val', suffix: '%' },
      { id: 'contrast-slider', valId: 'contrast-val', suffix: '%' },
      { id: 'threshold-slider', valId: 'threshold-val', suffix: '' },
      { id: 'thickness-slider', valId: 'thickness-val', suffix: '' },
      { id: 'radius-slider', valId: 'radius-val', suffix: '' }
    ];

    sliders.forEach(slider => {
      const el = document.getElementById(slider.id);
      el.addEventListener('input', () => {
        document.getElementById(slider.valId).innerText = `${el.value}${slider.suffix}`;
        this.requestFilterUpdate();
      });
    });

    // Algorithm Selector change
    document.getElementById('algo-select').addEventListener('change', (e) => {
      const dogControls = document.querySelector('.id-dog-only');
      if (e.target.value === 'dog') {
        dogControls.style.display = 'flex';
      } else {
        dogControls.style.display = 'none';
      }
      this.applyFilters();
    });

    // Brush Settings
    document.getElementById('brush-size').addEventListener('input', (e) => {
      const val = e.target.value;
      document.getElementById('brush-size-val').innerText = `${val}px`;
      this.editor.brushSize = parseInt(val);
    });

    // Brush / Eraser / Pan Tools Selector
    document.getElementById('tool-pan').addEventListener('click', () => this.selectTool('pan'));
    document.getElementById('tool-brush').addEventListener('click', () => this.selectTool('brush'));
    document.getElementById('tool-eraser').addEventListener('click', () => this.selectTool('eraser'));

    // Zoom Controls
    document.getElementById('btn-zoom-in').addEventListener('click', () => {
      this.editor.zoomLevel = Math.min(this.editor.zoomLevel * 1.25, 10.0);
      this.editor.applyTransforms();
      this.editor.updateZoomPercentage();
    });
    document.getElementById('btn-zoom-out').addEventListener('click', () => {
      this.editor.zoomLevel = Math.max(this.editor.zoomLevel / 1.25, 0.1);
      this.editor.applyTransforms();
      this.editor.updateZoomPercentage();
    });
    document.getElementById('btn-zoom-fit').addEventListener('click', () => {
      this.editor.zoomFit();
    });

    // Styling & Invert Toggle Checkboxes
    document.getElementById('invert-check').addEventListener('change', (e) => {
      this.isInverted = e.target.checked;
      this.composeFinalPreview();
    });

    document.getElementById('transparent-check').addEventListener('change', (e) => {
      this.isTransparent = e.target.checked;
      this.updateBackgroundColorState(this.isTransparent ? 'transparent' : this.exportBgColor);
    });

    // Background color swatches
    const swatches = document.querySelectorAll('.color-options .color-btn');
    swatches.forEach(swatch => {
      swatch.addEventListener('click', (e) => {
        swatches.forEach(s => s.classList.remove('active'));
        swatch.classList.add('active');
        const color = swatch.dataset.color;
        
        if (color === 'transparent') {
          this.isTransparent = true;
          document.getElementById('transparent-check').checked = true;
          this.updateBackgroundColorState('transparent');
        } else {
          this.isTransparent = false;
          document.getElementById('transparent-check').checked = false;
          this.exportBgColor = color;
          this.updateBackgroundColorState(color);
        }
      });
    });

    // Preset Buttons
    const presetButtons = document.querySelectorAll('.preset-btn');
    presetButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        presetButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.loadPreset(btn.dataset.preset);
      });
    });

    // Split Divider Dragging Handlers
    const divider = document.getElementById('split-divider');
    divider.addEventListener('mousedown', (e) => {
      this.isDraggingSplit = true;
      e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.isDraggingSplit) return;
      const splitContainer = document.getElementById('split-view-container');
      const rect = splitContainer.getBoundingClientRect();
      const pos = (e.clientX - rect.left) / rect.width;
      this.splitRatio = Math.max(0.01, Math.min(0.99, pos));
      this.updateSplitPosition();
    });

    window.addEventListener('mouseup', () => {
      this.isDraggingSplit = false;
    });

    // Export Buttons Action
    document.getElementById('export-png-white').addEventListener('click', () => this.exportImage('png', false));
    document.getElementById('export-png-trans').addEventListener('click', () => this.exportImage('png', true));
    document.getElementById('export-svg').addEventListener('click', () => this.exportImage('svg'));
  }

  setupViewControls() {
    // View Modes switches
    const viewButtons = {
      'view-split': 'split-view-container',
      'view-side': 'side-view-container',
      'view-single': 'single-view-container'
    };

    Object.keys(viewButtons).forEach(btnId => {
      document.getElementById(btnId).addEventListener('click', (e) => {
        // Toggle active button
        document.querySelectorAll('.view-modes .tool-btn').forEach(btn => btn.classList.remove('active'));
        document.getElementById(btnId).classList.add('active');

        // Toggle active container
        document.querySelectorAll('.view-wrapper').forEach(wrap => wrap.classList.remove('active'));
        const activeContainerId = viewButtons[btnId];
        document.getElementById(activeContainerId).classList.add('active');

        // Sync canvases to active viewport
        this.syncCanvasesToViewport(activeContainerId);
        
        // Re-apply pan/zoom transformations
        this.editor.applyTransforms();
      });
    });
  }

  selectTool(tool) {
    this.editor.currentTool = tool;
    
    // Toggle active UI buttons
    document.getElementById('tool-pan').classList.remove('active');
    document.getElementById('tool-brush').classList.remove('active');
    document.getElementById('tool-eraser').classList.remove('active');
    
    document.getElementById(`tool-${tool}`).classList.add('active');
    
    // Show/hide brush settings
    const brushBar = document.querySelector('.brush-settings');
    if (tool === 'brush' || tool === 'eraser') {
      brushBar.style.display = 'flex';
    } else {
      brushBar.style.display = 'none';
    }
    
    this.editor.updateCursor();
  }

  setupDragAndDrop() {
    const dropZone = document.getElementById('drop-zone');

    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => e.preventDefault());

    dropZone.addEventListener('dragenter', () => dropZone.classList.add('dragover'));
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
    
    dropZone.addEventListener('drop', (e) => {
      dropZone.classList.remove('dragover');
      const files = e.dataTransfer.files;
      if (files.length > 0) {
        this.handleFile(files[0]);
      }
    });

    // File input selection
    const fileInput = document.getElementById('file-input');
    fileInput.addEventListener('change', (e) => {
      const files = e.target.files;
      if (files.length > 0) {
        this.handleFile(files[0]);
      }
    });

    // Sample Image load buttons
    document.querySelectorAll('.btn-outline-sample').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.generateProceduralSample(btn.dataset.sample);
      });
    });
  }

  handleFile(file) {
    if (!file.type.match('image.*')) {
      alert('画像ファイル (PNG, JPEG) を選択してください。');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        this.loadNewImage(img);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  loadNewImage(img) {
    this.originalImage = img;
    this.imageLoaded = true;
    
    // Show workspace, hide upload overlay
    document.getElementById('drop-zone').style.display = 'none';
    document.querySelector('.editor-toolbar').style.display = 'flex';
    document.getElementById('workspace-views').style.display = 'flex';
    document.getElementById('reset-btn').disabled = false;
    
    // Resize offscreen drawing layers matching original dimensions
    this.brushCanvas.width = img.naturalWidth;
    this.brushCanvas.height = img.naturalHeight;
    this.eraseCanvas.width = img.naturalWidth;
    this.eraseCanvas.height = img.naturalHeight;
    
    this.clearManualDrawings();
    this.editor.clearHistory();
    
    // Run filters and auto zoom fit
    this.applyFilters();
    setTimeout(() => {
      this.editor.zoomFit();
    }, 100);
  }

  clearManualDrawings() {
    this.brushCanvas.getContext('2d').clearRect(0, 0, this.brushCanvas.width, this.brushCanvas.height);
    this.eraseCanvas.getContext('2d').clearRect(0, 0, this.eraseCanvas.width, this.eraseCanvas.height);
  }

  /**
   * Performance-optimized filter request with requestAnimationFrame
   */
  requestFilterUpdate() {
    if (this.filterTimeout) return;
    this.filterTimeout = requestAnimationFrame(() => {
      this.applyFilters();
      this.filterTimeout = null;
    });
  }

  /**
   * Applies the selected edge detection filter pipeline to the canvas
   */
  applyFilters() {
    if (!this.imageLoaded) return;
    
    this.showLoader('処理中...');
    
    // Draw original image into intermediate processing canvas
    const procCanvas = document.createElement('canvas');
    procCanvas.width = this.originalImage.naturalWidth;
    procCanvas.height = this.originalImage.naturalHeight;
    const procCtx = procCanvas.getContext('2d');
    procCtx.drawImage(this.originalImage, 0, 0);
    
    let imgData = procCtx.getImageData(0, 0, procCanvas.width, procCanvas.height);
    
    // Sliders parameters
    const blurRad = parseFloat(document.getElementById('blur-slider').value);
    const brightness = parseInt(document.getElementById('brightness-slider').value);
    const contrast = parseInt(document.getElementById('contrast-slider').value);
    const threshold = parseInt(document.getElementById('threshold-slider').value);
    const thickness = parseFloat(document.getElementById('thickness-slider').value);
    const dogRadius = parseFloat(document.getElementById('radius-slider').value);
    const algo = document.getElementById('algo-select').value;
    
    // 1. Grayscale + Brightness + Contrast Pre-processing
    imgData = Filters.preprocess(imgData, brightness, contrast);
    
    // 2. Smoothing
    if (blurRad > 0) {
      imgData = Filters.gaussianBlur(imgData, blurRad);
    }
    
    // 3. Core Edge Detection Algorithms
    let edgeData;
    if (algo === 'sobel') {
      edgeData = Filters.sobel(imgData, threshold, thickness);
    } else if (algo === 'dog') {
      edgeData = Filters.differenceOfGaussians(imgData, threshold, thickness, dogRadius);
    } else {
      // Adaptive Threshold (default)
      edgeData = Filters.adaptiveThreshold(imgData, threshold, thickness);
    }
    
    // Draw filtered output to processing canvas
    procCtx.putImageData(edgeData, 0, 0);
    
    // Save generated base line canvas
    this.baseLineCanvas = procCanvas;
    
    // Composite final preview matching inverted styles & custom brush paths
    this.composeFinalPreview();
    this.hideLoader();
  }

  /**
   * Combines base lines, manual brush additions, and erase mask.
   * Final Composed = (BaseLines - EraseMask) + BrushAdditions
   */
  composeFinalPreview() {
    if (!this.imageLoaded) return;
    
    const w = this.baseLineCanvas.width;
    const h = this.baseLineCanvas.height;
    
    // Create temporary offscreen workspace to compose channels
    const compCanvas = document.createElement('canvas');
    compCanvas.width = w;
    compCanvas.height = h;
    const compCtx = compCanvas.getContext('2d');
    
    // 1. Draw Base generated lines
    compCtx.drawImage(this.baseLineCanvas, 0, 0);
    
    // 2. Subtract lines using erase mask via 'destination-out'
    compCtx.globalCompositeOperation = 'destination-out';
    compCtx.drawImage(this.eraseCanvas, 0, 0);
    compCtx.globalCompositeOperation = 'source-over'; // Reset
    
    // 3. Draw Brush Additions (which are drawn in black)
    compCtx.drawImage(this.brushCanvas, 0, 0);
    
    // 4. Transform canvas visual colors depending on UI Style (Invert / Background fill)
    const finalData = compCtx.getImageData(0, 0, w, h);
    
    if (this.isInverted) {
      Filters.invert(finalData);
    }
    
    if (this.isTransparent) {
      Filters.makeTransparent(finalData);
    }
    
    compCtx.putImageData(finalData, 0, 0);
    
    // Draw finalized buffer into displayed canvases
    this.updateActiveWorkspaceLayers(compCanvas);
  }

  /**
   * Local real-time drawing composition (avoids heavy filter processing during drag)
   */
  localComposition() {
    this.composeFinalPreview();
  }

  /**
   * Feeds finalized buffer into view canvases based on active layout
   */
  updateActiveWorkspaceLayers(composedCanvas) {
    const splitContainer = document.getElementById('split-view-container');
    const sideContainer = document.getElementById('side-view-container');
    const singleContainer = document.getElementById('single-view-container');
    
    const w = this.originalImage.naturalWidth;
    const h = this.originalImage.naturalHeight;

    if (splitContainer.classList.contains('active')) {
      // 1. Split View Layer Update
      const photoCtx = this.photoCanvas.getContext('2d');
      this.photoCanvas.width = w;
      this.photoCanvas.height = h;
      photoCtx.drawImage(this.originalImage, 0, 0);
      
      this.lineCanvas.width = w;
      this.lineCanvas.height = h;
      this.lineCanvas.getContext('2d').drawImage(composedCanvas, 0, 0);
      
      // Keep brush overlay canvases matching dimension (but empty, since drawing is done offscreen)
      this.drawCanvas.width = w;
      this.drawCanvas.height = h;
      
    } else if (sideContainer.classList.contains('active')) {
      // 2. Side by Side View Update
      const sPhoto = document.getElementById('side-photo-canvas');
      const sLine = document.getElementById('side-line-canvas');
      const sDraw = document.getElementById('side-draw-canvas');
      
      sPhoto.width = w;
      sPhoto.height = h;
      sPhoto.getContext('2d').drawImage(this.originalImage, 0, 0);
      
      sLine.width = w;
      sLine.height = h;
      sLine.getContext('2d').drawImage(composedCanvas, 0, 0);
      
      sDraw.width = w;
      sDraw.height = h;
      
    } else if (singleContainer.classList.contains('active')) {
      // 3. Single view line art update
      const sLine = document.getElementById('single-line-canvas');
      const sDraw = document.getElementById('single-draw-canvas');
      
      sLine.width = w;
      sLine.height = h;
      sLine.getContext('2d').drawImage(composedCanvas, 0, 0);
      
      sDraw.width = w;
      sDraw.height = h;
    }
  }

  syncCanvasesToViewport(activeId) {
    this.composeFinalPreview();
  }

  updateSplitPosition() {
    const container = document.getElementById('split-view-container');
    if (!container.classList.contains('active')) return;
    
    const viewport = container.querySelector('.split-viewport');
    const width = viewport.clientWidth;
    const dividerX = width * this.splitRatio;
    
    // Set split divider style
    const divider = document.getElementById('split-divider');
    divider.style.left = `${dividerX}px`;
    
    // Clip processed line art layer to show only right part of split
    const processedLayer = document.getElementById('processed-layer');
    processedLayer.style.clipPath = `polygon(${dividerX}px 0, 100% 0, 100% 100%, ${dividerX}px 100%)`;
  }

  updateBackgroundColorState(color) {
    // Apply background color to canvas wrappers in viewport
    const layers = document.querySelectorAll('.viewport-layer.processed-layer, .side-pane:nth-child(2) .pane-content, .single-viewport');
    
    layers.forEach(layer => {
      if (color === 'transparent') {
        layer.style.backgroundColor = 'transparent';
        layer.style.backgroundImage = 'linear-gradient(45deg, #1f2937 25%, transparent 25%), linear-gradient(-45deg, #1f2937 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1f2937 75%), linear-gradient(-45deg, transparent 75%, #1f2937 75%)';
        layer.style.backgroundSize = '16px 16px';
        layer.style.backgroundPosition = '0 0, 0 8px, 8px -8px, -8px 0px';
      } else {
        layer.style.backgroundColor = color;
        layer.style.backgroundImage = 'none';
      }
    });
    
    this.composeFinalPreview();
  }

  /**
   * Configures preset sliders values
   */
  loadPreset(presetName) {
    const algo = document.getElementById('algo-select');
    const blur = document.getElementById('blur-slider');
    const brightness = document.getElementById('brightness-slider');
    const contrast = document.getElementById('contrast-slider');
    const threshold = document.getElementById('threshold-slider');
    const thickness = document.getElementById('thickness-slider');
    
    const invertCheck = document.getElementById('invert-check');
    const swatches = document.querySelectorAll('.color-options .color-btn');

    switch (presetName) {
      case 'blueprint':
        algo.value = 'adaptive';
        blur.value = 1.5;
        brightness.value = 5;
        contrast.value = 15;
        threshold.value = 135;
        thickness.value = 1.0;
        
        invertCheck.checked = true;
        this.isInverted = true;
        this.isTransparent = false;
        
        // Active blueprint color swatch
        swatches.forEach(s => {
          s.classList.remove('active');
          if (s.dataset.color === '#0a1128') s.classList.add('active');
        });
        this.exportBgColor = '#0a1128';
        this.updateBackgroundColorState('#0a1128');
        break;

      case 'fine-detail':
        algo.value = 'adaptive';
        blur.value = 0.5;
        brightness.value = 0;
        contrast.value = 25;
        threshold.value = 145;
        thickness.value = 0;
        
        invertCheck.checked = false;
        this.isInverted = false;
        this.isTransparent = false;
        
        swatches.forEach(s => {
          s.classList.remove('active');
          if (s.dataset.color === '#ffffff') s.classList.add('active');
        });
        this.exportBgColor = '#ffffff';
        this.updateBackgroundColorState('#ffffff');
        break;

      case 'minimal-outline':
        algo.value = 'sobel';
        blur.value = 4.0;
        brightness.value = -10;
        contrast.value = 40;
        threshold.value = 90;
        thickness.value = 1.5;
        
        invertCheck.checked = false;
        this.isInverted = false;
        this.isTransparent = false;
        
        swatches.forEach(s => {
          s.classList.remove('active');
          if (s.dataset.color === '#ffffff') s.classList.add('active');
        });
        this.exportBgColor = '#ffffff';
        this.updateBackgroundColorState('#ffffff');
        break;

      case 'artistic-sketch':
        algo.value = 'dog';
        blur.value = 1.0;
        brightness.value = 0;
        contrast.value = 10;
        threshold.value = 210; // DoG uses higher values for outlines
        thickness.value = 0;
        
        invertCheck.checked = false;
        this.isInverted = false;
        this.isTransparent = false;
        
        swatches.forEach(s => {
          s.classList.remove('active');
          if (s.dataset.color === '#ffffff') s.classList.add('active');
        });
        this.exportBgColor = '#ffffff';
        this.updateBackgroundColorState('#ffffff');
        
        // Show DoG sliders
        document.querySelector('.id-dog-only').style.display = 'flex';
        break;

      default: // 'default'
        algo.value = 'adaptive';
        blur.value = 2.0;
        brightness.value = 0;
        contrast.value = 0;
        threshold.value = 128;
        thickness.value = 0;
        
        invertCheck.checked = false;
        this.isInverted = false;
        this.isTransparent = false;
        
        swatches.forEach(s => {
          s.classList.remove('active');
          if (s.dataset.color === '#ffffff') s.classList.add('active');
        });
        this.exportBgColor = '#ffffff';
        this.updateBackgroundColorState('#ffffff');
        break;
    }

    // Update Slider text indicators
    const updates = [
      { id: 'blur-slider', valId: 'blur-val', suffix: 'px' },
      { id: 'brightness-slider', valId: 'brightness-val', suffix: '%' },
      { id: 'contrast-slider', valId: 'contrast-val', suffix: '%' },
      { id: 'threshold-slider', valId: 'threshold-val', suffix: '' },
      { id: 'thickness-slider', valId: 'thickness-val', suffix: '' }
    ];
    updates.forEach(u => {
      document.getElementById(u.valId).innerText = `${document.getElementById(u.id).value}${u.suffix}`;
    });
    
    // Handle DoG selector visibility
    if (algo.value !== 'dog') {
      document.querySelector('.id-dog-only').style.display = 'none';
    }

    document.getElementById('invert-check').checked = this.isInverted;
    document.getElementById('transparent-check').checked = this.isTransparent;

    this.applyFilters();
  }

  /**
   * High-Resolution Exporter
   * Generates outputs based on resolution scales (1x, 2x, 4x) for absolute CAD vectors.
   */
  exportImage(format, forceTransparent = false) {
    if (!this.imageLoaded) return;
    
    this.showLoader('画像を書き出し中...');
    
    setTimeout(() => {
      // 1. Get export dimensions
      const scale = parseInt(document.getElementById('export-scale').value);
      const w = this.originalImage.naturalWidth * scale;
      const h = this.originalImage.naturalHeight * scale;
      
      // 2. Setup high-res processing canvas
      const hrCanvas = document.createElement('canvas');
      hrCanvas.width = w;
      hrCanvas.height = h;
      const hrCtx = hrCanvas.getContext('2d');
      
      // Draw scaled original image
      hrCtx.drawImage(this.originalImage, 0, 0, w, h);
      
      let imgData = hrCtx.getImageData(0, 0, w, h);
      
      // Fetch UI slider values
      const blurRad = parseFloat(document.getElementById('blur-slider').value) * scale;
      const brightness = parseInt(document.getElementById('brightness-slider').value);
      const contrast = parseInt(document.getElementById('contrast-slider').value);
      const threshold = parseInt(document.getElementById('threshold-slider').value);
      const thickness = parseFloat(document.getElementById('thickness-slider').value) * scale;
      const dogRadius = parseFloat(document.getElementById('radius-slider').value) * scale;
      const algo = document.getElementById('algo-select').value;
      
      // 3. Process filter pipeline in high resolution!
      imgData = Filters.preprocess(imgData, brightness, contrast);
      if (blurRad > 0) imgData = Filters.gaussianBlur(imgData, blurRad);
      
      let hrEdgeData;
      if (algo === 'sobel') {
        hrEdgeData = Filters.sobel(imgData, threshold, thickness);
      } else if (algo === 'dog') {
        hrEdgeData = Filters.differenceOfGaussians(imgData, threshold, thickness, dogRadius);
      } else {
        hrEdgeData = Filters.adaptiveThreshold(imgData, threshold, thickness);
      }
      
      hrCtx.putImageData(hrEdgeData, 0, 0);
      
      // 4. Create High-res Composing Canvas to overlay manual brush edits
      const hrCompCanvas = document.createElement('canvas');
      hrCompCanvas.width = w;
      hrCompCanvas.height = h;
      const hrCompCtx = hrCompCanvas.getContext('2d');
      
      // Render base filter results
      hrCompCtx.drawImage(hrCanvas, 0, 0);
      
      // Scale and apply non-destructive erase mask
      hrCompCtx.globalCompositeOperation = 'destination-out';
      hrCompCtx.drawImage(this.eraseCanvas, 0, 0, w, h);
      hrCompCtx.globalCompositeOperation = 'source-over';
      
      // Scale and apply manual brush strokes
      hrCompCtx.drawImage(this.brushCanvas, 0, 0, w, h);
      
      // Apply style translations (invert, transparent background)
      const hrFinalData = hrCompCtx.getImageData(0, 0, w, h);
      
      if (this.isInverted) {
        Filters.invert(hrFinalData);
      }
      
      const transparentExport = this.isTransparent || forceTransparent;
      if (transparentExport) {
        Filters.makeTransparent(hrFinalData);
      }
      
      hrCompCtx.putImageData(hrFinalData, 0, 0);
      
      // 5. Finalize formats and trigger browser download
      if (format === 'png') {
        // Output PNG
        const finalExportCanvas = document.createElement('canvas');
        finalExportCanvas.width = w;
        finalExportCanvas.height = h;
        const finalExportCtx = finalExportCanvas.getContext('2d');
        
        // Fill background color if not transparent
        if (!transparentExport) {
          finalExportCtx.fillStyle = this.isInverted && this.exportBgColor === '#ffffff' ? '#000000' : this.exportBgColor;
          finalExportCtx.fillRect(0, 0, w, h);
        }
        
        finalExportCtx.drawImage(hrCompCanvas, 0, 0);
        
        const link = document.createElement('a');
        link.download = `lineart-pro-export_${scale}x.png`;
        link.href = finalExportCanvas.toDataURL('image/png');
        link.click();
        this.hideLoader();
        
      } else if (format === 'svg') {
        // Output SVG Vector Tracing
        const traceCanvas = document.createElement('canvas');
        traceCanvas.width = w;
        traceCanvas.height = h;
        const traceCtx = traceCanvas.getContext('2d');
        
        // Tracing works best on standard black on white contours.
        // We will pass the standard BLACK-ON-WHITE line composite to the vectorizer
        traceCtx.drawImage(hrCanvas, 0, 0);
        traceCtx.globalCompositeOperation = 'destination-out';
        traceCtx.drawImage(this.eraseCanvas, 0, 0, w, h);
        traceCtx.globalCompositeOperation = 'source-over';
        traceCtx.drawImage(this.brushCanvas, 0, 0, w, h);
        
        // Perform vectorization trace
        Vectorizer.traceToSVG(traceCanvas, {
          lineColor: this.isInverted ? '#ffffff' : '#000000',
          backgroundColor: this.exportBgColor,
          isTransparent: transparentExport
        }).then(svgString => {
          const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
          const link = document.createElement('a');
          link.download = 'lineart-pro-vector.svg';
          link.href = URL.createObjectURL(blob);
          link.click();
          this.hideLoader();
        }).catch(err => {
          alert('ベクター化に失敗しました: ' + err);
          this.hideLoader();
        });
      }
    }, 100);
  }

  /**
   * Outstanding Procedural Technical Sample Generator!
   * Draws a stunning high-fidelity blueprint on canvas to let users test instantly!
   */
  generateProceduralSample(type) {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1200;
    const ctx = canvas.getContext('2d');
    
    // Draw white gradient background with mock photorealistic shade to test edges
    const grad = ctx.createRadialGradient(600, 600, 100, 600, 600, 800);
    grad.addColorStop(0, '#f9fafb');
    grad.addColorStop(0.5, '#e5e7eb');
    grad.addColorStop(1, '#9ca3af');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1200, 1200);
    
    ctx.strokeStyle = '#1e293b';
    ctx.fillStyle = '#374151';
    ctx.lineWidth = 4;
    
    if (type === 'camera') {
      // Draw procedural retro SLR camera
      // Body
      ctx.beginPath();
      ctx.roundRect(250, 400, 700, 450, 24);
      ctx.fill();
      ctx.stroke();
      
      // Top housing
      ctx.fillStyle = '#6b7280';
      ctx.beginPath();
      ctx.roundRect(320, 300, 560, 100, [16, 16, 0, 0]);
      ctx.fill();
      ctx.stroke();
      
      // Prism peak
      ctx.beginPath();
      ctx.moveTo(500, 300);
      ctx.lineTo(600, 220);
      ctx.lineTo(700, 300);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      
      // Dial Knobs
      ctx.fillStyle = '#111827';
      ctx.fillRect(360, 260, 80, 40);
      ctx.strokeRect(360, 260, 80, 40);
      ctx.fillRect(780, 250, 60, 50);
      ctx.strokeRect(780, 250, 60, 50);
      
      // Shutter button
      ctx.fillStyle = '#d1d5db';
      ctx.beginPath();
      ctx.arc(730, 280, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      
      // Lens barrels
      ctx.fillStyle = '#1f2937';
      ctx.beginPath();
      ctx.arc(600, 620, 220, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(600, 620, 170, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      
      // Lens reflection gradient to test fine gradients
      const refGrad = ctx.createLinearGradient(480, 500, 720, 740);
      refGrad.addColorStop(0, '#3b82f6');
      refGrad.addColorStop(0.5, '#1e3a8a');
      refGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = refGrad;
      ctx.beginPath();
      ctx.arc(600, 620, 120, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      
      // Mechanical detail lines inside lens
      ctx.strokeStyle = '#4b5563';
      ctx.lineWidth = 2;
      for (let i = 0; i < 360; i += 15) {
        const rad = i * Math.PI / 180;
        ctx.beginPath();
        ctx.moveTo(600 + Math.cos(rad) * 170, 620 + Math.sin(rad) * 170);
        ctx.lineTo(600 + Math.cos(rad) * 190, 620 + Math.sin(rad) * 190);
        ctx.stroke();
      }
      
      // Grip texture (to test blurring noise filters!)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
      ctx.fillRect(290, 440, 140, 370);
      
    } else if (type === 'watch') {
      // Draw mechanical gear watch
      ctx.beginPath();
      ctx.arc(600, 600, 450, 0, Math.PI * 2);
      ctx.fillStyle = '#4b5563';
      ctx.fill();
      ctx.stroke();
      
      ctx.beginPath();
      ctx.arc(600, 600, 400, 0, Math.PI * 2);
      ctx.fillStyle = '#1f2937';
      ctx.fill();
      ctx.stroke();
      
      // Draw internal gears
      const drawGear = (cx, cy, r, teeth, color) => {
        ctx.fillStyle = color;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i < teeth; i++) {
          const angle = (i / teeth) * Math.PI * 2;
          const x1 = cx + Math.cos(angle - 0.05) * (r - 20);
          const y1 = cy + Math.sin(angle - 0.05) * (r - 20);
          const x2 = cx + Math.cos(angle - 0.03) * r;
          const y2 = cy + Math.sin(angle - 0.03) * r;
          const x3 = cx + Math.cos(angle + 0.03) * r;
          const y3 = cy + Math.sin(angle + 0.03) * r;
          const x4 = cx + Math.cos(angle + 0.05) * (r - 20);
          const y4 = cy + Math.sin(angle + 0.05) * (r - 20);
          
          if (i === 0) ctx.moveTo(x1, y1);
          else ctx.lineTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.lineTo(x3, y3);
          ctx.lineTo(x4, y4);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        
        ctx.beginPath();
        ctx.arc(cx, cy, r - 40, 0, Math.PI * 2);
        ctx.fillStyle = '#111827';
        ctx.fill();
        ctx.stroke();
      };
      
      drawGear(500, 500, 220, 24, '#92400e');
      drawGear(680, 620, 160, 18, '#b45309');
      drawGear(550, 700, 120, 14, '#d97706');
      
      // Watch hands
      ctx.strokeStyle = '#f3f4f6';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(600, 600);
      ctx.lineTo(600, 320);
      ctx.stroke();
      
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(600, 600);
      ctx.lineTo(820, 600);
      ctx.stroke();
      
      // Small screws
      const drawScrew = (sx, sy) => {
        ctx.fillStyle = '#9ca3af';
        ctx.beginPath();
        ctx.arc(sx, sy, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx - 10, sy - 4);
        ctx.lineTo(sx + 10, sy + 4);
        ctx.stroke();
      };
      drawScrew(400, 420);
      drawScrew(800, 520);
      drawScrew(450, 780);
      
    } else { // 'engine'
      // Draw complex industrial mechanical flange/casing
      ctx.fillStyle = '#4b5563';
      ctx.beginPath();
      ctx.roundRect(200, 300, 800, 600, 40);
      ctx.fill();
      ctx.stroke();
      
      // Internal main cylinders
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(280, 380, 180, 440);
      ctx.strokeRect(280, 380, 180, 440);
      ctx.fillRect(510, 380, 180, 440);
      ctx.strokeRect(510, 380, 180, 440);
      ctx.fillRect(740, 380, 180, 440);
      ctx.strokeRect(740, 380, 180, 440);
      
      // Circular flanges on top
      ctx.fillStyle = '#374151';
      ctx.beginPath();
      ctx.arc(370, 380, 60, 0, Math.PI * 2);
      ctx.arc(600, 380, 60, 0, Math.PI * 2);
      ctx.arc(830, 380, 60, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      
      // Connectors and pipes
      ctx.lineWidth = 14;
      ctx.strokeStyle = '#9ca3af';
      ctx.beginPath();
      ctx.moveTo(370, 300);
      ctx.lineTo(370, 350);
      ctx.moveTo(600, 300);
      ctx.lineTo(600, 350);
      ctx.moveTo(830, 300);
      ctx.lineTo(830, 350);
      ctx.stroke();
      
      // Piston rods
      ctx.lineWidth = 18;
      ctx.strokeStyle = '#d1d5db';
      ctx.beginPath();
      ctx.moveTo(370, 450);
      ctx.lineTo(370, 750);
      ctx.moveTo(600, 520);
      ctx.lineTo(600, 750);
      ctx.moveTo(830, 480);
      ctx.lineTo(830, 750);
      ctx.stroke();
      
      // Large blueprint text info
      ctx.fillStyle = '#9ca3af';
      ctx.font = 'bold 36px JetBrains Mono';
      ctx.fillText('MODEL-X DOHC', 260, 800);
      ctx.font = '22px JetBrains Mono';
      ctx.fillText('SCALE: 1:2.5 SECTION A-A', 260, 835);
    }
    
    // Create image from procedurally drawn canvas
    const img = new Image();
    img.onload = () => {
      this.loadNewImage(img);
    };
    img.src = canvas.toDataURL();
  }

  showLoader(msg) {
    const l = document.getElementById('loader');
    l.querySelector('p').innerText = msg;
    l.style.display = 'flex';
  }

  hideLoader() {
    document.getElementById('loader').style.display = 'none';
  }
}

// Initialise application on load
window.addEventListener('DOMContentLoaded', () => {
  const app = new LineArtApp();
  app.init();
  
  // Attach app instance globally for debug/inline calls
  window.app = app;
});
