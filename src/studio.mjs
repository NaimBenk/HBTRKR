import {
    colorPalettes as colors,
    statusColors,
    isHex,
    fontNames as fonts,
    palettes as paletteNames,
    languages as locales,
    translate,
    readPreferences,
} from './preferences.mjs';
import { icon } from './icons.mjs';
import { setMotionPreference } from './motion.mjs';
import { stylePicker } from './picker.mjs';
import { customSwatch, pickColor } from './color-picker.mjs';
import { templates, cropOf, drawTemplate } from './studio-templates.mjs';

const $ = (id) => document.getElementById(id),
    W = 1920,
    H = 1080;
const dict = {
    Année: ['Year', 'Año', 'السنة'],
    Thème: ['Theme', 'Tema', 'المظهر'],
    Palettes: ['Palettes', 'Paletas', 'لوحات الألوان'],
    Orange: ['Orange', 'Naranja', 'برتقالي'],
    Rose: ['Rose', 'Rosa', 'وردي'],
    'Le récap': ['The recap', 'El resumen', 'الحصيلة'],
    'Couleur principale': ['Main color', 'Color principal', 'اللون الرئيسي'],
    'Les deux scènes': ['Both scenes', 'Las dos escenas', 'المشهدان معًا'],
    'Raté · aperçu du graphique': ['Missed · chart preview', 'No hecho · gráfico', 'لم يتم · معاينة الرسم'],
    Résolution: ['Resolution', 'Resolución', 'الدقة'],
    'Couleur libre': ['Custom color', 'Color personalizado', 'لون مخصص'],
    'Pleine caméra': ['Full camera', 'Cámara completa', 'الكاميرا كاملة'],
    Caméra: ['Camera', 'Cámara', 'الكاميرا'],
    'HBTRK + caméra': ['HBTRK + camera', 'HBTRK + cámara', 'HBTRK + الكاميرا'],
    'Exporter le PNG': ['Export PNG', 'Exportar PNG', 'تصدير PNG'],
    'Placement dans OBS': ['OBS layout', 'Posición en OBS', 'المواضع في OBS'],
    Modèle: ['Template', 'Modelo', 'القالب'],
    Cadre: ['Frame', 'Marco', 'إطار'],
    Duo: ['Duo', 'Dúo', 'ثنائي'],
    'Plein cadre': ['Edge to edge', 'A sangre', 'ملء الإطار'],
    Flottant: ['Floating', 'Flotante', 'عائم'],
    Agenda: ['Agenda', 'Agenda', 'أجندة'],
    Présentation: ['Presentation', 'Presentación', 'العرض'],
    '{size}, position {at}': ['{size}, position {at}', '{size}, posición {at}', '{size} في {at}'],
    'pour une source 1920 × 1080, retire {crop} px de chaque côté avant de la redimensionner': [
        'for a 1920 × 1080 source, crop {crop} px on each side before resizing',
        'para una fuente de 1920 × 1080, recorta {crop} px de cada lado antes de cambiar el tamaño',
        'لمصدر 1920 × 1080 قصّ {crop} بكسل من كل جانب قبل تغيير الحجم',
    ],
    'garde le visage à gauche': ['keep your face on the left', 'deja la cara a la izquierda', 'أبقِ وجهك على اليسار'],
    'Range les sources ainsi, de haut en bas : Image, Présentation, Caméra.': [
        'Stack the sources from top to bottom: Image, Presentation, Camera.',
        'Ordena las fuentes de arriba abajo: Imagen, Presentación, Cámara.',
        'رتّب المصادر من الأعلى إلى الأسفل: الصورة، العرض، الكاميرا.',
    ],
    Saison: ['Season', 'Temporada', 'الموسم'],
    'Ajoute le PNG en source': ['Add the PNG as an', 'Añade el PNG como fuente', 'أضف ملف PNG كمصدر'],
    Image: ['Image', 'Imagen', 'صورة'],
    ', au-dessus des captures. Les dimensions ci-dessous sont en pixels avec un ancrage en haut à gauche.': [
        ' source above the captures. Positions are in pixels from the top left.',
        ' por encima de las capturas. Las posiciones se miden en píxeles desde la esquina superior izquierda.',
        ' فوق اللقطات. المواضع بالبكسل من الزاوية العلوية اليسرى.',
    ],
    'Le graphique et la caméra sont des exemples. Leurs emplacements sont transparents dans les PNG. Exporte chaque scène après avoir choisi le mois.':
        [
            'The chart and camera are placeholders. Both areas are transparent in the PNG. Select a month, then export each scene.',
            'El gráfico y la cámara son ejemplos. Ambas zonas quedan transparentes en los PNG. Elige el mes y exporta cada escena.',
            'الرسم والكاميرا للمعاينة فقط. مساحتاهما شفافتان في ملفات PNG. اختر الشهر ثم صدّر كل مشهد.',
        ],
};
let lang = 'fr',
    family = 'DM',
    face = '',
    months = [],
    shortMonths = [],
    lastLayout = '',
    lastForm = '';
