/** 마지막 글자의 받침에 맞춰 조사를 고른다. 한글이 아니면 숫자만 받침을 판단하고 나머지는 받침 없음으로 본다. */
export function withParticle(word: string, consonant: string, vowel: string) {
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0);
  const final = code >= 0xac00 && code <= 0xd7a3 ? (code - 0xac00) % 28 !== 0 : '0136780'.includes(last) && last !== '';
  return word + (final ? consonant : vowel);
}
