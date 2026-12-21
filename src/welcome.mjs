import { icon } from './icons.mjs';
import { dismissOutside } from './dialog.mjs';
import { modeSymbols, modeLabels } from './mode-wheel.mjs';
import { preferenceKey } from './preferences.mjs';

const seenKey='hbtrk:welcome';

export function firstVisit(){
    try { return !localStorage.getItem(seenKey) && !localStorage.getItem(preferenceKey); }
    catch { return false; }
}

export function showWelcome({preferences,t,apply,replay=false}){
    const dialog=document.getElementById('welcome');
    const title=document.getElementById('welcomeTitle');
    const choices=document.getElementById('welcomeChoices');
    const group=choices.querySelector('.welcome-modes');
    const tips=document.getElementById('welcomeTips');
    const skip=document.getElementById('skipWelcome');
    const next=document.getElementById('nextWelcome');
    const selected=new Set(replay ? preferences.modes : []);
    const modes=()=>preferences.modeOrder.filter(mode=>selected.has(mode));

    function choice(mode){
        const button=document.createElement('button');
        button.type='button';
        button.dataset.mode=mode;
        button.setAttribute('aria-pressed',String(selected.has(mode)));
        button.append(icon(modeSymbols[mode]),t(modeLabels[mode]),icon('check'));
        button.onclick=()=>{
            if(selected.has(mode)) selected.delete(mode);
            else selected.add(mode);
            button.setAttribute('aria-pressed',String(selected.has(mode)));
            next.disabled=!selected.size;
        };
        return button;
    }
    function tip(symbol,label){
        const line=document.createElement('p');
        line.append(icon(symbol),t(label));
        tips.append(line);
    }
    function guide(){
        tips.replaceChildren();
        if(selected.size>1) tip('swipe','Glisse sur la molette pour changer de mode.');
        if(selected.has('schedule')) tip('calendar','Maintiens puis glisse pour créer ou déplacer un créneau. Glisse un bord pour ajuster ses horaires.');
        if(selected.has('badging')) tip('clock','Ajoute un emploi, puis touche un jour pour saisir tes horaires.');
        if(['tasks','notes','habits'].some(mode=>selected.has(mode))) tip('list','Maintiens un élément pour le sélectionner. Glisse dessus pour agir.');
        tip('menu','Dans le menu, ouvre Options pour régler les gestes et l’ordre des modes.');
        choices.hidden=skip.hidden=true;
        tips.hidden=false;
        title.textContent=t('Quelques repères');
        next.textContent=t('C’est parti');
        next.onclick=()=>dialog.close();
        title.focus();
        dialog.scrollTop=0;
    }
    title.textContent=t('Que veux-tu faire avec HBTRK ?');
    choices.hidden=skip.hidden=false;
    tips.hidden=true;
    group.replaceChildren(...preferences.modeOrder.map(choice));
    next.disabled=!selected.size;
    next.textContent=t('Continuer');
    next.onclick=()=>{
        apply(modes());
        guide();
    };
    skip.onclick=()=>{
        if(selected.size) apply(modes());
        dialog.close();
    };
    dialog.querySelector('.close-button').onclick=()=>dialog.close();
    dismissOutside(dialog);
    dialog.onclose=()=>{
        try { localStorage.setItem(seenKey,'1'); } catch {}
    };
    dialog.showModal();
    title.focus();
}
