#!/bin/sh
# Builds build/lingoji.tar.gz, the download that the README points to. Installs and publishes nothing.
set -e
cd "$(dirname "$0")/.."
rm -rf build/lingoji build/lingoji.tar.gz
mkdir -p build
node scripts/build_index.ts picker/assets
(cd picker && npx vici build -o "$PWD/../build/lingoji")
cp LICENSE build/lingoji/
cp data/LICENSES.txt build/lingoji/THIRD-PARTY-LICENSES.txt
tar -C build -czf build/lingoji.tar.gz lingoji
ls -lh build/lingoji.tar.gz
