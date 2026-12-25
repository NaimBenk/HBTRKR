import { icon } from './icons.mjs';
import { enter, reduced } from './motion.mjs';
import { dismissOutside, openPopup } from './dialog.mjs';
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

    function choices(){
        const group = el('div','welcome-modes');
        group.setAttribute('role','group');
        group.setAttribute('aria-labelledby','welcomeTitle');
        group.append(...preferences.modeOrder.map(mode=>{
            const button = el('button','',icon(modeSymbols[mode]),el('span','',el('strong','',t(modeLabels[mode])),el('small','',t(about[mode]))),icon('check'));
            button.type = 'button';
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
        return group;
    }
    // Only what matters for the chosen modes.
    const steps = ()=>[
        {title:'Bienvenue sur HBTRK',text:'Que veux-tu suivre ? Tu pourras changer d’avis dans les options.',body:choices},
        selected.size > 1 && {title:'Passe d’un mode à l’autre',
            text:phone ? 'Glisse sur la molette du bas, ou touche-la pour voir la liste.' : 'Tous tes modes sont à gauche, avec les bilans et le calendrier.',
            body:()=>navigation(t,modes(),phone)},
        has('tasks','notes','habits') && {title:'Tout se fait d’un geste',
            text:'',body:()=>el('div','welcome-gestures',gestures(t),el('ol','demo-steps',...(phone ?
                ['Touche pour cocher','Maintiens pour sélectionner ou déplacer','Glisse pour marquer ou supprimer'] :
                ['Clique pour cocher','Maintiens pour sélectionner, Maj + clic pour plusieurs','Glisse pour marquer ou supprimer']).map(line=>el('li','',t(line)))))},
        has('schedule') && {title:'Dessine ta semaine',text:'Maintiens puis glisse pour créer un créneau. Glisse un bord pour changer ses horaires.',
            body:()=>demo('week',...Array.from({length:4},()=>el('span')),el('b','',t('Lecture')),el('i','demo-finger'))},
        has('badging') && {title:'Suis tes heures et ta paye',text:'Ajoute un emploi, puis touche un jour pour saisir tes horaires. Le total se calcule tout seul.',
            body:()=>demo('pay',el('div','demo-card',el('small','',t('Salaire estimé')),el('div','demo-sum',el('b','','312 €'),el('b','','416 €'),el('b','','520 €'))),
                ...['09:00 – 17:00','10:00 – 18:00','09:00 – 17:00'].map(hours=>el('span','',el('bdi','',hours),el('bdi','','8 h 00'))))},
        {title:'À ton image',text:'Le menu réunit les options, les couleurs, les objectifs et les bilans.',
            body:()=>demo('theme',el('div','demo-window',el('i'),el('i'),el('i')),el('div','demo-swatches',...Array.from({length:5},()=>el('span'))))}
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
        back.textContent = t(index ? 'Retour' : 'Passer');
        next.textContent = t(last ? 'C’est parti' : 'Continuer');
        next.disabled = !selected.size;
        drawDots();
        dots.setAttribute('aria-label',(index+1)+' / '+list.length);
        if(!direction) return;
        for(const node of [title,text,stage]) enter(node,direction);
        title.focus({preventScroll:true});
        dialog.scrollTop = 0;
    }
    next.onclick = ()=>{
        if(!index) apply(modes());
        if(index === steps().length-1) dialog.close();
        else show(index+1,1);
    };
    back.onclick = ()=>{
        if(index) return show(index-1,-1);
        if(selected.size) apply(modes());
        dialog.close();
    };
    close.onclick = ()=>dialog.close();
    dots.setAttribute('role','img');
    const logo = document.querySelector('#appTitle .brand-wordmark').cloneNode(true);
    dialog.replaceChildren(el('header','',logo,close),title,text,stage,el('footer','',back,dots,next));
    dismissOutside(dialog);
    dialog.onclose = ()=>{
        try { localStorage.setItem(seenKey,'1'); } catch {}
    };
    show(0);
    openPopup(dialog);
    title.focus({preventScroll:true});
}
