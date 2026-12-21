#!/usr/bin/env python3
"""Gera .claude/MAPA.md: telas, arquivos e tabelas do projeto, lidos do próprio código.

Uso: python3 scripts/mapa_projeto.py
"""
import datetime
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / '.claude' / 'MAPA.md'

IMPORT = re.compile(r"""(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)""")
TABLE = re.compile(r"""(?<!Array)(?<!storage)\.from\(\s*['"]([a-z0-9_]+)['"]""")
BUCKET = re.compile(r"""\.storage\s*\.from\(\s*['"]([a-z0-9_-]+)['"]""")
REST = re.compile(r"""rest/v1/([a-z0-9_]+)|\b(?:sb|rest|select|insert|patch|remove)\(\s*['"`]([a-z0-9_]{4,})[?'"`]""")


def read(p):
    return p.read_text(encoding='utf-8', errors='ignore')


def rel(p):
    return str(p.relative_to(ROOT))


def imports(p):
    out = []
    for a, b in IMPORT.findall(read(p)):
        q = (p.parent / (a or b)).resolve()
        if q.exists():
            out.append(q)
    return out


def closure(p, seen=None):
    seen = set() if seen is None else seen
    for q in imports(p):
        if q not in seen:
            seen.add(q)
            closure(q, seen)
    return seen


def tables(p):
    s = read(p)
    found = set(TABLE.findall(s))
    if 'netlify' in p.parts:
        found |= {a or b for a, b in REST.findall(s)} - {'rpc'}
    return found - set(BUCKET.findall(s))


def pages(folder):
    return sorted((ROOT / folder).glob('*.js'))


def routes(main_file):
    """rota -> funções de renderização citadas no main."""
    s = read(main_file)
    names = {}
    for m in re.finditer(r"import\s*\{([^}]+)\}\s*from\s*['\"](\.[^'\"]+)['\"]", s):
        for n in m.group(1).split(','):
            names[n.strip()] = (main_file.parent / m.group(2)).resolve()
    found = {}
    for m in re.finditer(r"route\('([^']+)'", s):
        block = s[m.end():m.end() + 600].split('\nroute(')[0]
        r = [n for n in re.findall(r'\b(render[A-Z]\w*)\(', block) if n in names and n != 'renderShell']
        if r:
            found[m.group(1)] = names[r[-1]]
    regex = {m.group(1): m.group(2) for m in re.finditer(r"const (\w+)Match = hash\.match\(/\^(.+?)\$/\)", s)}
    for key, pattern in regex.items():
        m = re.search(r'if \(%sMatch\) \{.*?(render[A-Z]\w*)\(main' % key, s, re.S)
        if m and m.group(1) in names:
            path = pattern.replace('\\/', '/').replace('([^/]+)', '<id>').replace('([a-z_]+)', '<nome>')
            found[path] = names[m.group(1)]
    return found


def section(title, main_file):
    lines = [f'## {title}', '', '| Rota | Arquivo | Bibliotecas próprias | Tabelas |', '|---|---|---|---|']
    for path, page in sorted(routes(main_file).items()):
        deps = closure(page)
        libs = sorted(q.stem for q in imports(page) if q.parent.name in ('lib', 'pages'))
        tabs = sorted(set().union(tables(page), *[tables(d) for d in deps if d.suffix == '.js']))
        lines.append(f"| `{path}` | {rel(page)} | {', '.join(libs) or '—'} | {', '.join(tabs) or '—'} |")
    return lines + ['']


def main():
    schedules = dict(re.findall(r'\[functions\."([^"]+)"\]\s*\n\s*schedule = "([^"]+)"', read(ROOT / 'netlify.toml')))
    lines = [f'# Mapa do projeto (gerado em {datetime.date.today():%d/%m/%Y})', '',
             'Não editar à mão: rode `python3 scripts/mapa_projeto.py`.', '']
    lines += section('Painel do treinador (/admin/)', ROOT / 'admin/js/main.js')
    app_main = ROOT / 'app/js/main.js'
    if app_main.exists():
        lines += section('App do aluno (/app/)', app_main)

    lines += ['## Funções do servidor (netlify/functions)', '', '| Função | Quando roda | Tabelas |', '|---|---|---|']
    for p in pages('netlify/functions'):
        tabs = sorted(set().union(tables(p), *[tables(d) for d in closure(p)]))
        lines.append(f"| {p.stem} | {schedules.get(p.stem, 'quando chamada')} | {', '.join(tabs) or '—'} |")

    users = {}
    files = [*ROOT.glob('admin/**/*.js'), *ROOT.glob('admin/**/*.html'), *ROOT.glob('app/js/**/*.js'), *ROOT.glob('netlify/functions/**/*.js')]
    for p in files:
        for t in tables(p):
            users.setdefault(t, []).append(p.stem)
    defined = {}
    for p in sorted((ROOT / 'supabase/migrations').glob('*.sql')):
        for t in re.findall(r'create table (?:if not exists )?(?:public\.)?([a-z0-9_]+)', read(p), re.I):
            defined.setdefault(t.lower(), p.name[:4])
    lines += ['', '## Quem usa cada tabela', '', '| Tabela | Criada na migração | Usada em |', '|---|---|---|']
    for t in sorted(set(users) | set(defined)):
        lines.append(f"| {t} | {defined.get(t, '?')} | {', '.join(sorted(set(users.get(t, [])))) or 'ninguém no código'} |")

    last = sorted((ROOT / 'supabase/migrations').glob('*.sql'))[-1].name
    lines += ['', f'Última migração: `{last}`.', '']
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text('\n'.join(lines), encoding='utf-8')
    print(f'{rel(OUT)}: {len(lines)} linhas')


if __name__ == '__main__':
    main()
