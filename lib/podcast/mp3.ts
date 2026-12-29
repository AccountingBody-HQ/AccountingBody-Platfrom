// How long an MP3 sound is, read from its own frames (release C4). Every frame is walked, so a file that was cut off, or one
// that is no sound at all, is found here and not by a listener. Pure.
const RATES1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], RATES2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
const HERTZ: Readonly<Record<number, readonly number[]>> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] }

/** One frame's length in bytes and in seconds; null when these four bytes start none (Layer III only). */
function frameAt(b: Uint8Array, at: number): { bytes: number; seconds: number } | null {
  if (at + 4 > b.length || b[at] !== 0xff || (b[at + 1] & 0xe0) !== 0xe0) return null
  const version = (b[at + 1] >> 3) & 3, layer = (b[at + 1] >> 1) & 3, rate = b[at + 2] >> 4, hz = HERTZ[version]?.[(b[at + 2] >> 2) & 3]
  if (layer !== 1 || !hz || rate === 0 || rate === 15) return null
  const kbps = (version === 3 ? RATES1 : RATES2)[rate], samples = version === 3 ? 1152 : 576
  return { bytes: Math.floor((samples / 8) * kbps * 1000 / hz) + ((b[at + 2] >> 1) & 1), seconds: samples / hz }
}

/** The length in seconds of a whole MP3; null when the bytes are none, or end in the middle of a frame. */
export function secondsOfMp3(b: Uint8Array): number | null {
  let at = 0
  // The tag before the sound (title, artist): its size stands in four bytes of seven bits.
  if (b.length > 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) at = 10 + ((b[6] & 127) << 21) + ((b[7] & 127) << 14) + ((b[8] & 127) << 7) + (b[9] & 127) + (b[5] & 0x10 ? 10 : 0)
  // An older kind of tag stands behind the sound: 128 bytes that start with "TAG".
  const end = b.length > 128 && b[b.length - 128] === 0x54 && b[b.length - 127] === 0x41 && b[b.length - 126] === 0x47 ? b.length - 128 : b.length
  let seconds = 0, frames = 0
  while (at < end) {
    const f = frameAt(b, at)
    if (!f || at + f.bytes > end) return null
    seconds += f.seconds; frames++; at += f.bytes
  }
  return frames >= 10 ? seconds : null
}
