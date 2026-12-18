// Unit VW184 (Q-A 5:67.3, 5:68.5): the original language of a book that is not Japanese.
// Every book keeps the mask "original = JA" (the keys, the field names and the labels). One book has a Chinese original.
// The Reader page marks that book only in two ways: a note above the Original text, and the language code and fonts of that text.

export type SourceLang = "ja" | "zh";

/** Book slug to original language. A slug that is not listed has a Japanese original. To mark another book, add one line. */
export const SOURCE_LANGUAGE: Record<string, SourceLang> = {
  "chinese_translation_sword_theory_part1": "zh",
};

/** The language of a book. It reads own keys only, so a slug such as "constructor" gives ja. */
export function sourceLanguage(slug: string | undefined): SourceLang {
  return slug !== undefined && Object.prototype.hasOwnProperty.call(SOURCE_LANGUAGE, slug) ? SOURCE_LANGUAGE[slug] : "ja";
}

/** The language of the book of a page. A page id is "<slug>/p001" (see emptyPage in components/ReaderBook.tsx). */
export function sourceLanguageOfPage(pageId: string): SourceLang {
  return sourceLanguage(pageId.split("/")[0]);
}

/** The note above the Original text of a Chinese book. This is the only place of its text. */
export const ZH_SOURCE_NOTE = "The original of this book is in Chinese.";

/** The note of a language, or null when the original is Japanese. */
export function sourceNote(lang: SourceLang): string | null {
  return lang === "zh" ? ZH_SOURCE_NOTE : null;
}

/** The value of the lang attribute of the Original text. zh-Hant is traditional Chinese. */
export function sourceHtmlLang(lang: SourceLang): string {
  return lang === "zh" ? "zh-Hant" : "ja";
}

/** Traditional Chinese system fonts. Mincho and Gothic keep their meaning: a serif list and a sans list. A generic name is not here, because it ends the search. */
const ZH_FONTS = {
  mincho: '"Songti TC", "Noto Serif TC", "PMingLiU"',
  gothic: '"PingFang TC", "Noto Sans TC", "Microsoft JhengHei"',
} as const;

/** The font list of the Original text. A Japanese book gets the stack unchanged. A Chinese book gets the Chinese fonts first, then the stack. */
export function sourceFontFamily(lang: SourceLang, font: keyof typeof ZH_FONTS, stack: string): string {
  return lang === "zh" ? `${ZH_FONTS[font]}, ${stack}` : stack;
}
