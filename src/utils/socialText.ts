/**
 * Plain-text cleanup for social platforms that do not render markdown.
 */
export function stripMarkdownBold(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/gs, '$1')
    .replace(/\*\*/g, '');
}

export function preparePlainSocialPost(text: string): string {
  return boldSocialNumbersAndBrand(stripMarkdownBold(text)).trim();
}

/** Plain-text platforms do not render HTML/Markdown bold. Mathematical Bold
 * keeps figures and the brand visually bold without breaking report links. */
export function boldSocialNumbersAndBrand(text: string): string {
  const bold = (value: string) => Array.from(value).map(character => {
    const code = character.codePointAt(0)!;
    if (code >= 48 && code <= 57) return String.fromCodePoint(0x1d7ce + code - 48);
    if (code >= 65 && code <= 90) return String.fromCodePoint(0x1d400 + code - 65);
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1d41a + code - 97);
    return character;
  }).join('');
  return text.split(/(https?:\/\/\S+|@[\w]+|#[\w]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,})/g)
    .map(part => /^(https?:\/\/|[@#][\w]+$|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}$)/.test(part)
      ? part
      : part.replace(/Ken Research/gi, match => bold(match)).replace(/[0-9]+/g, match => bold(match)))
    .join('');
}
