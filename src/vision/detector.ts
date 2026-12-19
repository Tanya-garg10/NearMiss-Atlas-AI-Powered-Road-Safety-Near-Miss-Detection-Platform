import * as tf from '@tensorflow/tfjs';
import * as cocoSsd from '@tensorflow-models/coco-ssd';
import type { DetectionBox, RoadUserClass } from '../types/atlas';

const ALLOWED_CLASSES = new Set<RoadUserClass>([
  'person',
  'motorcycle',
  'bicycle',
  'car',
  'bus',
  'truck',
]);

let loadedModel: cocoSsd.ObjectDetection | null = null;
let loadedVariant: 'lite_mobilenet_v2' | 'mobilenet_v2' | null = null;
let loadPromise: Promise<cocoSsd.ObjectDetection> | null = null;

export interface DetectorStatus {
  loaded: boolean;
  variant: 'lite_mobilenet_v2' | 'mobilenet_v2' | null;
  backend: string;
}

export function getDetectorStatus(): DetectorStatus {
  return {
    loaded: Boolean(loadedModel),
    variant: loadedVariant,
    backend: tf.getBackend() || 'initializing',
  };
}

export function getEngineLabel(variant: 'lite_mobilenet_v2' | 'mobilenet_v2' = 'lite_mobilenet_v2'): string {
  return variant === 'mobilenet_v2'
    ? 'COCO-SSD MobileNet v2 (TensorFlow.js)'
    : 'COCO-SSD Lite MobileNet v2 (TensorFlow.js)';
}

export async function ensureDetectorLoaded(
  variant: 'lite_mobilenet_v2' | 'mobilenet_v2' = 'lite_mobilenet_v2',
  onStatus?: (msg: string) => void
): Promise<cocoSsd.ObjectDetection> {
  if (loadedModel && loadedVariant === variant) {
    return loadedModel;
  }

  if (loadPromise && loadedVariant === variant) {
    return loadPromise;
  }

  loadedVariant = variant;
  loadPromise = (async () => {
    onStatus?.('Initialising TensorFlow.js runtime...');
    await tf.ready();
    try {
      await tf.setBackend('webgl');
    } catch {
      await tf.setBackend('cpu');
    }
    onStatus?.(`Loading pretrained COCO-SSD (${variant}) weights...`);
    const model = await cocoSsd.load({ base: variant });
    loadedModel = model;
    onStatus?.('Detector ready.');
    return model;
  })().catch((err) => {
    loadedModel = null;
    loadedVariant = null;
    loadPromise = null;
    throw err;
  });

  return loadPromise;
}

export async function detectRoadUsers(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  confidenceThreshold: number,
  variant: 'lite_mobilenet_v2' | 'mobilenet_v2' = 'lite_mobilenet_v2'
): Promise<DetectionBox[]> {
  const model = await ensureDetectorLoaded(variant);
  const raw = await model.detect(source, 40, Math.min(confidenceThreshold, 0.2));

  const results: DetectionBox[] = [];
  for (const pred of raw) {
    const cls = pred.class.toLowerCase();
    // Map COCO labels cleanly to our 6 road-user classes
    if (!ALLOWED_CLASSES.has(cls as RoadUserClass)) continue;
    const [x, y, w, h] = pred.bbox;
    if (w <= 2 || h <= 2) continue;
    results.push({
      x,
      y,
      w,
      h,
      className: cls as RoadUserClass,
      confidence: pred.score,
    });
  }
  return results;
}