const tr = (k) => dict[k]?.[['en', 'es', 'ar'].indexOf(lang)] ?? translate(k, lang);
const texts = [];
const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
while (walk.nextNode()) {
    const node = walk.currentNode;
    const key = node.data.replace(/\s+/g,' ').trim();
    if (key && (Object.hasOwn(dict, key) || translate(key, 'ar') !== key))
        texts.push([node, node.data.replace(node.data.trim(),key)]);
}
const labels = Array.from(document.querySelectorAll('[aria-label]'), (el) => [el, el.getAttribute('aria-label')]);
for (const [id, title] of Object.entries(fonts)) {
    $('font').add(new Option(title, id));
}

const pickers = [];
function language() {
    const original = tr('Le récap');
    lang = $('language').value;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    if ($('titleInput').value === original) $('titleInput').value = tr('Le récap');
    document.title = tr('Studio OBS');
    for (const [node, str] of texts)
        node.data = str.replace(str.trim(), tr(str.trim()));
    for (const [node, key] of labels) node.setAttribute('aria-label', tr(key));
    custom.title = tr('Couleur libre');
    custom.setAttribute('aria-label', custom.title);
    $('font').options[0].text = tr('Système');
    let n = $('month').value || String(date.getMonth() + 1);
    $('month').replaceChildren();
    const fmt = new Intl.DateTimeFormat(locales[lang], { month: 'long' });
    months = Array.from({ length: 12 }, (_, i) => {
        let m = fmt.format(new Date(2026, i, 1));
        return m.charAt(0).toUpperCase() + m.slice(1);
    });
    const short = new Intl.DateTimeFormat(locales[lang], { month: 'short' });
    shortMonths = Array.from({ length: 12 }, (_, i) => short.format(new Date(2026, i, 1)).replace(/\.$/, ''));
    months.forEach((s, i) => $('month').add(new Option(s, i + 1)));
    $('month').value = n;
    options('themes', { dark: 'Sombre', light: 'Clair' }, 'theme');
    options('palettes', paletteNames[settings.theme], settings.theme);
    for (let k of ['success', 'missed']) options(k, names, k);
    for (const refreshPicker of pickers) refreshPicker();
    for (const button of $('templates').children) button.lastChild.data = tr(templates[button.dataset.value].name);
}
function updateStyle() {
    if (lastLayout !== $('language').value + '-' + $('font').value) {
        lastLayout = $('language').value + '-' + $('font').value;
        language();
        root.dataset.font = $('font').value;
        family = getComputedStyle(document.body).fontFamily;
        face = document.fonts.load('700 36px ' + family, 'HBTRK ملخص').then(() => document.fonts.ready);
        face.then(render, render);
    }
}
const layer = document.createElement('canvas');
layer.width = W;
layer.height = H;
const layerPen = layer.getContext('2d'),
    screenPen = $('screen').getContext('2d');
// The two pens of the picture being drawn: what is exported, and the preview it is laid on.
let c = layerPen,
    v = screenPen;
