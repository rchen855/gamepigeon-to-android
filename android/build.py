"""Builds android/out/volley.apk straight from the Android SDK tools, without Gradle.

Needs JDK 17 and, under android/sdk or ANDROID_HOME, platform 35 and build-tools 35.
"""
import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / 'out'
KEY = HERE / 'volley.keystore'
EXE = '.exe' if os.name == 'nt' else ''


def find(*choices):
    for c in choices:
        if c and Path(c).exists():
            return Path(c)
    sys.exit('Not found. Looked in:\n  ' + '\n  '.join(str(c) for c in choices if c))


home = Path(os.environ.get('ANDROID_HOME', HERE / 'sdk'))
PLATFORM = find(HERE / 'sdk/android-35/android.jar', home / 'platforms/android-35/android.jar')
TOOLS = find(HERE / 'sdk/android-15', home / 'build-tools/35.0.0')
JDK = find(os.environ.get('JDK17'), 'C:/Program Files/Java/jdk-17', os.environ.get('JAVA_HOME')) / 'bin'


def run(*args):
    subprocess.run([str(a) for a in args], check=True)


shutil.rmtree(OUT, ignore_errors=True)
for d in ('classes', 'dex', 'assets', 'res/mipmap-xxxhdpi'):
    (OUT / d).mkdir(parents=True)

# The app ships the same pages as the website, minus the parts only a website uses.
for f in (HERE.parent / 'docs').iterdir():
    if f.is_file() and not f.name.startswith('card-') and f.name not in ('sw.js', 'og.png', 'icon-512.png', 'words.txt'):
        shutil.copy(f, OUT / 'assets')
shutil.copytree(HERE / 'res', OUT / 'res', dirs_exist_ok=True)
shutil.copy(HERE.parent / 'docs/icon-192.png', OUT / 'res/mipmap-xxxhdpi/icon.png')

run(TOOLS / f'aapt2{EXE}', 'compile', '--dir', OUT / 'res', '-o', OUT / 'res.zip')
run(TOOLS / f'aapt2{EXE}', 'link', '-o', OUT / 'base.apk', '-I', PLATFORM, '--manifest', HERE / 'AndroidManifest.xml',
    '-A', OUT / 'assets', OUT / 'res.zip')
run(JDK / f'javac{EXE}', '-Xlint:-options', '-source', '8', '-target', '8', '-encoding', 'utf-8', '-bootclasspath', PLATFORM,
    '-classpath', TOOLS / 'core-lambda-stubs.jar', '-d', OUT / 'classes', *(HERE / 'src').rglob('*.java'))
run(JDK / f'java{EXE}', '-cp', TOOLS / 'lib/d8.jar', 'com.android.tools.r8.D8', '--release', '--min-api', '27',
    '--lib', PLATFORM, '--output', OUT / 'dex', *(OUT / 'classes').rglob('*.class'))
with zipfile.ZipFile(OUT / 'base.apk', 'a', zipfile.ZIP_DEFLATED) as z:
    z.write(OUT / 'dex/classes.dex', 'classes.dex')
run(TOOLS / f'zipalign{EXE}', '-f', '4', OUT / 'base.apk', OUT / 'aligned.apk')

# Android only installs an update over an app signed with the same key, so keep this file.
if not KEY.exists():
    run(JDK / f'keytool{EXE}', '-genkeypair', '-keystore', KEY, '-storepass', 'volley-local', '-alias', 'volley',
        '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Volley')
run(JDK / f'java{EXE}', '-jar', TOOLS / 'lib/apksigner.jar', 'sign', '--ks', KEY, '--ks-pass', 'pass:volley-local',
    '--out', OUT / 'volley.apk', OUT / 'aligned.apk')
run(JDK / f'java{EXE}', '-jar', TOOLS / 'lib/apksigner.jar', 'verify', OUT / 'volley.apk')
print(f'Built {OUT / "volley.apk"} ({(OUT / "volley.apk").stat().st_size // 1024} KB)')
