#!/bin/sh
# Removes lingoji from Vicinae. Asks what to do with the words it learned, unless a flag says it.
# curl -fsSL https://raw.githubusercontent.com/404Mayank/lingoji/main/uninstall.sh | sh
set -eu

usage() {
	cat <<-END
	usage: uninstall.sh [--keep-words | --all]

	  --keep-words  remove lingoji, keep the words it learned for a later install
	  --all         remove lingoji and everything it learned

	Without a flag it asks.
	END
}

main() {
	data=${XDG_DATA_HOME:-$HOME/.local/share}
	app=$data/vicinae/extensions/lingoji
	words=$data/lingoji
	remove=

	for flag in "$@"; do
		case $flag in
			--keep-words | --all) [ -z "$remove" ] || { usage >&2; exit 2; }; remove=$flag ;;
			-h | --help) usage; exit ;;
			*) echo "Unknown option: $flag" >&2; usage >&2; exit 2 ;;
		esac
	done

	if [ ! -e "$app" ] && [ ! -L "$app" ] && [ ! -d "$words" ]; then
		echo "lingoji isn't installed."
		exit
	fi

	if [ -z "$remove" ]; then
		# Piped into sh, the script itself is on standard input, so the answer has to come from the terminal.
		if ! (: </dev/tty) 2>/dev/null; then
			echo "Nothing removed: there is no terminal to ask in, so pass a flag." >&2
			usage >&2
			exit 2
		fi
		cat <<-END
		Remove lingoji?
		  1) Yes, but keep the words it learned
		  2) Yes, and delete the words it learned too. This can't be undone
		  Anything else cancels
		END
		printf '> '
		read -r answer </dev/tty || answer=
		case $answer in
			1) remove=--keep-words ;;
			2) remove=--all ;;
			*) echo "Nothing removed."; exit ;;
		esac
	fi

	# With what an interrupted install may have left.
	rm -rf "$app" "$data/vicinae/support/lingoji" "$data/vicinae/extensions"/.lingoji-*
	if [ "$remove" = --all ]; then
		# Only its own files, in case something else was put there.
		for file in lessons.jsonl draft.json pins.json; do
			if [ -L "$words/$file" ]; then echo "$words/$file was a link. The file it points to is still there."; fi
			rm -f "$words/$file"
		done
		if [ -d "$words" ]; then rmdir "$words" 2>/dev/null || echo "Left $words, because it isn't empty or is a link."; fi
		echo "Removed lingoji and what it learned."
	elif [ -d "$words" ]; then
		echo "Removed lingoji. The words it learned are still in $words"
	else
		echo "Removed lingoji."
	fi
	if command -v vicinae >/dev/null; then
		timeout 10 vicinae "vicinae://api/extensions/develop/refresh?id=lingoji" >/dev/null 2>&1 || true
	fi
	echo "If you gave it a key, remove that from your own config."
}

main "$@"