const names = { green: 'Vert', red: 'Rouge', blue: 'Bleu', purple: 'Violet', orange: 'Orange', gray: 'Gris' };
const prefs = readPreferences(localStorage);
setMotionPreference(prefs.motion);
document.documentElement.style.setProperty('--transparency',prefs.transparency/100);
document.documentElement.classList.toggle('no-glass',prefs.transparency===0);
const settings = {
    theme: prefs.theme,
    dark: prefs.palette,
    light: prefs.lightPalette,
    success: prefs.success,
    missed: prefs.missed,
};
const root = document.documentElement;
let white, muted, dark, panel, edge, negative, onAccent;
const probe = document.createElement('i');
probe.hidden = true;
document.body.append(probe);
const pad = (n) => String(n).padStart(2, '0');
$('language').value = prefs.language;
$('font').value = prefs.font;
try { $('resolution').value = localStorage.getItem('hbtrk:studio-size') || '1920'; } catch {}
if (!$('resolution').value) $('resolution').value = '1920';
const period = new URLSearchParams(location.search).get('month');
// The last title typed comes back at every episode, on this device.
try {
    const title = localStorage.getItem('hbtrk:studio-title');
    if (title) $('titleInput').value = title;
} catch {}
$('titleInput').addEventListener('input', () => {
    const title = $('titleInput').value.trim();
    try {
        if (title && title !== tr('Le récap')) localStorage.setItem('hbtrk:studio-title', title);
        else localStorage.removeItem('hbtrk:studio-title');
    } catch {}
});
const date = /^\d{4}-(0[1-9]|1[0-2])$/.test(period) ? new Date(period + '-01T12:00:00') : new Date();
$('year').value = date.getFullYear();
$('save').prepend(icon('download'));
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && window.frameElement) window.frameElement.closest('dialog')?.close();
});
// The free colour is the last swatch of the row and opens the site's own picker.
let free = isHex(prefs.success),
    freeColor = free ? prefs.success : '#81e9bb';
if (free) settings.success = 'green';
const custom = customSwatch(null, '');
custom.classList.add('custom');
custom.onclick = () => {
    const before = [free, freeColor];
    pickColor(custom, {
        value: free ? freeColor : null,
        t: tr,
        input: (color) => {
            [free, freeColor] = color ? [true, color] : before;
            render();
        },
        change: () => render(),
    });
};
function options(id, values, key) {
    const box = $(id);
    box.replaceChildren();
    for (const [value, name] of Object.entries(values)) {
        const b = document.createElement('button');
        b.title = tr(name);
        b.setAttribute('aria-label', tr(name));
        b.dataset.value = value;
        if (id === 'palettes') b.dataset.palette = value;
        if (id === 'themes' || id === 'palettes') b.append(tr(name));
        b.onclick = () => {
            settings[key] = value;
            if (key === 'success') free = false;
            if (key === 'theme') options('palettes', paletteNames[value], value);
            render();
        };
        box.append(b);
    }
    if (key === 'success') box.append(custom);
}
function styleScene() {
    const theme = settings.theme;
    root.dataset.theme = theme;
    root.dataset.palette = settings[theme];
    for (const [id, key] of Object.entries({
        themes: 'theme',
        palettes: theme,
        success: 'success',
        missed: 'missed',
    })) {
        for (const b of $(id).querySelectorAll('button:not(.custom)')) {
            const val = b.dataset.value;
            b.setAttribute('aria-pressed', String(settings[key] === val && !(key === 'success' && free)));
            if (id === 'success' || id === 'missed') b.style.background = colors[val][theme][2];
        }
    }
    for (const key of ['success', 'missed'])
        ['bg', 'ink', 'edge'].forEach((part, i) =>
            root.style.setProperty('--' + key + '-' + part, statusColors(settings[key])[theme][i]),
        );
    const read = (prop) =>
        getComputedStyle(root)
            .getPropertyValue('--' + prop)
            .trim()
            .replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i, '#$1$1$2$2$3$3');
    white = read('frost-ink');
    muted = read('frost-muted');
    dark = read('bg');
    panel = read('panel');
    // A mix of two colours has to be worked out before a canvas can use it.
    probe.style.color = 'var(--frost-edge)';
    edge = getComputedStyle(probe).color;
    negative = read('negative');
    accent = free ? freeColor : read('accent');
    onAccent = read('on-accent') || dark;
    custom.classList.toggle('is-used', free);
    custom.setAttribute('aria-pressed', String(free));
    custom.style.setProperty('--custom', freeColor);
}
let duo = true,
    accent;
