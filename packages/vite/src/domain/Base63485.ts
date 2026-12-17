/**
 * Base63485: bytes as UTF-16 code units, for binary data inside a UTF-16 HTML
 * document (SPEC.md 7.1).
 *
 * The alphabet is every code unit an HTML parser hands back unchanged from
 * the raw text of a `<script>`: all of them except the surrogates (a UTF-16
 * decoder replaces lone ones), U+0000 (replaced inside scripts), U+000D (CR
 * becomes LF) and U+003C (`<` could start `</script`). That leaves
 * 65536 − 2048 − 3 = 63485 digits.
 *
 * Bits are read 15 at a time; a 15-bit value `u` below 30717 takes one more
 * bit `b` and becomes the digit `u + 32768·b`, any other `u` is its own digit.
 * Every digit is below 63485 and tells by its range how many bits it holds, so
 * a digit carries 15.94 bits on average: 2 bytes of text hold 1.992 bytes of
 * data (+0.39%; the bound is log₂ 63485 = 15.954 bits). That is the most a
 * code unit can carry in a prefix code, and both directions are one pass.
 *
 * No dependencies: the boot script of a game file inlines this module.
 */

export const radix = 63485

/** 15-bit values below this take a 16th bit. */
const wide = radix - 0x8000

const units = new Uint16Array(radix)
const digits = new Int32Array(0x10000).fill(-1)
for (let unit = 0, digit = 0; unit < 0x10000; unit++) {
  if (unit === 0x0000 || unit === 0x000d || unit === 0x003c || (unit >= 0xd800 && unit <= 0xdfff)) continue
  units[digit] = unit
  digits[unit] = digit++
}

/** The code unit standing for `digit`. */
export const unitOf = (digit: number): number => units[digit]!

/** The digit a code unit stands for, or -1 if it is not in the alphabet. */
export const digitOf = (unit: number): number => digits[unit]!

/** Code units → string, a chunk at a time (an argument list has a size limit). */
const fromUnits = (codes: Uint16Array): string => {
  let text = ""
  for (let i = 0; i < codes.length; i += 0x2000) {
    text += String.fromCharCode.apply(null, codes.subarray(i, i + 0x2000) as unknown as Array<number>)
  }
  return text
}

/** Encodes `bytes`; decoding needs their count back (see `decode`). */
export const encode = (bytes: Uint8Array): string => {
  const out = new Uint16Array(Math.ceil((bytes.length * 8) / 15))
  let written = 0
  let acc = 0
  let bits = 0
  let read = 0
  while (read < bytes.length || bits > 0) {
    while (bits < 16 && read < bytes.length) {
      acc = (acc << 8) | bytes[read++]!
      bits += 8
    }
    let digit: number
    if (bits >= 15) {
      bits -= 15
      digit = (acc >>> bits) & 0x7fff
    } else {
      // The last bits, padded with zeros.
      digit = (acc << (15 - bits)) & 0x7fff
      bits = 0
    }
    if (digit < wide && bits > 0) {
      bits -= 1
      digit |= ((acc >>> bits) & 1) << 15
    }
    acc &= (1 << bits) - 1
    out[written++] = units[digit]!
  }
  return fromUnits(out.subarray(0, written))
}

/**
 * Decodes the `size` bytes `text` holds. Throws a `RangeError` on a code unit
 * outside the alphabet, on too few digits for `size` bytes, and on a digit
 * after the bytes are complete (every digit `encode` writes holds at least one
 * real bit, so the last one is always needed). The last digit's padding is not
 * checked: `size` is what says where the bytes end.
 */
export const decode = (text: string, size: number): Uint8Array => {
  const out = new Uint8Array(size)
  let written = 0
  let acc = 0
  let bits = 0
  for (let i = 0; i < text.length; i++) {
    const digit = digits[text.charCodeAt(i)]!
    if (digit < 0) throw new RangeError(`Base63485: U+${text.charCodeAt(i).toString(16).padStart(4, "0")} at ${i} is not a digit`)
    if (written === size) throw new RangeError(`Base63485: ${text.length - i} digits more than ${size} bytes need`)
    if (digit >= 0x8000) {
      acc = (acc << 16) | ((digit - 0x8000) << 1) | 1
      bits += 16
    } else if (digit < wide) {
      acc = (acc << 16) | (digit << 1)
      bits += 16
    } else {
      acc = (acc << 15) | digit
      bits += 15
    }
    while (bits >= 8 && written < size) {
      bits -= 8
      out[written++] = (acc >>> bits) & 0xff
    }
    acc &= (1 << bits) - 1
  }
  if (written < size) throw new RangeError(`Base63485: ${text.length} digits hold fewer than ${size} bytes`)
  return out
}
