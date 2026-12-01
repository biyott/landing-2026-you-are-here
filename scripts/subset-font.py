"""쓰는 글자만 추린 글꼴을 다시 만든다. 화면 글자를 바꿨으면 돌린다.

준비: pip install fonttools brotli, 그리고 Noto Serif KR 원본(NotoSerifKR[wght].ttf, github.com/google/fonts 의 ofl/notoserifkr)
사용: python scripts/subset-font.py <NotoSerifKR[wght].ttf 경로>

index.html과 src/*.ts에 나오는 모든 글자를 담는다(주석의 글자도 담긴다. 가려내다 빠뜨리는 것보다 낫다).
담은 글자 목록은 src/fonts/glyphs.txt에 적고, src/fonts.test.ts가 빠진 글자가 없는지 확인한다.
"""
import glob, os, subprocess, sys

app = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
files = [f'{app}/index.html'] + sorted(g for g in glob.glob(f'{app}/src/*.ts') if not g.endswith('.test.ts'))
text = ''.join(open(f, encoding='utf-8').read() for f in files)
glyphs = ''.join(chr(c) for c in range(0x20, 0x7f)) + ''.join(sorted({c for c in text if ord(c) > 0x7e and not c.isspace()}))
out = f'{app}/src/fonts/NotoSerifKR-subset.woff2'
open(f'{app}/src/fonts/glyphs.txt', 'w', encoding='utf-8').write(glyphs + '\n')
subprocess.check_call([sys.executable, '-m', 'fontTools.subset', sys.argv[1], f'--text={glyphs}', '--flavor=woff2', f'--output-file={out}',
                       '--layout-features=kern,liga,palt', '--no-hinting', '--desubroutinize', '--name-IDs=*'])  # 이름표의 저작권·라이선스 항목을 남긴다
print(len(glyphs), '글자,', os.path.getsize(out), '바이트')
