#!/bin/bash
set -eu
mkdir -p /tmp/av/{lists/partial,archives/partial}
cd /tmp/av
echo "deb https://deb.debian.org/debian trixie main" >sources.list
apt_local(){
 apt-get -o Dir::Etc::sourcelist=/tmp/av/sources.list -o Dir::Etc::sourceparts=- -o Dir::State::lists=/tmp/av/lists -o Dir::Cache::archives=/tmp/av/archives -o Acquire::Languages=none -o Debug::NoLocking=true "$@"
}
apt_local update
apt_local -y --download-only --no-install-recommends install xvfb pulseaudio pulseaudio-utils
for i in archives/*.deb;do dpkg-deb -x "$i" .;done
