"""Render the embedded PCM synthesizer and send the scene to WebGL."""
import tempfile
from pathlib import Path

from .emitter import emit
from .project import duration, need, digest, reference
from .toolchain import tool, run, WINDOWS


def frame_count(duration,fps):
    return (duration*fps+999)//1000


def frame_ms(index,fps,duration):
    need(type(fps) is int and 1<=fps<=240,'Частота должна быть от 1 до 240 кадров в секунду')
    need(type(index) is int and 0<=index<frame_count(duration,fps),'Номер кадра вне диапазона')
    return index*1000//fps


def wave_river(out):
    compiler='/usr/bin/clang' if Path('/usr/bin/clang').is_file() else tool('clang')
    filename='wav.exe' if WINDOWS else 'wav'
    run(out,[compiler,'-O2','tools/wav.c','-o','build/'+filename])
    run(out,[str(out/'build'/filename),'river.wav'],timeout=25)
    return (out/'river.wav').read_bytes()


class Player:
    """Keep the rendered wave in memory after removing temporary sources."""
    def __init__(self, doc, *, trusted=False):
        self.kind=doc['engine']
        self.doc=doc
        self.duration=duration(doc)
        with tempfile.TemporaryDirectory(prefix='4kd-player-') as tmp:
            out=Path(tmp).resolve()
            emit(doc,out,trusted=trusted,monitor=True)
            self.shader=(out/'scene.frag').read_text(encoding='ascii')
            self.wave=wave_river(out)
        need(self.wave[:4]==b'RIFF' and int.from_bytes(self.wave[4:8],'little')+8==len(self.wave),
             'Повреждён заголовок PCM')
        self.wav_sha256=digest(self.wave)

    def verify(self):
        ref=reference(self.kind)
        result={'wav':self.wav_sha256==ref['wav_sha256'],'wav_sha256':self.wav_sha256}
        return result

    def close(self):
        pass

    def __enter__(self):
        return self

    def __exit__(self,*_):
        self.close()
