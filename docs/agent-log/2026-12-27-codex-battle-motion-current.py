"""現行の戦闘シートを比較。元の比較用スクリプトと旧GIFはそのまま残す。"""
import runpy
from pathlib import Path

HERE = Path(__file__).resolve()
base = runpy.run_path(str(HERE.with_name(HERE.name.replace('-current.py', '.py'))))


def main():
    # 通常連撃の270msでは16コマ中に10msのコマができ、端末によっては
    # 100msで再生される。playback.ts の強打（全段560ms）なら全コマ20ms以上。
    programs = {
        'idle': [base['IDLE']],
        'attack': [
            *((key, f'攻撃　{i} / 3', 560) for i, key in enumerate(base['ATTACKS'], 1)),
            base['IDLE'],
        ],
        'actions': base['PROGRAMS']['actions'],
    }
    sheets, counts = base['load_sheets']()
    palette = base['palette_for'](counts)
    for hero, motions in sheets.items():
        source = base['read_json'](base['ROOT'] / 'art/source/actors/heroes' / hero / 'battle.json')
        for key, (info, _) in motions.items():
            timing = info['atlas'].get('frameMs')
            if info['frames'] > 1:
                assert timing == source['motions'][key].get('frameMs')
                assert timing is None or (len(timing) == info['frames'] and sum(timing) == info['durationMs'])
    for name, program in programs.items():
        path = HERE.with_name(f'{HERE.stem}-{name}.gif')
        data = base['encode'](program, sheets, palette)
        if path.exists():
            if path.read_bytes() != data:
                raise FileExistsError(path)
            print('Verified', path.name)
        else:
            with path.open('xb') as out:
                out.write(data)
            print('Created', path.name)


if __name__ == '__main__':
    main()
