// France, calendrier national hors particularités régionales.
const fixed = {
    '01-01':'Jour de l’an','05-01':'Fête du Travail','05-08':'Victoire 1945',
    '07-14':'Fête nationale','08-15':'Assomption','11-01':'Toussaint',
    '11-11':'Armistice','12-25':'Noël'
};
const movable = new Map();

function easterHolidays(year){
    // Gregorian computus (Meeus/Jones/Butcher). Use UTC for offsets across DST.
    const a = year % 19, b = Math.floor(year/100), c = year % 100;
    const f = Math.floor((b+8)/25);
    const h = (19*a+b-Math.floor(b/4)-Math.floor((b-f+1)/3)+15)%30;
    const l = (32+2*(b%4)+2*Math.floor(c/4)-h-c%4)%7;
    const n = h+l-7*Math.floor((a+11*h+22*l)/451)+114;
    const date = offset => new Date(Date.UTC(year,Math.floor(n/31)-1,n%31+1+offset)).toISOString().slice(0,10);
    return {[date(1)]:'Lundi de Pâques',[date(39)]:'Ascension',[date(50)]:'Lundi de Pentecôte'};
}

export function holidayName(key){
    const year = Number(key.slice(0,4));
    if(!movable.has(year)) movable.set(year,easterHolidays(year));
    return fixed[key.slice(5)] || movable.get(year)[key];
}
