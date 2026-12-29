import test from 'node:test';
import assert from 'node:assert/strict';
import { readTime, writeTime } from '../src/task-time.mjs';

const at = (hours,minutes=0)=>hours*60+minutes;
const span = text=>{ const time = readTime(text); return time && [time.start,time.end,time.single]; };

test('hours and ranges are read however they are written',()=>{
    for(const [text,start,end] of [
        ['travail 14h00 - 21h20',at(14),at(21,20)],['Boulangerie : 12h30 - 20h00',at(12,30),at(20)],['14h-18h Montage',at(14),at(18)],
        ['Montage de 9h à 17h30',at(9),at(17,30)],['Cours 9-17h',at(9),at(17)],['Cours de 9 à 17h',at(9),at(17)],['Nuit 22h - 6h',at(22),at(6)],
        ['Work 9:00–17:30',at(9),at(17,30)],['Call 2:30 - 4pm',at(14,30),at(16)],['Shift 9am to 5pm',at(9),at(17)],['Service 18h - 24h',at(18),0],
        ['RDV 9h, travail 14h - 18h',at(14),at(18)],['عمل 14:00 إلى 18:00',at(14),at(18)],['Sieste de 2h à 4h',at(2),at(4)]
    ]) assert.deepEqual(span(text),[start,end,false],text);
    for(const [text,start] of [['Dentiste 14h',at(14)],['Dentiste à 9h30',at(9,30)],['Réveil à 5h',at(5)],['14h: coiffeur',at(14)],['Avion 05h40',at(5,40)],
        ['Lunch 1pm',at(13)],['Train (18:42)',at(18,42)],['Appel vers 11 h 15',at(11,15)]]) assert.deepEqual(span(text),[start,(start+60)%1440,true],text);
});

test('a duration, a date, a score or a verse is not an hour',()=>{
    for(const text of ['Courir 2h','Film 1h30','2h de sport','8h de sommeil','Réviser pendant 7h','Ouvert 24h/24','Finir le 12/01','Lire 2:255','Sourate 2:25',
        '1,5h de vélo','Chapitre 3 - 14 pages','Hôtel','25h','Repas 14heures','Version 1.14h','Lire 2-3h','Acheter 6 œufs','']) assert.equal(readTime(text),null,text);
});

test('new hours keep the writing of the task, removing them keeps its words',()=>{
    for(const [text,start,end,next] of [
        ['travail 14h00 - 21h20',at(15),at(22),'travail 15h00 - 22h00'],['Montage de 9h à 17h',at(10,30),at(18),'Montage de 10h30 à 18h'],
        ['Work 09:00–17:30',at(8),at(16),'Work 08:00–16:00'],['Dentiste 14h, Paris',at(15),at(16),'Dentiste 15h, Paris'],
        ['Dentiste 14h, Paris',at(15),at(16,30),'Dentiste 15h - 16h30, Paris'],['Call 2 - 4pm',at(9),at(13,30),'Call 9 am - 1:30 pm'],['Travail 14h - 18h',at(14),at(18),'Travail 14h - 18h']
    ]){
        assert.equal(writeTime(text,{start,end}),next);
        // What was written is read back as it was asked.
        assert.deepEqual(span(next).slice(0,2),[start,end],next);
    }
    for(const [text,rest] of [['travail 14h00 - 21h20','travail'],['Boulangerie : 12h30 - 20h00','Boulangerie'],['Montage de 9h à 17h','Montage'],['Dentiste à 9h30','Dentiste'],
        ['14h - Coiffeur','Coiffeur'],['Train (18:42)','Train'],['Dentiste 14h, Paris','Dentiste, Paris'],['RDV (Paris, 14h)','RDV (Paris)'],['Cours 14h avec Léa','Cours avec Léa'],
        ['Cours 14h\nSalle 3','Cours\nSalle 3'],['14h - 15h',''],['Sans heure','Sans heure']]) assert.equal(writeTime(text,null),rest,text);
});
