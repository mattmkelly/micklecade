Mediabunny 1.66.8 and its AAC encoder, from npm (mediabunny, @mediabunny/aac-encoder).
Source: https://github.com/Vanilagy/mediabunny   License: MPL-2.0 (see LICENSE)
Only shared/mp4.js uses these, and only in a browser that can't record MP4 itself (Firefox).
Renamed .mjs -> .js so every web server sends them as scripts; in aac-encoder.min.js the import
of "mediabunny" points to ./mediabunny.min.js. Nothing else is changed.
