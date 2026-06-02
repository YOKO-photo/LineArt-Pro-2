/**
 * LineArt Pro - Image Processing Filters Engine
 * High-performance pure JavaScript pixel operations using HTML5 Canvas ImageData.
 */

const Filters = {
  /**
   * Applies brightness and contrast pre-processing, and converts to grayscale.
   * @param {ImageData} srcData - Source pixel data
   * @param {number} brightness - Range [-100, 100]
   * @param {number} contrast - Range [-100, 100]
   * @returns {ImageData} New grayscale/processed ImageData
   */
  preprocess: function (srcData, brightness, contrast) {
    const width = srcData.width;
    const height = srcData.height;
    const dstData = new ImageData(width, height);
    
    const src = srcData.data;
    const dst = dstData.data;
    
    // Contrast factor formula
    const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));
    const bShift = brightness;

    for (let i = 0; i < src.length; i += 4) {
      const r = src[i];
      const g = src[i + 1];
      const b = src[i + 2];
      
      // 1. Grayscale (Luma formula)
      let gray = 0.299 * r + 0.587 * g + 0.114 * b;
      
      // 2. Contrast & Brightness adjustment
      gray = factor * (gray - 128) + 128 + bShift;
      
      // Clamp values
      if (gray < 0) gray = 0;
      if (gray > 255) gray = 255;
      
      dst[i] = gray;
      dst[i + 1] = gray;
      dst[i + 2] = gray;
      dst[i + 3] = src[i + 3]; // Keep original alpha channel
    }
    
    return dstData;
  },

  /**
   * Fast Separable Gaussian Blur (1D horizontal + 1D vertical passes).
   * O(N * Radius) complexity, extremely fast compared to 2D convolution O(N * Radius^2).
   */
  gaussianBlur: function (srcData, radius) {
    if (radius <= 0) return srcData;
    
    const width = srcData.width;
    const height = srcData.height;
    const src = srcData.data;
    
    // Create temporary and destination buffers
    const temp = new Uint8ClampedArray(width * height);
    const dstData = new ImageData(width, height);
    const dst = dstData.data;
    
    // Build Gaussian kernel
    const r = Math.ceil(radius);
    const sigma = radius / 2;
    const kernel = [];
    let sum = 0;
    
    for (let x = -r; x <= r; x++) {
      const val = Math.exp(-(x * x) / (2 * sigma * sigma));
      kernel.push(val);
      sum += val;
    }
    for (let i = 0; i < kernel.length; i++) {
      kernel[i] /= sum;
    }
    
    // Pass 1: Grayscale horizontal blur into temp buffer
    for (let y = 0; y < height; y++) {
      const rowOffset = y * width;
      for (let x = 0; x < width; x++) {
        let valSum = 0;
        for (let k = -r; k <= r; k++) {
          const px = Math.min(width - 1, Math.max(0, x + k));
          const idx = (rowOffset + px) * 4;
          valSum += src[idx] * kernel[k + r];
        }
        temp[rowOffset + x] = valSum;
      }
    }
    
    // Pass 2: Vertical blur from temp into destination (Grayscale channels + preserve Alpha)
    for (let y = 0; y < height; y++) {
      const dstRowOffset = y * width * 4;
      for (let x = 0; x < width; x++) {
        let valSum = 0;
        for (let k = -r; k <= r; k++) {
          const py = Math.min(height - 1, Math.max(0, y + k));
          valSum += temp[py * width + x] * kernel[k + r];
        }
        const idx = dstRowOffset + x * 4;
        
        // Clamp and save
        let val = Math.min(255, Math.max(0, valSum));
        dst[idx] = val;
        dst[idx + 1] = val;
        dst[idx + 2] = val;
        dst[idx + 3] = src[idx + 3];
      }
    }
    
    return dstData;
  },

  /**
   * Sobel Edge Detection Filter.
   */
  sobel: function (srcData, threshold, thicknessVal = 0) {
    const width = srcData.width;
    const height = srcData.height;
    const src = srcData.data;
    const dstData = new ImageData(width, height);
    const dst = dstData.data;
    
    // Fill background with pure white
    dst.fill(255);
    
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = (y * width + x) * 4;
        
        // Sobel kernels
        // Gx = [ -1 0 1 ]   Gy = [ -1 -2 -1 ]
        //      [ -2 0 2 ]        [  0  0  0 ]
        //      [ -1 0 1 ]        [  1  2  1 ]
        
        const v00 = src[((y - 1) * width + (x - 1)) * 4];
        const v01 = src[((y - 1) * width + x) * 4];
        const v02 = src[((y - 1) * width + (x + 1)) * 4];
        
        const v10 = src[(y * width + (x - 1)) * 4];
        const v12 = src[(y * width + (x + 1)) * 4];
        
        const v20 = src[((y + 1) * width + (x - 1)) * 4];
        const v21 = src[((y + 1) * width + x) * 4];
        const v22 = src[((y + 1) * width + (x + 1)) * 4];
        
        const gx = (v02 + 2 * v12 + v22) - (v00 + 2 * v10 + v20);
        const gy = (v20 + 2 * v21 + v22) - (v00 + 2 * v01 + v02);
        
        const mag = Math.sqrt(gx * gx + gy * gy);
        
        // Thresholding
        if (mag > threshold) {
          dst[idx] = 0;     // R
          dst[idx + 1] = 0; // G
          dst[idx + 2] = 0; // B
        }
      }
    }
    
    if (thicknessVal > 0) {
      return this.dilate(dstData, thicknessVal);
    }
    
    return dstData;
  },

  /**
   * Ultra-fast Adaptive Thresholding using Integral Images.
   * Runs in O(N) linear time, regardless of window size!
   */
  adaptiveThreshold: function (srcData, cValue, thicknessVal = 0) {
    const width = srcData.width;
    const height = srcData.height;
    const src = srcData.data;
    const dstData = new ImageData(width, height);
    const dst = dstData.data;
    
    dst.fill(255); // Default to white background
    
    // 1. Compute Integral Image
    // integral[y][x] stores the sum of all pixel values up to (x, y)
    const integral = new Float64Array(width * height);
    
    for (let y = 0; y < height; y++) {
      let sum = 0;
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        sum += src[idx * 4]; // Since image is grayscale, r channel is enough
        if (y === 0) {
          integral[idx] = sum;
        } else {
          integral[idx] = integral[(y - 1) * width + x] + sum;
        }
      }
    }
    
    // 2. Perform Adaptive Thresholding
    // Window size is set relative to the image size (approx 1/16th of width)
    const s = Math.max(8, Math.floor(width / 16));
    const s2 = Math.floor(s / 2);
    
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        
        // Calculate window bounds
        const x1 = Math.max(0, x - s2);
        const x2 = Math.min(width - 1, x + s2);
        const y1 = Math.max(0, y - s2);
        const y2 = Math.min(height - 1, y + s2);
        
        // Window pixel count
        const count = (x2 - x1 + 1) * (y2 - y1 + 1);
        
        // Quick O(1) box sum using Integral Image values
        // Sum = I(x2, y2) - I(x1-1, y2) - I(x2, y1-1) + I(x1-1, y1-1)
        const i_x2_y2 = integral[y2 * width + x2];
        const i_x1_y2 = x1 > 0 ? integral[y2 * width + (x1 - 1)] : 0;
        const i_x2_y1 = y1 > 0 ? integral[(y1 - 1) * width + x2] : 0;
        const i_x1_y1 = (x1 > 0 && y1 > 0) ? integral[(y1 - 1) * width + (x1 - 1)] : 0;
        
        const sum = i_x2_y2 - i_x1_y2 - i_x2_y1 + i_x1_y1;
        
        // Threshold: if current pixel value * count < sum - C, make it a black line
        // We invert C to make slider intuitive (higher slider -> more details)
        const currentVal = src[idx];
        const localAverage = sum / count;
        
        if (currentVal < localAverage - (cValue - 128) * 0.15) {
          dst[idx] = 0;
          dst[idx + 1] = 0;
          dst[idx + 2] = 0;
        }
      }
    }
    
    if (thicknessVal > 0) {
      return this.dilate(dstData, thicknessVal);
    }
    
    return dstData;
  },

  /**
   * Difference of Gaussians (DoG) Line Art Generator.
   * Computes DoG = 1.01 * Blur(sigma1) - Blur(sigma2).
   */
  differenceOfGaussians: function (srcData, threshold, thicknessVal = 0, sigma1Radius = 1.0) {
    const width = srcData.width;
    const height = srcData.height;
    
    // Blur 1 (Narrow)
    const blur1 = this.gaussianBlur(srcData, sigma1Radius);
    // Blur 2 (Wide - standard scale ratio is 1.6)
    const blur2 = this.gaussianBlur(srcData, sigma1Radius * 1.6);
    
    const d1 = blur1.data;
    const d2 = blur2.data;
    
    const dstData = new ImageData(width, height);
    const dst = dstData.data;
    dst.fill(255); // Default to white background
    
    // Scale and threshold parameter
    const tau = 0.99; 
    const th = threshold / 255;
    
    for (let i = 0; i < d1.length; i += 4) {
      const g1 = d1[i];
      const g2 = d2[i];
      
      // DoG calculation
      const val = (1 + tau) * g1 - tau * g2;
      const normVal = val / 255;
      
      // Threshold check
      if (normVal < th) {
        dst[i] = 0;
        dst[i + 1] = 0;
        dst[i + 2] = 0;
      }
    }
    
    if (thicknessVal > 0) {
      return this.dilate(dstData, thicknessVal);
    }
    
    return dstData;
  },

  /**
   * Morphological Dilation to adjust line thickness.
   * Thicken black pixels by spreading them to adjacent white pixels.
   */
  dilate: function (srcData, radius) {
    if (radius <= 0) return srcData;
    
    const width = srcData.width;
    const height = srcData.height;
    const src = srcData.data;
    
    const dstData = new ImageData(width, height);
    const dst = dstData.data;
    
    // Initialize destination with white background
    dst.fill(255);
    
    const r = Math.round(radius);
    
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const srcIdx = (y * width + x) * 4;
        
        // If source pixel is black (line)
        if (src[srcIdx] === 0) {
          // Spread black to neighbors in a circle/box of radius r
          for (let dy = -r; dy <= r; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= height) continue;
            
            for (let dx = -r; dx <= r; dx++) {
              const nx = x + dx;
              if (nx < 0 || nx >= width) continue;
              
              // Circle check for smooth rounded line endings
              if (dx * dx + dy * dy > r * r) continue;
              
              const dstIdx = (ny * width + nx) * 4;
              dst[dstIdx] = 0;
              dst[dstIdx + 1] = 0;
              dst[dstIdx + 2] = 0;
            }
          }
        }
      }
    }
    
    return dstData;
  },

  /**
   * Inverts lines from Black on White to White on Black.
   */
  invert: function (srcData) {
    const data = srcData.data;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 255 - data[i];
      data[i + 1] = 255 - data[i + 1];
      data[i + 2] = 255 - data[i + 2];
    }
    return srcData;
  },

  /**
   * Converts white pixels in a black-line image to completely transparent.
   */
  makeTransparent: function (srcData) {
    const data = srcData.data;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      
      // If pixel is white or near-white, set alpha to 0
      if (r > 240 && g > 240 && b > 240) {
        data[i + 3] = 0;
      }
    }
    return srcData;
  }
};
