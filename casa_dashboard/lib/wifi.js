'use strict';
// Deco-wifipunten uit de Homey-app "TP-Link Deco". Ze worden vanzelf herkend en staan dus niet in huis.json.
const PLACE = { living_room: 'Woonkamer', livingroom: 'Woonkamer', office: 'Kantoor', study: 'Kantoor', garden: 'Tuin', garage: 'Garage', bedroom: 'Slaapkamer', master_bedroom: 'Slaapkamer', kids_room: 'Kinderkamer', kitchen: 'Keuken', dining_room: 'Eetkamer', bathroom: 'Badkamer', attic: 'Zolder', basement: 'Kelder', hallway: 'Gang', entry: 'Inkom', outdoor: 'Buiten' };
const SIGNAL = { weak: 'Zwak', good: 'Goed', strong: 'Sterk' };
const isDeco = d => String(d?.driverId || '').includes('net.tornbloms.deco');
function label(name) { // "M4R - living_room" wordt Woonkamer, een eigen naam blijft staan
  const [, model, nick] = /^(.*?) - (.+)$/.exec(name) || [, '', name], t = nick.trim(), s = PLACE[t.toLowerCase().replace(/[\s-]+/g, '_')] || t.replace(/_/g, ' ');
  return { name: s.charAt(0).toUpperCase() + s.slice(1), model: model.trim() };
}
const mbit = kb => typeof kb === 'number' ? Math.round(kb * 8 / 100) / 10 : null; // KB/s naar Mbit/s
function wifi(devices, val) {
  return devices.filter(isDeco).map(d => {
    const v = c => val(d.id, c), via = String(v('backhaul_connection') || ''), sig = c => SIGNAL[String(v(c)).toLowerCase()] || '';
    const main = String(v('device_role')).toLowerCase() === 'master', up = d.available !== false && v('alarm_group_state') !== true;
    return { id: d.id, ...label(d.name), main, up, clients: up ? v('connected_clients') : null, down: up ? mbit(v('measure_down_kilo_bytes_per_second')) : null, upload: up ? mbit(v('measure_up_kilo_bytes_per_second')) : null,
      link: main ? 'hoofdpunt' : /wired/i.test(via) ? 'met kabel' : /wifi/i.test(via) ? 'via wifi' : '', s2: main ? '' : sig('signal_strength_2g'), s5: main ? '' : sig('signal_strength_5g'),
      names: up ? String(d.settings?.clients || '').split(', ').map(s => s.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b, 'nl')) : [] };
  }).sort((a, b) => b.main - a.main || a.name.localeCompare(b.name, 'nl'));
}
module.exports = { wifi, isDeco, label };
