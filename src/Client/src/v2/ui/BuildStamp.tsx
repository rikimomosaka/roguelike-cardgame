// src/Client/src/v2/ui/BuildStamp.tsx
// 版の印（例「版 12-28 a1b2c3d」）を、画面の隅に小さく出す。表紙と、旅の途中のメニューに置く（styles/pixel.css の .kv-stamp）。
import { BUILD_STAMP_LABEL } from '../../buildStamp'

export function BuildStamp() {
  return <small className="kv-stamp">{BUILD_STAMP_LABEL}</small>
}
