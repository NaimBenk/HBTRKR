// The looks of the show. Each one places the two sources of OBS, then draws around them:
// `duo` is the scene with the report, `solo` the camera alone. Sizes are those of a 1920 × 1080 scene.
const W = 1920, H = 1080;

// [x, y, width, height, corner]
export const templates = {
    frame: { name: 'Cadre', screen: [40, 126, 1472, 828, 20], camera: [1536, 126, 344, 612, 20] },
    duo: { name: 'Duo', screen: [40, 40, 1248, 702, 24], camera: [1312, 40, 568, 1000, 24] },
    full: { name: 'Plein cadre', screen: [320, 0, 1600, 900, 0], camera: [0, 360, 320, 540, 0] },
    float: { name: 'Flottant', screen: [508, 150, 1360, 765, 22], camera: [0, 0, W, H, 0], focus: 0.14 },
    agenda: { name: 'Agenda', screen: [360, 40, 1520, 855, 20], camera: [48, 40, 272, 272, 136] },
};

// What a source of 1920 × 1080 loses on each side to fill its place without being stretched.
export function cropOf([, , w, h]) {
    const wide = w * H >= h * W;
    return wide ? { side: 0, top: Math.round((H - (W * h) / w) / 2) } : { side: Math.round((W - (H * w) / h) / 2), top: 0 };
}

