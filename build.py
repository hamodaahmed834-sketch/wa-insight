# ---------------------------------------------------------------------------------------------------
# THE PACKAGE IS DELIVERED BY HAND. NO DOWNLOAD CONTROL ON THE PAGE WITHOUT A CLEAN SWEEP.
#
# The trained package (wa-engine-1.0.0.zip) carries the engine's Python tooling, its tests and its
# docs. Three times on 14 December it shipped with the user's own sentences inside: in EVALUATION.md,
# in test fixtures, and in module docstrings. Each time the page looked clean while the download did
# not, because the page and the download are two different questions.
#
# So before any build adds a link, a button or a route that serves that zip:
#     node /downloads/package-check.mjs <the zip>
# must print ZERO in the fixture, docstring and prose classes. Trigger lists, match tables and
# WhatsApp system lines are allowed and expected; a sentence of his is not. A file:line map of where
# his text sits is itself sensitive: the report stays in the workspace and never travels.
# ---------------------------------------------------------------------------------------------------
#!/usr/bin/env python3
"""Build the offline single-file page: dist/wa-insight.html

The engine modules are plain ES modules. This script concatenates them into one
script with a tiny module registry, then inlines the page and its CSS so the
result opens from a file:// path with no server and no network.
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.join(ROOT, 'engine')
APP = os.path.join(ROOT, 'app')
DIST = os.path.join(ROOT, 'dist')

ORDER = [
    'taxonomy/emotions', 'taxonomy/conflict', 'taxonomy/relations', 'taxonomy/interaction',
    'taxonomy/sensitive', 'taxonomy/composites', 'taxonomy/index',
    'normalize', 'lexicon', 'classify', 'words',
    'ri/stats', 'ri/features', 'ri/initiation', 'ri/response', 'ri/reciprocity',
    'ri/emotional', 'ri/conflict', 'ri/reconciliation', 'ri/engagement', 'ri/consistency',
    'ri/changes', 'ri/context', 'ri/personality', 'ri/dynamics', 'ri/index',
    'semantic', 'train/model', 'train/dataset', 'parse',
]

IMPORT_RE = re.compile(r"^import\s+\{([^}]*)\}\s+from\s+'([^']+)';?\s*$", re.M)
EXPORT_FROM = re.compile(r"^export\s+\{([^}]*)\}\s+from\s+'([^']+)';?\s*$", re.M)
EXPORT_LIST = re.compile(r"^export\s+\{([^}]*)\};?\s*$", re.M)
EXPORT_DECL = re.compile(r"^export\s+(const|let|var|function|class|async function)\s+", re.M)


def source_path(name):
    if name == 'parse':
        return os.path.join(ROOT, 'parse.js')
    return os.path.join(ENGINE, name + '.js')


def key_of(spec, cur):
    if spec.startswith('.'):
        spec = os.path.normpath(os.path.join(os.path.dirname(cur), spec))
    return spec[:-3] if spec.endswith('.js') else spec


def destructure(items):
    parts, locals_ = [], []
    for it in items:
        if ' as ' in it:
            a, b = [t.strip() for t in it.split(' as ')]
            parts.append(f'{a}: {b}')
            locals_.append(b)
        else:
            parts.append(it)
            locals_.append(it)
    return parts, locals_


def build():
    out = []
    for cur in ORDER:
        src = io.open(source_path(cur), encoding='utf-8').read()
        exported, declared = [], set()

        def imp(m):
            parts, locals_ = destructure([x.strip() for x in m.group(1).split(',') if x.strip()])
            declared.update(locals_)
            return f"const {{ {', '.join(parts)} }} = __req('{key_of(m.group(2), cur)}');"

        src = IMPORT_RE.sub(imp, src)

        def efrom(m):
            items = [x.strip() for x in m.group(1).split(',') if x.strip()]
            for it in items:
                if ' as ' in it:
                    local, name = [t.strip() for t in it.split(' as ')]
                else:
                    local = name = it
                exported.append((local, name))
            fresh = [it for it in items if it.split(' as ')[-1].strip() not in declared]
            if not fresh:
                return ''
            parts, locals_ = destructure(fresh)
            declared.update(locals_)
            return f"const {{ {', '.join(parts)} }} = __req('{key_of(m.group(2), cur)}');"

        src = EXPORT_FROM.sub(efrom, src)

        def decl(m):
            nm = re.match(r"([A-Za-z_$][\w$]*)", src[m.end():])
            if nm:
                exported.append((nm.group(1), nm.group(1)))
            return f"{m.group(1)} "

        src = EXPORT_DECL.sub(decl, src)

        def elist(m):
            for it in m.group(1).split(','):
                it = it.strip()
                if not it:
                    continue
                if ' as ' in it:
                    local, name = [t.strip() for t in it.split(' as ')]
                else:
                    local = name = it
                exported.append((local, name))
            return ''

        src = EXPORT_LIST.sub(elist, src)

        pairs = []
        for local, name in exported:
            if all(p[1] != name for p in pairs):
                pairs.append((local, name))
        ret = ', '.join(name if local == name else f'{name}: {local}' for local, name in pairs)
        out.append(f"__def('{cur}', (__req) => {{\n{src}\nreturn {{ {ret} }};\n}});\n")

    header = """const __mods = {};
