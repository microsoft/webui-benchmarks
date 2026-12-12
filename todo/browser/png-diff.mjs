// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { Buffer } from "node:buffer";
import { deflateSync, inflateSync } from "node:zlib";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let index = 0; index < buffer.length; index += 1) {
    crc = CRC_TABLE[(crc ^ buffer[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) {
    return a;
  }
  if (pb <= pc) {
    return b;
  }
  return c;
}

function samplesPerPixel(colorType) {
  switch (colorType) {
    case 0:
      return 1;
    case 2:
      return 3;
    case 3:
      return 1;
    case 4:
      return 2;
    case 6:
      return 4;
    default:
      throw new Error(`Unsupported PNG color type: ${colorType}`);
  }
}

export function readPngDimensions(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error("Invalid PNG buffer: missing PNG signature or IHDR chunk");
  }
  const ihdrLength = buffer.readUInt32BE(8);
  const ihdrType = buffer.toString("ascii", 12, 16);
  if (ihdrType !== "IHDR" || ihdrLength !== 13) {
    throw new Error(
      `Invalid PNG buffer: expected 13-byte IHDR chunk, found ${ihdrType} (${ihdrLength})`,
    );
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width === 0 || height === 0) {
    throw new Error(`Invalid PNG dimensions: ${width}x${height}`);
  }
  return { height, width };
}

export function decodePng(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error("Invalid PNG buffer: missing PNG signature");
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let hasIhdr = false;
  let hasIend = false;
  let palette = null;
  let transparency = null;
  const idatChunks = [];

  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) {
      throw new Error(`Truncated PNG chunk '${type}' at offset ${offset}`);
    }
    const chunkData = buffer.subarray(dataStart, dataEnd);
    offset = dataEnd + 4;

    if (type === "IHDR") {
      if (length !== 13) {
        throw new Error(`Invalid IHDR length: ${length}`);
      }
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8];
      colorType = chunkData[9];
      const compressionMethod = chunkData[10];
      const filterMethod = chunkData[11];
      const interlaceMethod = chunkData[12];
      if (width === 0 || height === 0) {
        throw new Error(`Invalid PNG dimensions: ${width}x${height}`);
      }
      if (compressionMethod !== 0 || filterMethod !== 0) {
        throw new Error(
          `Unsupported PNG compression/filter method: ${compressionMethod}/${filterMethod}`,
        );
      }
      if (interlaceMethod !== 0) {
        throw new Error(
          `Unsupported interlaced PNG (interlaceMethod=${interlaceMethod})`,
        );
      }
      if (bitDepth !== 8 && bitDepth !== 16) {
        throw new Error(`Unsupported PNG bit depth: ${bitDepth}`);
      }
      if (colorType === 3 && bitDepth !== 8) {
        throw new Error(`Unsupported indexed PNG bit depth: ${bitDepth}`);
      }
      hasIhdr = true;
    } else if (type === "PLTE") {
      if (length % 3 !== 0) {
        throw new Error(`Invalid PLTE chunk length: ${length}`);
      }
      palette = chunkData;
    } else if (type === "tRNS") {
      transparency = chunkData;
    } else if (type === "IDAT") {
      idatChunks.push(chunkData);
    } else if (type === "IEND") {
      hasIend = true;
      break;
    }
  }

  if (!hasIhdr || !hasIend || idatChunks.length === 0) {
    throw new Error("Incomplete PNG buffer: missing IHDR, IDAT, or IEND chunk");
  }

  const channels = samplesPerPixel(colorType);
  const bytesPerChannel = bitDepth / 8;
  const bytesPerPixel = channels * bytesPerChannel;
  const stride = width * bytesPerPixel;
  const expectedLength = height * (1 + stride);
  const inflated = inflateSync(Buffer.concat(idatChunks));
  if (inflated.length < expectedLength) {
    throw new Error(
      `Decompressed PNG data too short: expected ${expectedLength}, got ${inflated.length}`,
    );
  }

  const raw = new Uint8Array(height * stride);
  for (let y = 0; y < height; y += 1) {
    const srcRowStart = y * (1 + stride);
    const filterType = inflated[srcRowStart];
    const dstRowStart = y * stride;
    const prevRowStart = (y - 1) * stride;

    for (let x = 0; x < stride; x += 1) {
      const value = inflated[srcRowStart + 1 + x];
      const left = x >= bytesPerPixel ? raw[dstRowStart + x - bytesPerPixel] : 0;
      const up = y > 0 ? raw[prevRowStart + x] : 0;
      const upLeft = y > 0 && x >= bytesPerPixel
        ? raw[prevRowStart + x - bytesPerPixel]
        : 0;
      let decoded;
      switch (filterType) {
        case 0:
          decoded = value;
          break;
        case 1:
          decoded = (value + left) & 0xff;
          break;
        case 2:
          decoded = (value + up) & 0xff;
          break;
        case 3:
          decoded = (value + ((left + up) >>> 1)) & 0xff;
          break;
        case 4:
          decoded = (value + paethPredictor(left, up, upLeft)) & 0xff;
          break;
        default:
          throw new Error(
            `Unsupported PNG scanline filter type ${filterType} on row ${y}`,
          );
      }
      raw[dstRowStart + x] = decoded;
    }
  }

  if (colorType === 6 && bitDepth === 8) {
    return { data: raw, height, width };
  }

  const rgba = new Uint8Array(width * height * 4);
  const pixelCount = width * height;
  if (colorType === 6 && bitDepth === 16) {
    for (let i = 0; i < pixelCount; i += 1) {
      const src = i * 8;
      const dst = i * 4;
      rgba[dst] = raw[src];
      rgba[dst + 1] = raw[src + 2];
      rgba[dst + 2] = raw[src + 4];
      rgba[dst + 3] = raw[src + 6];
    }
  } else if (colorType === 2) {
    const trnsR = transparency !== null && transparency.length >= 2
      ? (bitDepth === 16 ? transparency.readUInt16BE(0) : transparency[1])
      : -1;
    const trnsG = transparency !== null && transparency.length >= 4
      ? (bitDepth === 16 ? transparency.readUInt16BE(2) : transparency[3])
      : -1;
    const trnsB = transparency !== null && transparency.length >= 6
      ? (bitDepth === 16 ? transparency.readUInt16BE(4) : transparency[5])
      : -1;
    for (let i = 0; i < pixelCount; i += 1) {
      const src = i * bytesPerPixel;
      const dst = i * 4;
      if (bitDepth === 8) {
        const r = raw[src];
        const g = raw[src + 1];
        const b = raw[src + 2];
        rgba[dst] = r;
        rgba[dst + 1] = g;
        rgba[dst + 2] = b;
        rgba[dst + 3] = r === trnsR && g === trnsG && b === trnsB ? 0 : 255;
      } else {
        const r16 = (raw[src] << 8) | raw[src + 1];
        const g16 = (raw[src + 2] << 8) | raw[src + 3];
        const b16 = (raw[src + 4] << 8) | raw[src + 5];
        rgba[dst] = raw[src];
        rgba[dst + 1] = raw[src + 2];
        rgba[dst + 2] = raw[src + 4];
        rgba[dst + 3] = r16 === trnsR && g16 === trnsG && b16 === trnsB ? 0 : 255;
      }
    }
  } else if (colorType === 0) {
    const trnsGray = transparency !== null && transparency.length >= 2
      ? (bitDepth === 16 ? transparency.readUInt16BE(0) : transparency[1])
      : -1;
    for (let i = 0; i < pixelCount; i += 1) {
      const src = i * bytesPerPixel;
      const dst = i * 4;
      const gray = raw[src];
      const grayFull = bitDepth === 16 ? (raw[src] << 8) | raw[src + 1] : gray;
      rgba[dst] = gray;
      rgba[dst + 1] = gray;
      rgba[dst + 2] = gray;
      rgba[dst + 3] = grayFull === trnsGray ? 0 : 255;
    }
  } else if (colorType === 4) {
    for (let i = 0; i < pixelCount; i += 1) {
      const src = i * bytesPerPixel;
      const dst = i * 4;
      const gray = raw[src];
      const alpha = raw[src + bytesPerChannel];
      rgba[dst] = gray;
      rgba[dst + 1] = gray;
      rgba[dst + 2] = gray;
      rgba[dst + 3] = alpha;
    }
  } else if (colorType === 3) {
    if (palette === null) {
      throw new Error("Indexed PNG is missing a PLTE chunk");
    }
    const paletteEntries = palette.length / 3;
    for (let i = 0; i < pixelCount; i += 1) {
      const idx = raw[i];
      if (idx >= paletteEntries) {
        throw new Error(`Indexed PNG palette index out of range: ${idx}`);
      }
      const dst = i * 4;
      rgba[dst] = palette[idx * 3];
      rgba[dst + 1] = palette[idx * 3 + 1];
      rgba[dst + 2] = palette[idx * 3 + 2];
      rgba[dst + 3] = transparency !== null && idx < transparency.length
        ? transparency[idx]
        : 255;
    }
  }

  return { data: rgba, height, width };
}

function makeChunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const lengthBytes = Buffer.alloc(4);
  lengthBytes.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBytes = Buffer.alloc(4);
  crcBytes.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lengthBytes, typeBytes, data, crcBytes]);
}

export function encodePng(
  { data, height, width },
  { compressionLevel = 6 } = {},
) {
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    throw new RangeError(`Invalid PNG dimensions: ${width}x${height}`);
  }
  const expectedBytes = width * height * 4;
  if (data.length !== expectedBytes) {
    throw new RangeError(
      `RGBA buffer length ${data.length} does not match ${width}x${height}x4 (${expectedBytes})`,
    );
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // deflate compression
  ihdr[11] = 0; // adaptive filter
  ihdr[12] = 0; // non-interlaced

  const stride = width * 4;
  const filtered = Buffer.alloc(height * (1 + stride));
  const source = Buffer.isBuffer(data)
    ? data
    : Buffer.from(data.buffer, data.byteOffset, data.byteLength);

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * (1 + stride);
    filtered[rowOffset] = 0;
    source.copy(filtered, rowOffset + 1, y * stride, (y + 1) * stride);
  }

  const compressed = deflateSync(filtered, { level: compressionLevel });
  return Buffer.concat([
    PNG_SIGNATURE,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function asBufferView(bytes) {
  return Buffer.isBuffer(bytes)
    ? bytes
    : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export function compareRgbaImages(
  baseline,
  actual,
  { compressionLevel = 6, generateDiff = true, threshold = 0 } = {},
) {
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 255) {
    throw new RangeError(
      `threshold must be an integer between 0 and 255, received ${threshold}`,
    );
  }

  const dimensionMismatch =
    baseline.width !== actual.width || baseline.height !== actual.height;
  if (!dimensionMismatch && asBufferView(baseline.data).equals(asBufferView(actual.data))) {
    return {
      actualDimensions: { height: actual.height, width: actual.width },
      baselineDimensions: { height: baseline.height, width: baseline.width },
      boundingBox: null,
      diffPercent: 0,
      diffPixels: 0,
      diffPng: null,
      dimensionMismatch: false,
      exactByteMatch: false,
      height: baseline.height,
      match: true,
      maxChannelDelta: 0,
      totalPixels: baseline.width * baseline.height,
      width: baseline.width,
    };
  }

  const width = Math.max(baseline.width, actual.width);
  const height = Math.max(baseline.height, actual.height);
  const totalPixels = width * height;
  const diffData = generateDiff ? new Uint8Array(totalPixels * 4) : null;

  let diffPixels = 0;
  let maxChannelDelta = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    const inBaseY = y < baseline.height;
    const inActualY = y < actual.height;
    for (let x = 0; x < width; x += 1) {
      const inBase = inBaseY && x < baseline.width;
      const inActual = inActualY && x < actual.width;
      const dst = (y * width + x) * 4;

      if (inBase && inActual) {
        const bOffset = (y * baseline.width + x) * 4;
        const aOffset = (y * actual.width + x) * 4;
        const dr = Math.abs(baseline.data[bOffset] - actual.data[aOffset]);
        const dg = Math.abs(baseline.data[bOffset + 1] - actual.data[aOffset + 1]);
        const db = Math.abs(baseline.data[bOffset + 2] - actual.data[aOffset + 2]);
        const da = Math.abs(baseline.data[bOffset + 3] - actual.data[aOffset + 3]);
        const delta = Math.max(dr, dg, db, da);

        if (delta > maxChannelDelta) {
          maxChannelDelta = delta;
        }
        if (delta > threshold) {
          diffPixels += 1;
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
          if (diffData !== null) {
            diffData[dst] = 255;
            diffData[dst + 1] = 0;
            diffData[dst + 2] = 128;
            diffData[dst + 3] = 255;
          }
        } else if (diffData !== null) {
          const lum = Math.round(
            baseline.data[bOffset] * 0.299
              + baseline.data[bOffset + 1] * 0.587
              + baseline.data[bOffset + 2] * 0.114,
          );
          const washed = Math.round(lum * 0.22 + 230 * 0.78);
          diffData[dst] = washed;
          diffData[dst + 1] = washed;
          diffData[dst + 2] = washed;
          diffData[dst + 3] = 255;
        }
      } else {
        diffPixels += 1;
        maxChannelDelta = 255;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (diffData !== null) {
          diffData[dst] = 255;
          diffData[dst + 1] = 115;
          diffData[dst + 2] = 0;
          diffData[dst + 3] = 255;
        }
      }
    }
  }

  const match = !dimensionMismatch && diffPixels === 0;
  const boundingBox = maxX >= minX && maxY >= minY
    ? {
        height: maxY - minY + 1,
        width: maxX - minX + 1,
        x: minX,
        y: minY,
      }
    : null;
  const diffPng = !match && diffData !== null
    ? encodePng({ data: diffData, height, width }, { compressionLevel })
    : null;

  return {
    actualDimensions: { height: actual.height, width: actual.width },
    baselineDimensions: { height: baseline.height, width: baseline.width },
    boundingBox,
    diffPercent: totalPixels === 0 ? 0 : (diffPixels / totalPixels) * 100,
    diffPixels,
    diffPng,
    dimensionMismatch,
    exactByteMatch: false,
    height,
    match,
    maxChannelDelta,
    totalPixels,
    width,
  };
}

export function comparePngBuffers(
  baselineInput,
  actualInput,
  { compressionLevel = 6, generateDiff = true, threshold = 0 } = {},
) {
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 255) {
    throw new RangeError(
      `threshold must be an integer between 0 and 255, received ${threshold}`,
    );
  }
  const baselineBuffer = Buffer.isBuffer(baselineInput)
    ? baselineInput
    : Buffer.from(baselineInput);
  const actualBuffer = Buffer.isBuffer(actualInput)
    ? actualInput
    : Buffer.from(actualInput);

  if (baselineBuffer.equals(actualBuffer)) {
    const dimensions = readPngDimensions(baselineBuffer);
    return {
      actualDimensions: { ...dimensions },
      baselineDimensions: { ...dimensions },
      boundingBox: null,
      diffPercent: 0,
      diffPixels: 0,
      diffPng: null,
      dimensionMismatch: false,
      exactByteMatch: true,
      height: dimensions.height,
      match: true,
      maxChannelDelta: 0,
      totalPixels: dimensions.width * dimensions.height,
      width: dimensions.width,
    };
  }

  return compareRgbaImages(
    decodePng(baselineBuffer),
    decodePng(actualBuffer),
    { compressionLevel, generateDiff, threshold },
  );
}
