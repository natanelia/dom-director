"""Optional MP4 text tracks for the local renderer. No frame or audio re-encoding."""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
import hashlib
from html import escape
import json
from pathlib import Path
import re
import subprocess


def _timestamp(ms: int) -> str:
    # The renderer limits an excerpt to two minutes.
    minutes, rest = divmod(ms, 60000)
    return f'00:{minutes:02}:{rest // 1000:02}.{rest % 1000:03}'


def _language(tag: str) -> str:
    """MP4 needs a three-letter code. Keep the full Studio tag in the track name."""
    primary = tag.partition('-')[0].lower()
    if len(primary) == 3:
        return primary
    codes = {'en': 'eng', 'de': 'deu', 'fr': 'fra', 'es': 'spa', 'pt': 'por', 'it': 'ita',
             'zh': 'zho', 'ta': 'tam', 'ms': 'msa', 'ja': 'jpn', 'ko': 'kor', 'hi': 'hin'}
    return codes.get(primary, 'und')


def _encode(arguments: list[str], output: Path) -> None:
    command = ['ffmpeg', '-nostdin', '-v', 'error', '-n', *arguments, str(output)]
    if subprocess.run(command, capture_output=True, timeout=120).returncode:
        raise ValueError('Could not add the requested MP4 text. Check the caption text and FFmpeg build.')


@dataclass(frozen=True)
class Entry:
    start: int
    end: int
    text: str

    def chapter(self) -> str:
        if any(c in self.text for c in '\r\n\0'):
            raise ValueError('MP4 chapter titles need a single line without null characters.')
        title = re.sub(r'([\\;=#])', r'\\\1', self.text)
        return f'[CHAPTER]\nTIMEBASE=1/1000\nSTART={self.start}\nEND={self.end}\ntitle={title}\n'

    def webvtt(self) -> str:
        if '\0' in self.text or re.search(r'\n\s*\n', '\n' + self.text + '\n'):
            raise ValueError('Remove blank lines and null characters from selectable subtitles.')
        return f'{_timestamp(self.start)} --> {_timestamp(self.end)}\n{escape(self.text, quote=False)}\n\n'

    def packet(self) -> tuple[int, int, str]:
        # A plain mov_text sample is a big-endian byte length followed by UTF-8.
        # Checking it catches silent loss or styling of literal markup in FFmpeg.
        data = self.text.encode('utf-8')
        digest = hashlib.sha256(len(data).to_bytes(2, 'big') + data).hexdigest()
        return self.start, self.end - self.start, 'SHA256:' + digest


@dataclass(frozen=True)
class MovieTracks:
    chapters: tuple[Entry, ...]
    cues: tuple[Entry, ...]
    language: str

    @classmethod
    def prepare(cls, plan: dict, folder: Path) -> MovieTracks:
        """Only accept the render host's validated, clipped, relative text."""
        chapters = tuple(Entry(**item) for item in plan['chapters'])
        cues = tuple(Entry(item['start'], item['end'], item['text'].replace('\r\n', '\n'))
                     for item in plan['cues'])
        language = plan['language']
        if chapters:
            text = ';FFMETADATA1\n' + ''.join(item.chapter() for item in chapters)
            (folder / 'chapters.txt').write_text(text, encoding='utf-8')
        if cues:
            if not re.fullmatch(r'[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*', language) or len(language) > 64:
                raise ValueError('Use a short language tag on the selected caption track.')
            text = 'WEBVTT\n\n' + ''.join(item.webvtt() for item in cues)
            vtt = folder / 'captions.vtt'
            vtt.write_text(text, encoding='utf-8')
            # FFmpeg can interpret literal escape sequences and trim input.
            # Prove this build can transfer the actual text before rendering
            # any frames. Reuse these verified samples in the final movie.
            subtitles = folder / 'subtitles.mp4'
            _encode(['-f', 'webvtt', '-i', str(vtt), '-map', '0:s:0', '-c:s', 'mov_text',
                     '-disposition:s:0', 'default', '-metadata:s:s:0', 'language=' + _language(language),
                     '-metadata:s:s:0', f'handler_name=Captions ({language})'], subtitles)
            cls((), cues, language).verify(subtitles)
        return cls(chapters, cues, language)

    def mux(self, source: Path) -> Path:
        """Write only into the renderer's private temporary directory."""
        output = source.with_name('chaptered.mp4')
        command = ['-i', str(source)]
        if self.cues:
            command += ['-i', str(source.with_name('subtitles.mp4'))]
        if self.chapters:
            command += ['-f', 'ffmetadata', '-i', str(source.with_name('chapters.txt'))]
        command += ['-map', '0:v:0', '-map', '0:a:0?', '-c', 'copy']
        if self.cues:
            command += ['-map', '1:s:0', '-disposition:s:0', 'default']
        if self.chapters:
            command += ['-map_chapters', '2' if self.cues else '1']
        _encode([*command, '-movflags', '+faststart'], output)
        self.verify(output)
        return output

    def verify(self, path: Path) -> None:
        """Verify millisecond boundaries and actual payloads before publication."""
        fields = ('packet=pts_time,duration_time,size,data_hash:stream=codec_name:'
                  'stream_tags=language:stream_disposition=default:chapter=start_time,end_time:chapter_tags=title')
        command = ['ffprobe', '-v', 'error', '-select_streams', 's', '-show_packets', '-show_streams',
                   '-show_chapters', '-show_data_hash', 'sha256', '-show_entries', fields, '-of', 'json', str(path)]
        data = json.loads(subprocess.run(command, capture_output=True, timeout=60, check=True).stdout)
        chapters = [(Decimal(c['start_time']) * 1000, Decimal(c['end_time']) * 1000, c.get('tags', {}).get('title'))
                    for c in data['chapters']]
        if chapters != [(c.start, c.end, c.text) for c in self.chapters]:
            raise ValueError('FFmpeg could not preserve scene titles or chapter times. Check the scene titles.')
        streams = data['streams']
        if len(streams) != int(bool(self.cues)):
            raise ValueError('Unexpected subtitle stream count.')
        if self.cues:
            stream = streams[0]
            if (stream['codec_name'] != 'mov_text' or not stream['disposition']['default']
                    or stream['tags'].get('language') != _language(self.language)):
                raise ValueError('FFmpeg could not preserve the selected subtitle track.')
            # A two-byte empty sample clears an earlier cue during gaps.
            packets = [(Decimal(p['pts_time']) * 1000, Decimal(p['duration_time']) * 1000, p['data_hash'])
                       for p in data['packets'] if int(p['size']) > 2]
            for index, cue in enumerate(self.cues):
                if index >= len(packets) or packets[index] != cue.packet():
                    raise ValueError(f'FFmpeg changed subtitle {index + 1} at {cue.start} ms. '
                                     'Check edge spaces or formatting escapes, or use separate WebVTT.')
            if len(packets) > len(self.cues):
                raise ValueError('FFmpeg produced extra subtitle cues. Use plain text or export WebVTT separately.')
