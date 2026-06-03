declare module 'gifenc' {
  export interface GIFEncoderOptions {
    delay?: number;
    format?: 'rgba' | 'rgb565' | 'indexed';
    palette?: number[][];
    quality?: number;
  }

  export interface GIFEncoder {
    writeFrame: (rgba: Uint8Array | Uint8ClampedArray, width: number, height: number, options?: GIFEncoderOptions) => void;
    finish: () => void;
    bytes: () => Uint8Array;
    buffer: ArrayBuffer;
    stream: any;
  }

  export function GIFEncoder(opts?: { auto?: boolean }): GIFEncoder;

  export function quantize(rgba: Uint8Array | Uint8ClampedArray, maxColors: number, opts?: any): number[][];
  export function applyPalette(rgba: Uint8Array | Uint8ClampedArray, palette: number[][], format?: string): Uint8Array;
}
