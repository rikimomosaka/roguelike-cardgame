// src/Client/src/v2/ui/PixelNumber.tsx
// ドットで打った数字と英字（pixelDigits.ts）を並べて出す。読み上げには、もとの字をそのまま渡す。
import { DIGIT_HEIGHT, DIGIT_WIDTH, GLYPH_LEFT, glyphWidth, isDigit, SHEET_WIDTH, type DigitTone } from './pixelDigits'

type Props = {
  value: number | string
  /** 1 ドットの大きさ（舞台の px）。 */
  dot?: number
  tone?: DigitTone
  className?: string
}

export function PixelNumber({ value, dot = 2, tone = 'white', className }: Props) {
  const text = String(value)
  return (
    <span className={className ? `kv-digits ${className}` : 'kv-digits'} role="img" aria-label={text} style={{ height: DIGIT_HEIGHT * dot, paddingRight: dot }}>
      {[...text].map((key, index) => (
        isDigit(key)
          ? (
            <i
              key={index}
              style={{
                width: glyphWidth(key) * dot, height: DIGIT_HEIGHT * dot, marginRight: -dot,
                backgroundImage: `var(--kv-num-${tone})`, backgroundSize: `${SHEET_WIDTH * dot}px ${DIGIT_HEIGHT * dot}px`,
                backgroundPosition: `${-GLYPH_LEFT[key] * dot}px 0`,
              }}
            />
          )
          : <i key={index} style={{ width: DIGIT_WIDTH * dot * 0.5 }} />
      ))}
    </span>
  )
}