const __cache = {};
function __def(id, factory) { __mods[id] = factory; }
function __req(id) {
  if (__cache[id]) return __cache[id];
  if (!__mods[id]) throw new Error('missing module ' + id);
  __cache[id] = __mods[id](__req);
  return __cache[id];
}
"""
    footer = """
const RI = __req('ri/index');
const TEXT = __req('parse');
const CLASSIFY = __req('classify');
const FEATURES = __req('ri/features');
const WORDS = __req('words');
const SEMANTIC = __req('semantic');
const TRAIN = __req('train/model');
const DATASET = __req('train/dataset');
"""
    bundle = header + '\n'.join(out) + footer

    page = io.open(os.path.join(APP, 'index.html'), encoding='utf-8').read()
    m = re.search(r'<script type="module">(.*?)</script>', page, re.S)
    if not m:
        sys.exit('app/index.html has no module script')
    script = m.group(1)
    script = script.replace("""import { analyzeRelationship } from './ri/index.js';
import { parseWhatsApp } from './parse.js';
import { classifyMessage } from './classify.js';
import { featuresOf } from './ri/features.js';
import { tokenize } from './words.js';
import { loadSemantic, semanticScore, explain, negated as isNegated } from './semantic.js';
import { createModel, trainEpoch, evaluate, classWeights } from './train/model.js';
import { buildRows } from './train/dataset.js';""",
"""const { analyzeRelationship } = RI;
const { parseWhatsApp } = TEXT;
const { classifyMessage } = CLASSIFY;
const { featuresOf } = FEATURES;
const { tokenize } = WORDS;
const { loadSemantic, semanticScore, explain, negated: isNegated } = SEMANTIC;
const { createModel, trainEpoch, evaluate, classWeights } = TRAIN;
const { buildRows } = DATASET;""")
    if 'const { analyzeRelationship } = RI;' not in script:
        sys.exit('could not rewrite the page imports')

    html = page.replace(m.group(0), '<script>\n' + bundle + '\n' + script + '\n</script>')
    os.makedirs(DIST, exist_ok=True)
    out_path = os.path.join(DIST, 'wa-insight.html')
    io.open(out_path, 'w', encoding='utf-8').write(html)
    # the model and the runtime are downloaded from the site, so they ship beside it
    import shutil
    for src, dst in [(os.path.join(ROOT, 'models'), os.path.join(DIST, 'models')),
                     (os.path.join(ROOT, 'runtime'), os.path.join(DIST, 'runtime')),
                     (os.path.join(ROOT, 'data'), os.path.join(DIST, 'data'))]:
        if os.path.isdir(src):
            shutil.rmtree(dst, ignore_errors=True)
            shutil.copytree(src, dst)
    print('built', out_path, os.path.getsize(out_path), 'bytes')


if __name__ == '__main__':
    build()
