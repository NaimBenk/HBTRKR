const paths = {
    studio:'M4 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM16 10l6-4v12l-6-4Z',
    eye:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    eyeOff:'M3 3l18 18M9.8 5.2Q11 5 12 5c6.5 0 10 7 10 7s-.9 1.8-2.7 3.6M6.1 6.9A18 18 0 0 0 2 12s3.5 7 10 7c2.3 0 4.2-.8 5.9-1.9M10 10a3 3 0 0 0 4 4',
    all:'M9 3H5a2 2 0 0 0-2 2v4m12-6h4a2 2 0 0 1 2 2v4M9 21H5a2 2 0 0 1-2-2v-4m12 6h4a2 2 0 0 0 2-2v-4M8 12l3 3 5-6',
    trend:'M4 4v14a2 2 0 0 0 2 2h14M8 15l4-5 3.5 3L20 7',
    target:'M12 3v3m0 12v3M3 12h3m12 0h3M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z',
    prayer:'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5ZM17 4v4m-2-2h4',
    trophy:'M7 3h10v7a5 5 0 0 1-10 0ZM7 5H3v2a5 5 0 0 0 4 5m10-7h4v2a5 5 0 0 1-4 5m-5 3v5m-4 1h8',
    summit:'M3 20 10 8l4 6 2.5-4L22 20ZM10 8V3l4 1.5L10 6',
    menu:'M4 6h16M4 12h16M4 18h16',
    sidebar:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM9 4v16',
    expand:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
    collapseSchedule:'M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5',
    printer:'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11.5h1',
    share:'M12 16V3m-4 4 4-4 4 4M6 10H4v11h16V10h-2',
    clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
    pin:'m14 3 7 7-2 2-1.6-.4-4.1 4.1.4 2.4-1.5 1.5-7.8-7.8 1.5-1.5 2.4.4 4.1-4.1L12 5zM8.3 15.7 3 21',
    chevron:'m6 9 6 6 6-6',
    calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM8 3v4m8-4v4M3 10h18m-13 5h2m4 0h2',
    off:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM6 6l12 12',
    check:'m5 12 4.5 4.5L19 7',
    cross:'M6 6l12 12M18 6 6 18',
    star:'m12 2.5 2.9 6 6.6.95-4.75 4.65 1.12 6.55L12 17.56l-5.87 3.09 1.12-6.55L2.5 9.45l6.6-.95Z',
    move:'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
    duplicate:'M6 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1M10 9h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h1m1 6h4m-2-2v4',
    flag:'M5 21V4m0 1c5-5 9 4 15-1v10c-6 5-10-4-15 1',
    outdent:'M3 5h18M3 19h18M13 10h8m-8 4h8M9 12H3m3-3-3 3 3 3',
    indent:'M3 5h18M3 19h18M13 10h8m-8 4h8M3 12h6m-3-3 3 3-3 3',
    next:'m9 6 6 6-6 6',
    palette:'M12 3a9 9 0 1 0 0 18c1.7 0 2.1-1.1 1.6-2.3-.6-1.5.3-2.7 1.9-2.7H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10ZM7.5 12.5h.1M9.5 8h.1M14.5 7.5h.1',
    briefcase:'M5 8h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2ZM9 8V5h6v3M3 13h18',
    day:'M8 4h8a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 16 20H8a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 8 4ZM6.5 9h11',
    week:'M4.5 4h15A1.5 1.5 0 0 1 21 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-13A1.5 1.5 0 0 1 4.5 4ZM3 9h18M9 9v11m6-11v11',
    notes:'M6 3h12a2 2 0 0 1 2 2v10l-6 6H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm8 18v-4a2 2 0 0 1 2-2h4M8 8h8M8 12h5',
    add:'M12 5v14M5 12h14', edit:'m14.5 5.5 4 4M4 16l12.5-12.5a2.83 2.83 0 0 1 4 4L8 20l-5 1Z',
    up:'M12 20V4m-7 7 7-7 7 7', down:'M12 4v16m-7-7 7 7 7-7',
    merge:'M5 4v3c0 4 7 3 7 8v6M19 4v3c0 4-7 3-7 8m-4 2 4 4 4-4',
    copy:'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2Z',
    trash:'M3 6h18m-12 0V3h6v3m-10 0 1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7',
    chart:'M4 20V10m8 10V4m8 16v-7',
    screen:'M3 4h18v12H3zM12 16v5m-4 0h8', download:'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
    tip:'M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9H9Zm1 4h4',
    rhythm:'M2 12h5l3-9 4 18 3-9h5', list:'M4 6h.1M4 12h.1M4 18h.1M9 6h11M9 12h11M9 18h11'
};
export function icon(name){
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    svg.classList.add('line-icon');
    const path = document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d',paths[name]);
    svg.append(path);
    return svg;
}
