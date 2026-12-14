#!/bin/sh
set -eu

# Run from the unpacked upstream source directory with Git for Windows
# and the w64devkit x64 2.12.1 bin directory available on PATH.
export SOURCE_DATE_EPOCH=1797079740 TZ=UTC

case "${1:-}" in
  aria2)
    CC=gcc CXX=g++ CXXFLAGS="-O2 -std=gnu++11" ./configure \
      --host=x86_64-w64-mingw32 --disable-dependency-tracking --disable-nls \
      --disable-bittorrent --disable-metalink --with-wintls --without-libexpat \
      --without-libxml2 --without-libssh2 --without-libcares --without-libgmp \
      --without-libz --without-sqlite3 --without-openssl --without-gnutls \
      --without-libnettle --without-libgcrypt ARIA2_STATIC=yes LDFLAGS=-static
    ;;
  ffmpeg)
    printf '%s\n' 'n9.1-34-g0cad0744d7' > FF_VERSION
    ./configure --target-os=mingw32 --arch=x86_64 --cc=gcc --extra-ldflags=-static \
      --disable-autodetect --disable-network --disable-doc --disable-debug \
      --disable-x86asm --disable-ffplay --disable-ffprobe --disable-devices \
      --disable-encoders --enable-encoder=gif --disable-muxers --enable-muxer=gif \
      --disable-demuxers --enable-demuxer=mov --disable-protocols --enable-protocol=file \
      --enable-version3 --extra-version=twigrabber
    ;;
  *)
    printf 'Usage: %s aria2|ffmpeg [jobs]\n' "$0" >&2
    exit 2
    ;;
esac

make -j"${2:-8}" V=1
