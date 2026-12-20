"""Rebuild Between Two Ears from this edition of the score. No network needed."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess as sub
import sys
from PIL import Image

ap=argparse.ArgumentParser(description=__doc__)
ap.add_argument("--proof", action="store_true", help="score and five return matrices only")
ap.add_argument("--quick", action="store_true", help="960 x 540 proof instead of full HD")
ap.add_argument("--jobs", type=int, default=min(4, max(1, (os.cpu_count() or 2)//2)))
ap.add_argument("--dest", type=Path, default=Path("render"))
opt=ap.parse_args()
root=Path(__file__).resolve().parent
dest=opt.dest.resolve()
dest.mkdir(exist_ok=True, parents=True)
if any((dest / f).exists() for f in ['proof.wav', 'Between Two Ears.mp4','film.cpp']):
    raise SystemExit("Use a new output folder with --dest to keep your previous edition.")
if sys.byteorder!="little":
    raise SystemExit("Use a little-endian machine for the ink matrices.")
repository=root.parents[2]
public=repository/'public'/'autopoiesis'
lib=repository/'lib'/'autopoiesis'
for filename in ['reels.js','difference.js','woodcut.js','stringScore.js']:
    shutil.copyfile(lib/filename, dest/filename)
for filename in ['film.cpp','play.cjs']:
    shutil.copyfile(root/filename, dest/filename)
shutil.copyfile(public/'Rosin.wav', dest/'Rosin.wav')
for n in range(5):
    with Image.open(public/f'string-{n+1}.webp') as img:
        assert img.size==(1440,1440)
        (dest/f'recto{n}.rgba').write_bytes(img.convert('RGBA').tobytes())
sub.run(['node','play.cjs'],cwd=dest,check=True)
if opt.proof:
    print('Score and returns in',dest)
    sys.exit(0)
binary=dest/('film.exe' if os.name=='nt' else 'film')
sub.run(['g++','-O3','-march=native','-std=c++17','-pthread','film.cpp','-o',str(binary)],cwd=dest,check=True)
w,h,scale=(1280,720,'960:540') if opt.quick else (3200,1800,'1920:1080')
with sub.Popen([str(binary),str(w),str(h),'24','0','2400',str(opt.jobs)],cwd=dest,stdout=sub.PIPE) as rend:
    try:
        enc=sub.run(['ffmpeg','-nostdin','-hide_banner','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24',
            '-s',f'{w}x{h}','-r','24','-i','-','-i','proof.wav','-map','0:v:0','-map','1:a:0',
            '-vf',f'scale={scale}:flags=lanczos:out_color_matrix=bt709,format=yuv420p','-color_primaries','bt709',
            '-color_trc','bt709','-colorspace','bt709','-c:v','libx264','-preset','fast','-crf','17',
            '-threads',str(min(8,opt.jobs+1)),'-filter_threads','2','-maxrate','11800k','-bufsize','19500k','-g','96',
            '-c:a','aac','-b:a','320k','-ar','48000','-movflags','+faststart',
            '-metadata','title=Between Two Ears — The Fifth String','-metadata','artist=Vers3Dynamics · Christopher Woodyard with Codex',
            '-metadata','comment=Autopoiesis X · Performance film · mitpress.vercel.app/autopoiesis#x',
            '-n','Between Two Ears.mp4'],cwd=dest,stdin=rend.stdout,check=True)
    finally:
        rend.stdout.close()
    if rend.wait():
        raise SystemExit("The camera render did not finish.")
print("Finished",dest/'Between Two Ears.mp4')
