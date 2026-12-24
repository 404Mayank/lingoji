#!/bin/sh
# Installs lingoji into Vicinae, or updates it. What it has learned is kept.
# curl -fsSL https://raw.githubusercontent.com/404Mayank/lingoji/main/install.sh | sh
set -eu

main() {
	url=${LINGOJI_URL:-https://github.com/404Mayank/lingoji/releases/latest/download/lingoji.tar.gz}
	extensions=${XDG_DATA_HOME:-$HOME/.local/share}/vicinae/extensions

	if ! command -v vicinae >/dev/null; then
		echo "lingoji is an extension for Vicinae, which isn't installed: https://docs.vicinae.com" >&2
		exit 1
	fi
	mkdir -p "$extensions"
	# What a killed install left behind. A recent one may still be running.
	find "$extensions" -maxdepth 1 -name ".lingoji-*" -mmin +60 -exec rm -rf {} +
	# Unpacked next to the old version first, so that a failed download changes nothing.
	new=$(mktemp -d "$extensions/.lingoji-XXXXXX")
	trap 'rm -rf "$new"' EXIT
	trap 'exit 1' HUP INT TERM
	echo "Downloading lingoji (42 MB)..."
	curl -fL --progress-bar "$url" -o "$new/lingoji.tar.gz"
	tar -xzf "$new/lingoji.tar.gz" -C "$new"
	if [ ! -f "$new/lingoji/package.json" ]; then
		echo "The download isn't a lingoji release. Nothing was changed." >&2
		exit 1
	fi
	# Not interrupted from here on: Vicinae forgets the settings of an extension that goes missing.
	trap '' HUP INT TERM
	if [ -e "$extensions/lingoji" ] || [ -L "$extensions/lingoji" ]; then mv "$extensions/lingoji" "$new/old"; fi
	mv -T "$new/lingoji" "$extensions/lingoji"

	if timeout 10 vicinae "vicinae://api/extensions/develop/refresh?id=lingoji" >/dev/null 2>&1; then
		echo "Done. Open Vicinae and run \"Search Emoji by Mood\"."
	else
		echo "Done. Start Vicinae and run \"Search Emoji by Mood\"."
	fi
	echo "To open it with a key, bind one to: vicinae vicinae://launch/@zyrus/lingoji/search"
}

main
