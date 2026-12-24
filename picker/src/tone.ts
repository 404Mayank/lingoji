/** An emoji in a skin tone given as hex ("1F3FD"), or as it was when it doesn't come in one, like most families. */
export function toned(emoji: string, skinTone: string | undefined): string {
	if (!skinTone || skinTone === "none") return emoji;
	const tone = String.fromCodePoint(Number.parseInt(skinTone, 16));
	// The handshake that joins two people keeps its color.
	const result = emoji.replace(/(?!(?<=\u200d)🤝)(\p{Emoji_Modifier_Base})\ufe0f?/gu, `$1${tone}`);
	return /^\p{RGI_Emoji}$/v.test(result) ? result : emoji;
}
