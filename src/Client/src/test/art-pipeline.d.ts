declare module '*/tools/art-pipeline/png.mjs' {
  export function readPng(file: string): { width: number; height: number; data: Uint8Array }
}
