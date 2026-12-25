import { icon } from './icons.mjs';
import { enter, reduced } from './motion.mjs';
import { afterClose, dismissOutside, openPopup } from './dialog.mjs';
import { modeSymbols, modeLabels } from './mode-wheel.mjs';
import { preferenceKey } from './preferences.mjs';

const seenKey='hbtrk:welcome';

export function firstVisit(){
    try { return !localStorage.getItem(seenKey) && !localStorage.getItem(preferenceKey); }
    catch { return false; }
}

const el = (tag,className,...children)=>{
    const node = document.createElement(tag);
    if(className) node.className = className;
    node.append(...children);
    return node;
};
const about = {
    badging:'Tes heures et ta paye estimée',schedule:'Tes créneaux de la semaine',
    habits:'Tes routines et leurs séries',tasks:'Ta liste, jour par jour',notes:'Tes idées et tes réflexions'
};

// Small pictures of the real gestures, drawn with the app's own shapes. They are
// decoration: the sentence next to them says the same thing.
function demo(name,...parts){
    const stage = el('div','demo demo-'+name,...parts);
    stage.setAttribute('aria-hidden','true');
    return stage;
}
function navigation(t,modes,phone){
    if(phone){
        const reel = el('div','demo-reel',...modes.map(mode=>el('b','',t(modeLabels[mode]))));
        reel.style.setProperty('--count',modes.length);
        // One label per swipe of the finger, then back to the first.
        const stop = index=>'translateX('+(document.dir === 'rtl' ? 1 : -1)*100*index/modes.length+'%)';
        if(!reduced.matches) reel.animate(modes.flatMap((_,index)=>[
            {transform:stop(index),offset:index/modes.length,easing:'linear'},
            {transform:stop(index),offset:(index+.3)/modes.length,easing:'cubic-bezier(.4,0,.2,1)'},
            {transform:stop((index+1)%modes.length),offset:(index+.62)/modes.length}
        ]).concat({transform:stop(0),offset:1}),{duration:1700*modes.length,iterations:Infinity});
        return demo('wheel',el('div','demo-pill',reel),el('i','demo-finger'));
    }
    const rail = el('div','demo-rail',...modes.map(mode=>el('span','',icon(modeSymbols[mode]),t(modeLabels[mode]))));
    rail.style.setProperty('--count',modes.length);
    return demo('side',rail,el('div','demo-page',el('i'),el('i'),el('i'),el('i')));
}
function gestures(t){
    return demo('row',el('div','demo-under',icon('flag')),el('div','demo-task',icon('check'),el('b','',t('Une tâche'))),el('i','demo-finger'));
}

// Typed on the left, tidied on the right.
function writing(t){
    const lines = [['.',t('Courses')],['-',t('Pain')],['-',t('Café')]];
    return demo('write',
        el('div','demo-typed',...lines.map(([mark,name])=>el('span','',el('kbd','',mark),name))),icon('next'),
        el('div','demo-tidy',...lines.map(([mark,name])=>el('span',mark==='.' ? 'is-title' : '',name))));
}
function habit(t){
    return demo('habit',el('div','demo-goal',icon('star'),el('b','',t('Lecture')),el('bdi','',el('i','','6'),el('i','','7'))),
        el('div','demo-days',...Array.from({length:7},()=>el('span','',icon('check')))));
}
function recap(){
    return demo('recap',el('b','','82%'),el('div','demo-bars',...[45,70,55,90,62,100,78,88,50,96].map(height=>{
        const bar = el('i');
        bar.style.height = height+'%';
        return bar;
    })));
}
// What one would not find alone, in one line each.
const tips = (t,...list)=>el('ul','demo-steps is-tips',...list.filter(Boolean).map(([symbol,line])=>el('li','',icon(symbol),el('span','',t(line)))));

