/** short name of a sentence, shared by the recorder and the game */
export const clipKey = (s: string) => { let h = 0x811c9dc5, k = 0x1505; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h = Math.imul(h ^ c, 0x01000193) >>> 0; k = (Math.imul(k, 33) ^ c) >>> 0; } return h.toString(36) + (k % 1296).toString(36); };