function box(x, y, w, h, r, color) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fillStyle = color;
    c.fill();
}
// Beyond bold, some fonts have no Arabic letters and another one steps in.
const heavy = (weight) => (lang === 'ar' ? Math.min(weight, 700) : weight);
function txt(str, x, y, size, weight, color, max = 1800, align = 'left', spacing = 0) {
    c.font = heavy(weight) + ' ' + size + 'px ' + family;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.letterSpacing = (lang === 'ar' ? 0 : spacing) + 'px';
    c.fillText(str, x, y, max);
    c.letterSpacing = '0px';
}
// The same tick as the site's logo, centred on y.
const tick = [
    [new Path2D('M3 15.5 10 23 24 5'), 1],
    [new Path2D('M4 6.5 8.5 11'), 0.5],
];
function brand(x, y, size) {
    c.save();
    c.translate(x, y - size / 2);
    c.scale(size / 28, size / 28);
    c.lineCap = c.lineJoin = 'round';
    c.lineWidth = 5.6;
    c.strokeStyle = accent;
    for (const [path, alpha] of tick) {
        c.globalAlpha = alpha;
        c.stroke(path);
    }
    c.restore();
}
// A source shows through: a clean rounded opening and one hairline around it.
function cut(x, y, w, h, r = 20) {
    c.save();
    c.globalCompositeOperation = 'destination-out';
    box(x, y, w, h, r, '#000');
    c.restore();
    c.beginPath();
    c.roundRect(x - 0.5, y - 0.5, w + 1, h + 1, r && r + 0.5);
    c.strokeStyle = edge;
    c.lineWidth = 1;
    c.stroke();
}
const width = (str, size, weight) => {
    c.font = heavy(weight) + ' ' + size + 'px ' + family;
    return c.measureText(str).width;
};
// The year as one line, filled up to the month on screen.
function timeline(n, y) {
    const cell = 1840 / 12;
    const at = (i) => (lang === 'ar' ? W - 40 - cell * (i - 0.5) : 40 + cell * (i - 0.5));
    const start = lang === 'ar' ? W - 40 : 40;
    box(40, y - 1.5, 1840, 3, 1.5, edge);
    box(Math.min(start, at(n)), y - 1.5, Math.abs(at(n) - start), 3, 1.5, accent);
    c.beginPath();
    c.arc(at(n), y, 8, 0, 2 * Math.PI);
    c.fillStyle = accent;
    c.fill();
    shortMonths.forEach((name, i) => {
        const active = i + 1 === n;
        c.globalAlpha = active || i + 1 < n ? 1 : 0.55;
        txt(name, at(i + 1), y + 34, 21, active ? 750 : 500, active ? white : muted, cell - 12, 'center');
        c.globalAlpha = 1;
    });
}
let template = 'frame';
try {
    const saved = localStorage.getItem('hbtrk:studio-template');
    if (Object.hasOwn(templates, saved)) template = saved;
} catch {}
function render() {
    updateStyle();
    styleScene();
    lastForm = formState();
    // Same drawing at every size: only the grid of pixels changes.
    const size = +$('resolution').value;
    if (layer.width !== size) {
        layer.width = size;
        layer.height = (size * 9) / 16;
    }
    c = layerPen;
    v = screenPen;
    paint(template, duo, size);
    $('solo').setAttribute('aria-pressed', !duo);
    $('duo').setAttribute('aria-pressed', duo);
    preview(template, duo);
    placement();
    cancelAnimationFrame(thumbs);
    thumbs = requestAnimationFrame(renderThumbs);
}
// Every template as it would be, with the title, the month and the colours of now.
const small = document.createElement('canvas');
small.width = 480;
small.height = 270;
let thumbs;
for (const [id, { name }] of Object.entries(templates)) {
    const button = document.createElement('button');
    const picture = document.createElement('canvas');
    picture.width = 480;
    picture.height = 270;
    picture.setAttribute('aria-hidden', 'true');
    button.dataset.value = id;
    button.append(picture, name);
    button.onclick = () => {
        template = id;
        try { localStorage.setItem('hbtrk:studio-template', id); } catch {}
        render();
    };
    $('templates').append(button);
}
function renderThumbs() {
    c = small.getContext('2d');
    for (const button of $('templates').children) {
        const id = button.dataset.value;
        button.setAttribute('aria-pressed', String(id === template));
        v = button.firstChild.getContext('2d');
        paint(id, duo, small.width);
        preview(id, duo);
    }
    c = layerPen;
    v = screenPen;
}
function placement() {
    const { screen, camera, focus } = templates[template];
    const place = ([x, y, w, h]) =>
        tr('{size}, position {at}')
            .replace('{size}', '\u2066' + w + ' × ' + h + '\u2069')
            .replace('{at}', '\u2066(' + x + ', ' + y + ')\u2069');
    const { side } = cropOf(camera);
    const advice = focus ? tr('garde le visage à gauche')
        : side ? tr('pour une source 1920 × 1080, retire {crop} px de chaque côté avant de la redimensionner').replace('{crop}', side) : '';
    const rows = [
        ['HBTRK + caméra', [['Présentation', place(screen)], ['Caméra', place(camera) + (advice ? ' ; ' + advice : '')]]],
        ['Pleine caméra', [['Caméra', place([0, 0, W, H])]]],
    ];
    $('places').replaceChildren(...rows.flatMap(([scene, sources]) => {
        const name = document.createElement('dt');
        name.textContent = tr(scene);
        return [name, ...sources.map(([source, text]) => {
            const line = document.createElement('dd');
            line.textContent = tr(source) + ' : ' + text + '.';
            return line;
        })];
    }));
}
function paint(id, duo, size) {
    const n = +$('month').value,
        year = $('year').value || new Date().getFullYear(),
        month = months[n - 1],
        season = +$('season').value,
        title = $('titleInput').value.trim() || tr('Le récap'),
        episode = (season ? tr('Saison') + ' ' + season + '  ·  ' : '') + tr('Épisode') + ' ' + n;
    c.setTransform(size / W, 0, 0, size / W, 0, 0);
    c.direction = lang === 'ar' ? 'rtl' : 'ltr';
    c.clearRect(0, 0, W, H);
    // The same light as the presentation it frames.
    const light = () => {
        const glow = c.createLinearGradient(0, 0, 1150, 620);
        glow.addColorStop(0, accent + '17');
        glow.addColorStop(1, accent + '00');
        c.fillStyle = glow;
        c.fillRect(0, 0, W, H);
    };
    if (id !== 'frame') {
        drawTemplate(id, duo, { c, box, txt, brand, width, cut, light, colors: { white, muted, dark, edge, accent, onAccent } },
            { n, title, month, year: String(year), episode, months, rtl: lang === 'ar' });
    } else if (!duo) {
        // Lower third, inside the safe margins and as wide as its text.
        const line = month + ' ' + year + '  ·  ' + episode;
        const inner = Math.min(900, Math.max(width(title, 38, 750), width(line, 23, 500)));
        const w = inner + 138,
            x = lang === 'ar' ? W - 72 - w : 72,
            y = H - 72 - 120;
        c.shadowColor = '#00000047';
        c.shadowBlur = 36;
        c.shadowOffsetY = 10;
        // The plate carries the year: its lower edge fills up month after month.
        c.save();
        c.beginPath();
        c.roundRect(x, y, w, 120, 24);
        c.fillStyle = dark;
        c.fill();
        c.shadowColor = 'transparent';
        c.clip();
        c.fillStyle = edge;
        c.fillRect(x, y + 116, w, 4);
        c.fillStyle = accent;
        const filled = (w * n) / 12;
        c.fillRect(lang === 'ar' ? x + w - filled : x, y + 116, filled, 4);
        c.restore();
        c.shadowColor = 'transparent';
        c.shadowBlur = c.shadowOffsetY = 0;
        brand(x + 32, y + 58, 44);
        txt(title, x + 102, y + 42, 38, 780, white, inner, 'left', -0.6);
        txt(line, x + 102, y + 81, 23, 500, muted, inner);
    } else {
        c.fillStyle = dark;
        c.fillRect(0, 0, W, H);
        light();
        brand(42, 63, 40);
        txt(title, 100, 64, 38, 800, white, 1000, 'left', -0.6);
        txt(episode, 1880, 64, 25, 500, muted, 600, 'right');
        cut(40, 126, 1472, 828);
        cut(1536, 126, 344, 612);
        box(1536, 762, 344, 192, 20, panel);
        const right = lang === 'ar',
            edgeX = right ? 1852 : 1564,
            side = right ? 'right' : 'left';
        const size = Math.min(54, (54 * 288) / width(month, 54, 750));
        txt(month, edgeX, 838, size, 750, white, 288, side, -1);
        txt(String(year), edgeX, 892, 28, 500, accent, 288, side);
        timeline(n, 1004);
    }
}
function preview(id, duo) {
    const { screen, camera, focus = 0.5 } = templates[id];
    v.setTransform(v.canvas.width / W, 0, 0, v.canvas.width / W, 0, 0);
    v.direction = lang === 'ar' ? 'rtl' : 'ltr';
    v.fillStyle = '#252a34';
    v.fillRect(0, 0, W, H);
    function demo([x, y, w, h], title, focus = 0.5) {
        const middle = x + w * focus, body = Math.min(h * 0.36, w * 0.62);
        v.save();
        v.beginPath();
        v.rect(x, y, w, h);
        v.clip();
        let bg = v.createLinearGradient(x, y, x + w, y + h);
        bg.addColorStop(0, '#425166');
        bg.addColorStop(1, '#1b2432');
        v.fillStyle = bg;
        v.fillRect(x, y, w, h);
        v.fillStyle = '#ffffff25';
        v.beginPath();
        v.arc(middle, y + h * 0.39, body * 0.4, 0, 2 * Math.PI);
        v.fill();
        v.beginPath();
        v.arc(middle, y + h, body, Math.PI, 0);
        v.fill();
        v.fillStyle = '#f0f3fa';
        v.font = '700 ' + (duo ? 24 : 36) + 'px ' + family;
        v.textAlign = 'center';
        if (h > 300) v.fillText(tr(title), middle, y + h * 0.81);
        v.restore();
    }
    if (duo) {
        demo(camera, 'Caméra', focus);
        // The report was drawn for one place and keeps its proportions in the others.
        v.save();
        v.translate(screen[0], screen[1]);
        v.scale(screen[2] / 1472, screen[2] / 1472);
        v.translate(-40, -126);
        v.fillStyle = dark;
        v.fillRect(40, 126, 1472, 828);
        const label = (s, x, y, sz, col) => {
            v.fillStyle = col;
            v.font = '720 ' + sz + 'px ' + family;
            v.textAlign = 'left';
            v.fillText(
                /^\d/.test(s) ? '\u2066' + s + '\u2069' : tr(s),
                x,
                y,
                1060,
            );
        };
        label('HBTRK    /    ' + months[$('month').value - 1] + ' ' + $('year').value, 111, 196, 22, muted);
        label('Synthèse', 111, 268, 66, white);
        label('Habitudes réalisées', 111, 348, 21, muted);
        label('78%', 105, 472, 134, accent);
        const data = [
            ['Jours complets', '11 / 22'],
            ['Tâches terminées', '5 / 19'],
            ['Objectifs réussis', '2 / 3'],
        ];
        data.forEach(([a, b], i) => {
            v.fillStyle = edge;
            v.fillRect(111, 540 + i * 116, 330, 1);
            label(a, 111, 578 + i * 116, 21, muted);
            label(b, 111, 626 + i * 116, 40, white);
        });
        v.fillStyle = panel;
        v.beginPath();
        v.roundRect(490, 320, 950, 548, 26);
        v.fill();
        label('Habitudes par jour', 526, 372, 23, white);
        const count = new Date(+$('year').value, +$('month').value, 0).getDate();
        for (let i = 0; i < count; i++) {
            const h = [150, 134, 168, 0, 180, 90, 90, 140, 102, 0, 159, 118, 167, 134, 155, 130, 114][i % 17] * 2.1;
            v.fillStyle = h ? accent : negative;
            v.beginPath();
            v.roundRect(526 + i * (878 / count), 824 - h, 660 / count, h + 7, 5);
            v.fill();
        }
        v.restore();
    } else demo([0, 0, W, H], 'Caméra');
    v.drawImage(c.canvas, 0, 0, W, H);
}
function choose(mode) {
    duo = mode;
    render();
}
$('solo').onclick = () => choose(false);
$('duo').onclick = () => choose(true);
for (const [id, name] of [['month','Mois'],['language','Langue'],['font','Police'],['resolution','Résolution']]) {
    $(id).classList.add('goal-select');
    pickers.push(() => stylePicker($(id), tr(name)));
}
$('font').parentElement.classList.add('font-choice');
$('resolution').addEventListener('change', () => {
    try { localStorage.setItem('hbtrk:studio-size', $('resolution').value); } catch {}
});
const controls = Array.from(document.querySelectorAll('input,select'));
function formState() {
    return JSON.stringify(controls.map((el) => (el.type === 'checkbox' ? el.checked : el.value)));
}
function refresh() {
    if (formState() !== lastForm) render();
}
for (const event of ['input', 'change']) document.addEventListener(event, refresh);
window.addEventListener('pageshow', render);
window.addEventListener('focus', render);
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
});
async function save() {
    refresh();
    await face;
    render();
    let a = document.createElement('a');
    a.href = layer.toDataURL();
    a.download = (duo ? '02-HBTRK' : '01-Camera') + '-' + $('year').value + '-' + pad($('month').value) + (layer.width === W ? '' : '-' + layer.height + 'p') + '.png';
    a.click();
}
$('save').onclick = save;
$('saveAll').onclick = async () => {
    const current = duo;
    for (const scene of [true, false]) {
        choose(scene);
        await save();
        // Browsers drop a second download started in the same instant.
        await new Promise((resolve) => setTimeout(resolve, 350));
    }
    choose(current);
};
render();