export function showWelcome({preferences,t,apply,replay=false}){
    const dialog = document.getElementById('welcome');
    const phone = !document.documentElement.classList.contains('desktop-layout');
    const selected = new Set(replay ? preferences.modes : []);
    const modes = ()=>preferences.modeOrder.filter(mode=>selected.has(mode));
    const has = (...list)=>list.some(mode=>selected.has(mode));

    const title = el('h2');
    title.id = 'welcomeTitle';
    title.tabIndex = -1;
    const text = el('p','welcome-text');
    const stage = el('div','welcome-stage');
    const dots = el('div','welcome-dots');
    const back = el('button','app-button app-button--ghost');
    const next = el('button','app-button app-button--primary');
    const close = el('button','close-button');
    back.type = next.type = close.type = 'button';
    back.id = 'skipWelcome';
    next.id = 'nextWelcome';
    close.setAttribute('aria-label',t('Fermer'));
    let index = 0;

    function list(name,buttons){
        const group = el('div','welcome-modes '+name,...buttons);
        group.setAttribute('role','group');
        group.setAttribute('aria-labelledby','welcomeTitle');
        for(const button of buttons) button.type = 'button';
        return group;
    }
    const choices = ()=>list('',preferences.modeOrder.map(mode=>{
        const button = el('button','',icon(modeSymbols[mode]),el('span','',el('strong','',t(modeLabels[mode])),el('small','',t(about[mode]))),icon('check'));
        button.dataset.mode = mode;
        button.setAttribute('aria-pressed',String(selected.has(mode)));
        button.onclick = ()=>{
            if(selected.has(mode)) selected.delete(mode);
            else selected.add(mode);
            button.setAttribute('aria-pressed',String(selected.has(mode)));
            next.disabled = !selected.size;
            drawDots();
        };
        return button;
    }));
    // Coming back later: straight to the chapter one is looking for.
    const contents = ()=>list('is-contents',steps().slice(1).map(({symbol,title},i)=>{
        const button = el('button','',icon(symbol),el('span','',el('strong','',t(title))),icon('next'));
        button.onclick = ()=>show(i+1,1);
        return button;
    }));
    const page = (picture,...lines)=>()=>el('div','welcome-gestures',picture(),tips(t,...lines));
    // Only what matters for the chosen modes.
    const steps = ()=>[
        replay ? {title:'Que veux-tu revoir ?',body:contents} :
            {title:'Bienvenue sur HBTRK',text:'Que veux-tu suivre ? Tu pourras changer d’avis dans les options.',body:choices},
        {symbol:'move',title:selected.size > 1 ? 'Passe d’un mode à l’autre' : 'Trouve ton chemin',
            text:selected.size < 2 ? '' : phone ? 'Glisse sur la molette du bas, ou touche-la pour voir la liste.' : 'Tous tes modes sont à gauche, avec les bilans et le calendrier.',
            body:page(()=>navigation(t,modes(),phone),
                has('tasks','habits') && ['calendar','Le logo HBTRK passe du jour au calendrier'],
                ['next',phone ? 'Glisse la date pour voyager, touche-la pour revenir à aujourd’hui' : 'Tourne la molette sur la date pour voyager, clique pour revenir à aujourd’hui'])},
        has('tasks','notes','habits') && {symbol:'check',title:'Tout se fait d’un geste',
            body:()=>el('div','welcome-gestures',gestures(t),el('div','',el('ol','demo-steps',...(phone ?
                [has('tasks') ? 'Touche pour cocher, encore une fois pour « non fait »' : 'Touche pour cocher','Maintiens pour sélectionner ou déplacer','Glisse pour marquer ou supprimer'] :
                [has('tasks') ? 'Clique pour cocher, encore une fois pour « non fait »' : 'Clique pour cocher','Maintiens pour sélectionner, Maj + clic pour plusieurs','Glisse pour marquer ou supprimer']).map(line=>el('li','',t(line)))),
                tips(t,['tip',phone ? 'Une erreur ? La flèche retour annule la dernière action' : 'Une erreur ? Ctrl + Z annule la dernière action'])))},
        has('tasks','notes') && {symbol:'edit',title:'Écris comme ça vient',text:'Une ligne par élément. Un point fait un titre, un tiret range en dessous.',
            body:page(()=>writing(t),
                ['chevron','La flèche d’un titre replie ce qu’il contient'],
                has('tasks') && ['duplicate','Sélectionne des tâches pour les copier à demain'],
                has('notes') && ['notes','Trois carnets : le mois, permanent et temporaire'])},
        has('habits') && {symbol:'rhythm',title:'Fais tenir tes habitudes',text:'Chaque jour, certains jours ou une date du mois : seuls les jours prévus comptent.',
            body:page(()=>habit(t),
                ['star','Une étoile en fait un objectif du mois'],
                ['trophy','Trois mois réussis de suite : elle rejoint tes réussites'])},
        has('schedule') && {symbol:'calendar',title:'Dessine ta semaine',text:'Maintiens puis glisse pour créer un créneau, ou un bord pour changer ses horaires.',
            body:page(()=>demo('week',...Array.from({length:4},()=>el('span')),el('b','',t('Lecture')),el('i','demo-finger')),
                ['duplicate','Jusqu’à trois plannings, pour chaque rythme de vie'],
                has('badging') && ['clock','Tes services s’y affichent tout seuls'],
                ['prayer','Les heures de prière s’ajoutent depuis le menu'])},
        has('badging') && {symbol:'clock',title:'Suis tes heures et ta paye',text:'Ajoute un emploi, puis touche un jour pour saisir tes horaires. Le total se calcule tout seul.',
            body:page(()=>demo('pay',el('div','demo-card',el('small','',t('Salaire estimé')),el('div','demo-sum',el('b','','312 €'),el('b','','416 €'),el('b','','520 €'))),
                ...['09:00 – 17:00','10:00 – 18:00','09:00 – 17:00'].map(hours=>el('span','',el('bdi','',hours),el('bdi','','8 h 00')))),
                ['eyeOff','L’œil cache les montants quand tu n’es pas seul'],
                ['share','Partage ton relevé, ou seulement tes horaires'])},
        {symbol:'chart',title:'Chaque mois a son bilan',text:phone ? 'Dans le calendrier, touche le nom d’un mois ou d’une année.' : 'Bilan du mois et bilan de l’année t’attendent à gauche.',
            body:page(recap,
                ['screen','Présentation : ton bilan en plein écran, page par page'],
                ['trend','En décembre, l’année entière suit le mois'],
                ['summit','Tes grands projets vont dans Objectifs de l’année'])},
        {symbol:'edit',title:'À ton image',text:'Le menu réunit les options, les couleurs et les objectifs.',
            body:page(()=>demo('theme',el('div','demo-window',el('i'),el('i'),el('i')),el('div','demo-swatches',...Array.from({length:5},()=>el('span')))),
                has('tasks','habits') && ['star','La pastille près du + colore ta journée'],
                ['download','Installe HBTRK : il s’ouvre même hors ligne'],
                ['copy','Exporte une sauvegarde depuis les options'])}
    ].filter(Boolean);

    function drawDots(){
        dots.replaceChildren(...steps().map((_,i)=>{
            const dot = el('i');
            if(i === index) dot.className = 'is-current';
            return dot;
        }));
    }
    function show(step,direction = 0){
        const list = steps();
        index = step;
        const page = list[index], last = index === list.length-1;
        title.textContent = t(page.title);
        text.textContent = page.text ? t(page.text) : '';
        text.hidden = !page.text;
        stage.replaceChildren(page.body());
        stage.dataset.step = index ? 'demo' : 'choices';
        back.textContent = t(index ? 'Retour' : replay ? 'Fermer' : 'Passer');
        next.textContent = t(last ? 'C’est parti' : !index && replay ? 'Tout revoir' : 'Continuer');
        next.disabled = !selected.size;
        drawDots();
        dots.setAttribute('aria-label',(index+1)+' / '+list.length);
        if(!direction) return;
        for(const node of [title,text,stage]) enter(node,direction);
        title.focus({preventScroll:true});
        dialog.scrollTop = 0;
    }
    next.onclick = ()=>{
        if(!index && !replay) apply(modes());
        if(index === steps().length-1) dialog.close();
        else show(index+1,1);
    };
    // Leaving the first page keeps what was ticked, by the cross as by the button.
    const quit = ()=>{
        if(!index && !replay && selected.size) apply(modes());
        dialog.close();
    };
    back.onclick = ()=>index ? show(index-1,-1) : quit();
    close.onclick = quit;
    dots.setAttribute('role','img');
    const logo = document.querySelector('#appTitle .brand-wordmark').cloneNode(true);
    dialog.replaceChildren(el('header','',logo,close),title,text,stage,el('footer','',back,dots,next));
    dismissOutside(dialog);
    dialog.onclose = ()=>{
        try { localStorage.setItem(seenKey,'1'); } catch {}
        // The pictures are endless animations: none may go on behind a closed window.
        afterClose(()=>{ if(!dialog.open) stage.replaceChildren(); });
    };
    show(0);
    openPopup(dialog);
    title.focus({preventScroll:true});
}
