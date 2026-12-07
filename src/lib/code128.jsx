/**
 * Billqt Code 128 Barcode Generator (Pure React & SVG - Zero Dependencies)
 * Implements ISO/IEC 15417 Standard for Code 128 (subsets B and C)
 */

export const CODE128_PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213", // 0-9
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132", // 10-19
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211", // 20-29
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313", // 30-39
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331", // 40-49
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111", // 50-59
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214", // 60-69
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111", // 70-79
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141", // 80-89
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141", // 90-99
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112" // 100-106 (99=Code C, 100=Code B, 104=Start B, 105=Start C, 106=Stop)
]

/**
 * Encode text as Code 128: set B for letters and symbols, set C (two digits per symbol) for runs of digits.
 * Set C makes "SLP-000053" about 15% shorter, so each bar can be printed wider, which scanners read far more easily.
 * Runs of digits use set C when they are long enough to save space (4+ at the start or end, 6+ in the middle).
 */
const START_B = 104
const START_C = 105
const STOP = 106
const CODE_B = 100 // switch to set B (from set C)
const CODE_C = 99  // switch to set C (from set B)

const isDigitAt = (s, i) => i < s.length && s.charCodeAt(i) >= 48 && s.charCodeAt(i) <= 57
const digitRunAt = (s, i) => { let j = i; while (isDigitAt(s, j)) j++; return j - i }
const setBValue = (code) => (code < 32 || code > 127 ? 0 : code - 32) // characters set B cannot hold become a space

export function encodeCode128(text) {
  const clean = String(text || "").trim()
  if (!clean) return null

  const values = []
  const firstRun = digitRunAt(clean, 0)
  let set = firstRun >= 4 || (firstRun === clean.length && firstRun >= 2) ? "C" : "B"
  values.push(set === "C" ? START_C : START_B)

  let i = 0
  while (i < clean.length) {
    if (set === "C") {
      if (isDigitAt(clean, i) && isDigitAt(clean, i + 1)) {
        values.push(Number(clean.slice(i, i + 2)))
        i += 2
      } else {
        values.push(CODE_B)
        set = "B"
      }
      continue
    }
    const run = digitRunAt(clean, i)
    if (run >= 6 || (run >= 4 && i + run === clean.length)) {
      if (run % 2 === 1) {
        values.push(setBValue(clean.charCodeAt(i))) // odd run: its first digit stays in set B
        i += 1
      }
      values.push(CODE_C)
      set = "C"
      continue
    }
    values.push(setBValue(clean.charCodeAt(i)))
    i += 1
  }

  // checksum: the start value plus each following value times its position
  let sum = values[0]
  for (let k = 1; k < values.length; k++) sum += values[k] * k
  values.push(sum % 103)
  values.push(STOP)

  let patternStr = ""
  for (const v of values) {
    patternStr += CODE128_PATTERNS[v]
  }

  const quietZoneModules = 14
  let currentModuleX = quietZoneModules
  const bars = []

  for (let i = 0; i < patternStr.length; i++) {
    const width = parseInt(patternStr[i], 10)
    const isBar = i % 2 === 0

    if (isBar) {
      bars.push({ x: currentModuleX, width })
    }
    currentModuleX += width
  }

  const totalModules = currentModuleX + quietZoneModules

  return {
    text: clean,
    totalModules,
    quietZoneModules,
    bars
  }
}

/**
 * React Component to render high-contrast SVG barcode
 */
export function Code128Barcode({
  value,
  height = 75,
  barWidth = 2.5,
  showText = true,
  className = "",
  style = {}
}) {
  const encoded = encodeCode128(value)

  if (!encoded) {
    return (
      <div style={{ color: "#94a3b8", fontSize: "0.85rem", textAlign: "center", padding: "1rem" }}>
        Invalid Barcode
      </div>
    )
  }

  const svgWidth = Math.round(encoded.totalModules * barWidth)
  const textHeight = showText ? 24 : 0
  const svgHeight = height + textHeight

  return (
    <div
      className={`slipzo-barcode-container ${className}`}
      style={{
        display: "inline-flex",
        flexDirection: "column",
        alignItems: "center",
        background: "#ffffff",
        padding: "10px 16px",
        borderRadius: "8px",
        border: "1px solid #e2e8f0",
        ...style
      }}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        width={svgWidth}
        height={svgHeight}
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        style={{
          display: "block",
          maxWidth: "100%",
          height: "auto",
          shapeRendering: "crispEdges",
          imageRendering: "pixelated"
        }}
      >
        <rect width="100%" height="100%" fill="#ffffff" shapeRendering="crispEdges" />
        {encoded.bars.map((bar, idx) => {
          const barX = Math.round(bar.x * barWidth)
          const barW = Math.round(bar.width * barWidth)
          return (
            <rect
              key={idx}
              x={barX}
              y={0}
              width={barW}
              height={height}
              fill="#000000"
              shapeRendering="crispEdges"
            />
          )
        })}
        {showText && (
          <text
            x={svgWidth / 2}
            y={height + 18}
            textAnchor="middle"
            fill="#000000"
            fontSize="14"
            fontFamily="monospace, 'Courier New', Courier, sans-serif"
            fontWeight="700"
            letterSpacing="2.5"
          >
            {encoded.text}
          </text>
        )}
      </svg>
    </div>
  )
}
