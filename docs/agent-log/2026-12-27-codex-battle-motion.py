"""戦闘シートの比較用GIF。Windows / py -B / Pillow 12.3。既存の出力は --replace 時のみ更新。"""
import argparse
import json
from collections import Counter
from io import BytesIO
from math import isqrt
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageSequence

HERE = Path(__file__).resolve()
ROOT = HERE.parents[2]
CLIENT = ROOT / 'src/Client'
HEROES = [
    ('default', 'セラ'), ('guardian_mireille', 'ミレイユ'), ('tactician_yuno', 'ユノ'),
    ('enhancer_lyra', 'リラ'), ('striker_shion', 'シオン'), ('guardian_sylvie', 'シルヴィ'),
    ('tactician_theo', 'テオ'), ('enhancer_ceres', 'セレス'), ('striker_cain', 'カイン'),
    ('guardian_baldo', 'バルド'), ('tactician_arle', 'アルル'), ('enhancer_lilith', 'リリス'),
]
CELL, FOOT = 128, 123
TILE, HEADER, LABEL = CELL * 2, 76, 60
WIDTH, ROW = TILE * 3, TILE + LABEL
SIZE = WIDTH, HEADER + ROW * 4
INK, BAND, GOLD, TEXT = '#162435', '#23374b', '#ffcf79', '#f8f8f2'
PAPER, LINE, DIVIDER = '#dce4e9', '#7c93a2', '#b9c8d1'

# UI v2 標準（playback.ts の MS、director.ts の POSE_MS と PACE.full）。
# 時間の指定がない待機・閉眼・ダウンはシートの時間。末尾の数字は比較用の保持時間。
ATTACKS = ('attack', 'attack_alt', 'attack_third')
IDLE = ('idle', '待機', None)
PROGRAMS = {
    'idle': [IDLE],
    'attack': [
        (ATTACKS[0], '攻撃　1 / 3', 460), (ATTACKS[1], '攻撃　2 / 3', 270),
        (ATTACKS[2], '攻撃　3 / 3', 270), IDLE,
        *[(key, f'強打　{i} / 3', 560) for i, key in enumerate(ATTACKS, 1)], IDLE,
    ],
    'actions': [
        ('guard', '防御', 640), ('cast', '詠唱', 640),
        ('tactical', '戦技', 820), ('tactical_return', '戦技　05 は動 → 静', 820),
        ('skill', '奥義', 1200), ('still', '閉眼', None),
        ('hurt', '被弾', 340), ('down', 'ダウン', None),
    ],
}


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def cell(sheet, column, row):
    # 配布シート上の1セルを透明な余白ごと読み出す。全身の外接矩形では詰めない。
    x, y = column * CELL, row * CELL
    assert 0 <= x <= sheet.width - CELL and 0 <= y <= sheet.height - CELL
    return sheet.crop((x, y, x + CELL, y + CELL))