export function drawTemplate(id, duo, pen, info) {
    const { c, box, txt, brand, width, cut, light, colors } = pen;
    const { white, muted, dark, edge, accent, onAccent } = colors;
    const { n, title, month, year, episode, months, rtl } = info;
    const { screen, camera } = templates[id];
    const fit = (str, size, weight, max) => Math.min(size, (size * max) / width(str, size, weight));
    // Text that starts where the reading starts, in a box.
    const put = (str, x, w, y, size, weight, color, spacing = 0) =>
        txt(str, rtl ? x + w : x, y, fit(str, size, weight, w), weight, color, w, rtl ? 'right' : 'left', spacing);
    const end = (str, x, w, y, size, weight, color) =>
        txt(str, rtl ? x : x + w, y, fit(str, size, weight, w), weight, color, w, rtl ? 'left' : 'right');
    const heading = (x, w, y, size) => {
        const mark = size * 1.05, gap = mark + size * 0.36;
        brand(rtl ? x + w - mark : x, y - size * 0.03, mark);
        put(title, rtl ? x : x + gap, w - gap, y, size, 800, white, -0.6);
    };
    // The show on one side, the episode on the other.
    const bar = (x, w, y, size, str, small, color) => {
        const first = w * 0.62, rest = w - first - 24;
        heading(rtl ? x + w - first : x, first, y, size);
        end(str, rtl ? x : x + w - rest, rest, y, small, 600, color);
    };
    // The month in full, the year beside it.
    const date = (x, w, y, size) => {
        const gap = size * 0.24, small = size * 0.5;
        const type = Math.min(size, (size * (w - gap)) / (width(month, size, 800) + width(year, small, 500)));
        const long = width(month, type, 800);
        txt(month, rtl ? x + w : x, y, type, 800, white, w, rtl ? 'right' : 'left', -type * 0.02);
        txt(year, rtl ? x + w - long - gap : x + long + gap, y + type * 0.17, type * 0.5, 500, accent, w, rtl ? 'right' : 'left');
    };
    // Twelve strokes, one per month: those behind, the one on screen, those ahead.
    const strokes = (x, w, y, h) => {
        const gap = 8, cell = (w - gap * 11) / 12;
        for (let i = 0; i < 12; i++) {
            c.globalAlpha = i + 1 < n ? 0.42 : 1;
            box((rtl ? x + w - cell - i * (cell + gap) : x + i * (cell + gap)), y, cell, h, h / 2, i + 1 > n ? edge : accent);
            c.globalAlpha = 1;
        }
    };
    const list = (x, w, y, h) => {
        const row = h / 12;
        months.forEach((name, i) => {
            const active = i + 1 === n, middle = y + row * (i + 0.5);
            if (active) box(x, middle - row * 0.46, w, row * 0.92, row * 0.46, accent);
            c.globalAlpha = active || i + 1 < n ? 1 : 0.45;
            put(name, x + 24, w - 48, middle + 1, 25, active ? 800 : 600, active ? onAccent : i + 1 < n ? white : muted);
            c.globalAlpha = 1;
        });
    };
    // Words over the camera stay readable on any picture.
    const shade = (from, to, alpha = 'e6', x0 = 0, x1 = 0) => {
        const veil = c.createLinearGradient(x0, from, x1, to);
        veil.addColorStop(0, dark + '00');
        veil.addColorStop(1, dark + alpha);
        c.fillStyle = veil;
        c.fillRect(0, Math.min(from, to), W, Math.abs(to - from));
    };
    const lifted = (draw) => {
        c.save();
        c.shadowColor = '#00000059';
        c.shadowBlur = 40;
        c.shadowOffsetY = 12;
        draw();
        c.restore();
    };
    const behind = () => {
        c.fillStyle = dark;
        c.fillRect(0, 0, W, H);
        light();
    };

    if (id === 'duo') {
        if (duo) {
            behind();
            cut(...screen);
            cut(...camera);
            bar(40, 1248, 812, 34, episode, 26, muted);
            date(40, 1248, 921, 128);
            strokes(40, 1248, 1026, 14);
        } else {
            shade(560, H);
            bar(72, 1776, 838, 36, episode, 28, white);
            date(72, 1776, 936, 116);
            strokes(72, 1776, 1022, 12);
        }
    } else if (id === 'full') {
        const number = String(n).padStart(2, '0');
        if (duo) {
            behind();
            cut(...screen);
            cut(...camera);
            brand(rtl ? 236 : 36, 62, 48);
            put(number, 36, 248, 190, 168, 850, accent, -4);
            put(month, 36, 248, 304, 42, 750, white, -0.5);
            box(0, 898, W, 4, 0, edge);
            box(rtl ? W - (W * n) / 12 : 0, 898, (W * n) / 12, 4, 0, accent);
            put(title, rtl ? 784 : 36, 1100, 994, 68, 850, white, -1.4);
            end(episode + '  ·  ' + year, rtl ? 36 : 1180, 704, 994, 30, 600, muted);
        } else {
            lifted(() => box(0, 960, W, 120, 0, dark));
            box(rtl ? W - 176 : 0, 960, 176, 120, 0, accent);
            txt(number, rtl ? W - 88 : 88, 1023, 72, 850, onAccent, 160, 'center', -1);
            box(0, 956, W, 4, 0, edge);
            box(rtl ? W - (W * n) / 12 : 0, 956, (W * n) / 12, 4, 0, accent);
            put(title, rtl ? 700 : 216, 1004, 1023, 50, 850, white, -1);
            end(month + ' ' + year + '  ·  ' + episode, rtl ? 40 : 1240, 640, 1023, 28, 600, muted);
        }
    } else if (id === 'float') {
        if (duo) {
            shade(620, H, 'e6');
            shade(260, 0, 'a6');
            // The shadow of the card falls on the camera, never on the report.
            // Its rim hides the square corners of the capture, which has no background around it.
            const [x, y, w, h, corner] = screen;
            lifted(() => box(x - 12, y - 12, w + 24, h + 24, corner + 12, dark));
            cut(...screen);
            bar(56, 1824, 80, 40, episode, 28, white);
            put(month, 56, 424, 934, 84, 850, white, -1.6);
            put(year, 56, 424, 1006, 40, 600, accent);
            strokes(508, 1360, 980, 12);
        } else {
            const line = month + ' ' + year, small = 28;
            const parts = [width(title, 34, 800), width(line, small, 600), width(episode, small, 600)];
            const inner = 44 + 14 + parts[0] + 48 + parts[1] + 48 + parts[2];
            const scale = Math.min(1, 1640 / inner), w = inner * scale + 80, x = (W - w) / 2, y = 934;
            lifted(() => box(x, y, w, 88, 44, dark));
            c.save();
            c.translate(x + 40, y + 45);
            c.scale(scale, scale);
            const at = (from, long) => (rtl ? inner - from - long : from), side = rtl ? 'right' : 'left';
            const word = (str, from, long, size, weight, color) => txt(str, at(from, long) + (rtl ? long : 0), 0, size, weight, color, long + 4, side);
            brand(at(0, 40), -1, 40);
            word(title, 58, parts[0], 34, 800, white);
            box(at(58 + parts[0] + 22, 4), -2, 4, 4, 2, muted);
            word(line, 106 + parts[0], parts[1], small, 600, accent);
            box(at(106 + parts[0] + parts[1] + 22, 4), -2, 4, 4, 2, muted);
            word(episode, 154 + parts[0] + parts[1], parts[2], small, 600, muted);
            c.restore();
        }
    } else if (id === 'agenda') {
        if (duo) {
            behind();
            cut(...screen);
            cut(...camera);
            c.beginPath();
            c.arc(184, 176, 141, 0, 2 * Math.PI);
            c.strokeStyle = accent;
            c.lineWidth = 5;
            c.stroke();
            list(48, 272, 344, 696);
            bar(360, 1520, 972, 50, episode + '  ·  ' + year, 30, muted);
        } else {
            lifted(() => box(56, 172, 288, 736, 36, dark));
            list(72, 256, 190, 700);
            const w = Math.min(1100, Math.max(width(title, 42, 800) + 66, width(episode + '  ·  ' + year, 26, 600))) + 72;
            lifted(() => box(56, 932, w, 108, 36, dark));
            heading(92, w - 72, 970, 40);
            put(episode + '  ·  ' + year, 92, w - 72, 1012, 24, 600, muted);
        }
    }
}
