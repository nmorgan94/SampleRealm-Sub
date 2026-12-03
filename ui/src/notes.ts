const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const frequencyOf = (note: number) => 440 * 2 ** ((note - 69) / 12);

// Of the nearest semitone, where 60 is C4
export function noteName(note: number) {
  const nearest = Math.round(note);
  return `${NAMES[((nearest % 12) + 12) % 12]}${Math.floor(nearest / 12) - 1}`;
}