def load_sheets():
    heroes = read_json(CLIENT / 'src/presentation/generated/actor-assets.json')['heroes']
    sheets, counts = {}, Counter()
    expected = {key for program in PROGRAMS.values() for key, _, _ in program}
    for hero, name in HEROES:
        assert read_json(ROOT / f'src/Core/Data/Characters/{hero}.json')['name'].endswith(name)
        base = ROOT / 'art/source/actors/heroes' / hero
        meta = read_json(base / 'battle.json')
        assert (meta['frameSize'], meta['footRow'], meta['columns']) == (CELL, FOOT, 16)
        source = Image.open(base / 'battle.png').convert('RGBA')
        sheet = Image.open(CLIENT / f'public/assets/actors/heroes/{hero}/battle.png').convert('RGBA')
        assert set(meta['motions']) == set(heroes[hero]) - {'stand'} == (
            expected if hero == 'striker_shion' else expected - {'tactical_return'})
        tiles = {}
        sheets[hero] = {}
        for key, spec in meta['motions'].items():
            info = heroes[hero][key]
            atlas = info['atlas']
            assert atlas['size'] == CELL and atlas['columns'] == 8
            assert info['durationMs'] == spec['durationMs']
            assert len(atlas['indices']) == info['frames'] == (1 if 'holdFrame' in spec else spec['frames'])
            frames = []
            for j, index in enumerate(atlas['indices']):
                if index not in tiles:
                    tiles[index] = cell(sheet, index % 8, index // 8)
                tile = tiles[index]
                original = cell(source, spec.get('holdFrame', j), spec['row'])
                assert tile.tobytes() == original.tobytes() and tile.getbbox(), (hero, key, j)
                if key == 'idle':
                    assert tile.getbbox()[3] == FOOT + 1
                frames.append(tile)
            sheets[hero][key] = (info, frames)
        for n, (r, g, b, a) in sheet.getcolors(1024):
            if a:
                counts[r, g, b] += n
    print('Checked', sum(len(frames) for s in sheets.values() for _, frames in s.values()), 'cells')
    return sheets, counts


def palette_for(counts):
    # 小さい差し色を残し、全員・全コマで同じパレットを使う。差分用に1色空ける。
    samples = [rgb for rgb, n in counts.items() for _ in range(isqrt(n))]
    strip = Image.new('RGB', (len(samples), 1))
    strip.putdata(samples)
    colors = strip.quantize(232, kmeans=1).getpalette()[:232 * 3]
    ui = Image.new('RGB', (23, 1))
    for i, color in enumerate([INK, BAND, GOLD, TEXT, PAPER, LINE, DIVIDER]):
        ui.paste(color, (i, 0, i + 1, 1))
    for i in range(8):
        for offset, fg in [(7, GOLD), (15, TEXT)]:
            ui.paste(fg, (offset + i, 0, offset + i + 1, 1))
            ui.paste(BAND, (offset + i, 0), Image.new('L', (1, 1), 255 - (i + 1) * 28))
    palette = Image.new('P', (1, 1))
    palette.putpalette(bytes(colors) + ui.tobytes())
    return palette


def center(draw, x, y, text, font, color):
    l, t, r, b = draw.textbbox((0, 0), text, font)
    draw.text((x - (l + r) // 2, y - (t + b) // 2), text, color, font)
    return r - l


def board():
    page = Image.new('RGB', SIZE, PAPER)
    draw = ImageDraw.Draw(page)
    font = ImageFont.truetype('meiryob.ttc', 34)
    for i, (_, name) in enumerate(HEROES):
        x, y = i % 3 * TILE, HEADER + i // 3 * ROW
        draw.line((x, y + 248, x + TILE - 1, y + 248), LINE, 2)
        y += TILE
        draw.rectangle((x, y, x + TILE - 1, y + LABEL - 1), BAND)
        center(draw, x + 43, y + LABEL // 2, f'{i + 1:02}', font, GOLD)
        draw.line((x + 83, y + 15, x + 83, y + 44), LINE, 2)
        center(draw, x + 167, y + LABEL // 2, name, font, TEXT)
    for x in (TILE, TILE * 2):
        draw.line((x - 1, HEADER, x - 1, SIZE[1] - 1), DIVIDER, 2)
    return page


def heading(page, title):
    draw = ImageDraw.Draw(page)
    draw.rectangle((0, 0, WIDTH - 1, HEADER - 1), INK)
    x, y = WIDTH // 2, HEADER // 2
    width = center(draw, x, y, title, ImageFont.truetype('meiryob.ttc', 39), TEXT)
    for sign in (-1, 1):
        p = x + sign * (width // 2 + 36)
        draw.polygon([(p - 8, y), (p, y - 8), (p + 8, y), (p, y + 8)], GOLD)
        draw.line((p + sign * 18, y, p + sign * 98, y), GOLD, 2)


def render(program, sheets, palette):
    base = board()
    for key, title, ms in program:
        # 2回目の戦技ではシオンだけが復路。ほかの11人は同じ戦技をもう一度。
        group = [sheets[h][key if key in sheets[h] else 'tactical'] for h, _ in HEROES]
        info = group[0][0]
        n = info['frames']
        timing = info['atlas'].get('frameMs', [1] * n)
        assert all(s['durationMs'] == info['durationMs'] and s['frames'] == n
                   and s['atlas'].get('frameMs', [1] * n) == timing for s, _ in group)
        # GIF は10ms単位。コマ境界の累積時間を丸め、各動作の尺を変えない。
        duration = ms or info['durationMs']
        ends = [round(sum(timing[:j]) * duration / sum(timing) / 10) * 10 for j in range(n + 1)]
        assert ends[-1] == duration
        heading(base, title)
        for j in range(n):
            frame = base.copy()
            for i, (_, cells) in enumerate(group):
                tile = cells[j].resize((TILE, TILE), Image.Resampling.NEAREST)
                frame.paste(tile, (i % 3 * TILE, HEADER + i // 3 * ROW), tile)
            delay = ends[j + 1] - ends[j]
            if key == 'down' and j == n - 1:
                delay += 1000
            yield frame.quantize(palette=palette, dither=Image.Dither.NONE), delay


def encode(program, sheets, palette):
    frames, delays = zip(*render(program, sheets, palette))
    data = BytesIO()
    frames[0].save(data, 'GIF', save_all=True, append_images=frames[1:], duration=list(delays),
                   disposal=1, loop=0, optimize=True)
    # 保存時に同一コマが統合される場合も、復号後の絵と切替時刻を全区間で照合。
    data.seek(0)
    with Image.open(data) as gif:
        assert gif.size == SIZE and gif.info['loop'] == 0
        j = 0
        for frame in ImageSequence.Iterator(gif):
            actual = frame.convert('RGB').tobytes()
            remaining = frame.info['duration']
            assert remaining >= 20
            while remaining > 0:
                assert actual == frames[j].convert('RGB').tobytes(), j
                remaining -= delays[j]
                j += 1
            assert remaining == 0
        assert j == len(frames)
        print(gif.n_frames, 'frames,', sum(delays), 'ms,', data.tell(), 'bytes')
    return data.getvalue()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--replace', action='store_true')
    args = parser.parse_args()
    sheets, counts = load_sheets()
    palette = palette_for(counts)
    for name, program in PROGRAMS.items():
        path = HERE.with_name(f'{HERE.stem}-{name}.gif')
        print(path.name)
        result = encode(program, sheets, palette)
        with path.open('wb' if args.replace else 'xb') as out:
            out.write(result)
