// Données d'exemple pour découvrir l'appli (fictives, effaçables depuis « Plus »).
// Les « photos » sont des dessins simples générés dans le téléphone.

import { repo, uid } from './repo.js';
import { processImage } from './photo.js';

const MACHINES = [
  { key: 'tour', name: 'Tour parallèle', brand: 'Atelier', model: 'TP 500', location: 'Atelier, au fond' },
  { key: 'comp', name: 'Compresseur 100 L', model: 'C100', location: 'Local technique' },
  { key: 'perceuse', name: 'Perceuse à colonne', model: 'PC 32', location: 'Établi 2' },
  { key: 'scie', name: 'Scie à ruban', model: 'SR 350', location: 'Atelier bois' },
  { key: 'pompe', name: 'Pompe de relevage', location: 'Sous-sol' },
];

const SUPPLIERS = [
  { key: 'roul', name: 'Roulements & Transmission', phone: '01 23 45 67 89', email: 'commandes@example.com', website: 'https://example.com', customerNo: 'C-20418', notes: 'Franco de port dès 150 €.' },
  { key: 'elec', name: 'Comptoir Électrique', phone: '01 98 76 54 32', email: 'pro@example.org', website: 'https://example.org' },
  { key: 'quinc', name: 'Quincaillerie du centre', phone: '01 11 22 33 44' },
];

// [nom, type, réfs, casier (1 à 10, réparti sur les étagères):qté, seuil, machines, couleur, matière, dims, fournisseur, réf fournisseur, prix, dessin]
const PARTS = [
  ['Roulement de broche', 'Roulement', '6204-2RS\nSKF 6204', [[3, 4]], 2, ['tour'], 'metal', 'metal', 'Ø47 x Ø20 x 14', 'roul', 'RT-6204-2RS', 6.9, 'bearing'],
  ['Roulement de poulie', 'Roulement', '6205 ZZ', [[3, 1]], 2, ['comp'], 'metal', 'metal', 'Ø52 x Ø25 x 15', 'roul', 'RT-6205-ZZ', 7.5, 'bearing'],
  ['Roulement de volant', 'Roulement', '6203-2RS', [[3, 0]], 1, ['scie'], 'metal', 'metal', 'Ø40 x Ø17 x 12', 'roul', 'RT-6203', 5.4, 'bearing'],
  ['Courroie moteur', 'Courroie', 'A42\n13 x 1070 Li', [[1, 2]], 1, ['comp'], 'noir', 'caoutchouc', '13 x 1070', 'roul', 'TR-A42', 11.2, 'belt'],
  ['Courroie de broche', 'Courroie', 'SPZ 912', [[1, 1], [6, 1]], 1, ['tour'], 'noir', 'caoutchouc', '10 x 912', 'roul', 'TR-SPZ912', 9.8, 'belt'],
  ['Lame de scie 2950', 'Lame', '2950 x 13 x 0,65 – 6 dents', [[10, 2]], 1, ['scie'], 'metal', 'metal', '2950 x 13 x 0.65', 'quinc', '', 24, 'blade'],
  ['Fusible 6,3 A temporisé', 'Fusible', 'T6.3AL250V\n5x20', [[2, 7]], 3, ['comp', 'perceuse'], 'transparent', 'verre', '5 x 20', 'elec', 'FU-5X20-T63', 0.6, 'fuse'],
  ['Fusible 10 A', 'Fusible', '10x38 gG 10A', [[2, 2]], 1, ['tour'], 'blanc', 'ceramique', '10 x 38', 'elec', 'FU-1038-10', 1.9, 'fuse'],
  ['Relais 24 V', 'Relais', 'RXM2AB2BD\n24VDC 2RT', [[2, 1]], 0, ['tour'], 'transparent', 'electronique', '27 x 21 x 35', 'elec', 'RL-24-2RT', 14.5, 'relay'],
  ['Contacteur moteur', 'Contacteur', 'LC1D09 – bobine 230 V', [[2, 0]], 1, ['comp'], 'gris', 'plastique', '45 x 77 x 86', 'elec', 'CT-D09-230', 38, 'relay'],
  ['Pressostat', 'Capteur', 'MDR 3 – 8 bar', [[4, 1]], 0, ['comp'], 'gris', 'plastique', '', 'elec', '', 42, 'relay'],
  ['Clapet anti-retour 3/8"', 'Raccord / tuyau', '3/8 BSP', [[4, 2]], 1, ['comp'], 'laiton', 'metal', 'Ø3/8 – 17', 'quinc', '', 8.5, 'valve'],
  ['Joint torique de vanne', 'Joint', 'OR 22 x 3', [[5, 12]], 5, ['pompe', 'comp'], 'noir', 'caoutchouc', 'Ø22 x 3', 'quinc', '', 0.3, 'oring'],
  ['Joint de carter', 'Joint', 'Inscription moulée 4471', [[5, 1]], 0, ['pompe'], 'rouge', 'caoutchouc', '120 x 80', 'quinc', '', 6, 'oring'],
  ['Flotteur de pompe', 'Interrupteur', 'Flotteur 10 m câble', [[7, 1]], 0, ['pompe'], 'bleu', 'plastique', '', 'elec', '', 19, 'switch'],
  ['Interrupteur marche/arrêt', 'Interrupteur', 'KJD17 – 16A 250V', [[7, 3]], 1, ['perceuse', 'scie'], 'rouge', 'plastique', '30 x 22', 'elec', 'IN-KJD17', 4.2, 'switch'],
  ['Ressort de rappel', 'Ressort', 'Fil 1,2 – L 45', [[8, 6]], 2, ['perceuse'], 'metal', 'metal', 'Ø12 x 45', 'quinc', '', 0.9, 'spring'],
  ['Engrenage de boîte', 'Engrenage', 'Z32 m1,5 – inscription 32-15', [[9, 1]], 0, ['tour'], 'metal', 'metal', 'Ø51 x 12', '', '', null, 'gear'],
  ['Filtre à air', 'Filtre', 'FA-100', [[6, 0]], 1, ['comp'], 'blanc', 'tissu', 'Ø95 x 40', 'quinc', 'FA100', 7.9, 'filter'],
  ['Charbons moteur', 'Moteur', '6 x 10 x 16 – paire', [[8, 2]], 1, ['perceuse'], 'noir', 'mixte', '6 x 10 x 16', 'elec', 'CH-61016', 6.5, 'brush'],
  ['Vis de bridage M8', 'Visserie', 'M8 x 30 – 8.8', [[9, 20]], 10, ['tour', 'perceuse'], 'metal', 'metal', '8 x 30', 'quinc', '', 0.15, 'screw'],
];

const COLORS = {
  metal: '#a9b0b6', noir: '#232527', blanc: '#f1f1ee', gris: '#7f868c', rouge: '#c3342b',
  bleu: '#2061a8', laiton: '#c49a2c', transparent: '#d9e4ea',
};

function drawPart(kind, color) {
  const c = document.createElement('canvas');
  c.width = 480;
  c.height = 480;
  const g = c.getContext('2d');
  g.fillStyle = '#eceeea';
  g.fillRect(0, 0, 480, 480);
  g.strokeStyle = '#d7dbd7';
  g.lineWidth = 1;
  for (let i = 0; i <= 480; i += 32) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 480); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(480, i); g.stroke();
  }
  const fill = COLORS[color] || '#888';
  const dark = 'rgba(0,0,0,0.35)';
  g.fillStyle = fill;
  g.strokeStyle = dark;
  g.lineWidth = 4;
  const circle = (r, f) => { g.beginPath(); g.arc(240, 240, r, 0, Math.PI * 2); if (f) { g.fillStyle = f; g.fill(); } g.stroke(); };
  switch (kind) {
    case 'bearing':
      circle(150, fill); circle(112, '#7d858b'); circle(96, fill); circle(58, '#eceeea');
      break;
    case 'oring':
      g.lineWidth = 34; g.strokeStyle = fill; circle(120); g.lineWidth = 4; g.strokeStyle = dark; circle(137); circle(103);
      break;
    case 'belt':
      g.lineWidth = 30; g.strokeStyle = fill; g.beginPath(); g.ellipse(240, 240, 180, 90, 0.3, 0, Math.PI * 2); g.stroke();
      break;
    case 'fuse':
      g.fillStyle = fill; g.fillRect(130, 200, 220, 80); g.strokeRect(130, 200, 220, 80);
      g.fillStyle = '#b8bec3'; g.fillRect(100, 192, 50, 96); g.fillRect(330, 192, 50, 96);
      g.strokeRect(100, 192, 50, 96); g.strokeRect(330, 192, 50, 96);
      break;
    case 'relay':
      g.fillStyle = fill; g.fillRect(150, 120, 180, 230); g.strokeRect(150, 120, 180, 230);
      g.fillStyle = '#c9a227'; for (let i = 0; i < 4; i++) g.fillRect(170 + i * 40, 350, 12, 40);
      break;
    case 'switch':
      g.fillStyle = fill; g.beginPath(); g.roundRect(150, 160, 180, 160, 20); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(170, 180, 140, 50);
      break;
    case 'spring':
      g.strokeStyle = fill; g.lineWidth = 10; g.beginPath();
      for (let i = 0; i <= 12; i++) g.lineTo(150 + i * 15, i % 2 ? 180 : 300);
      g.stroke();
      break;
    case 'gear':
      g.beginPath();
      for (let i = 0; i < 64; i++) { const a = (i / 64) * Math.PI * 2; const r = i % 4 < 2 ? 160 : 135; g.lineTo(240 + Math.cos(a) * r, 240 + Math.sin(a) * r); }
      g.closePath(); g.fillStyle = fill; g.fill(); g.stroke(); circle(36, '#eceeea');
      break;
    case 'filter':
      circle(150, fill);
      g.strokeStyle = 'rgba(0,0,0,0.2)'; for (let r = 60; r < 150; r += 14) circle(r);
      g.strokeStyle = dark; circle(48, '#5b6268');
      break;
    case 'valve':
      g.fillStyle = fill; g.beginPath(); g.moveTo(140, 200); g.lineTo(340, 200); g.lineTo(360, 240); g.lineTo(340, 280); g.lineTo(140, 280); g.lineTo(120, 240); g.closePath(); g.fill(); g.stroke();
      g.fillRect(200, 150, 80, 50); g.strokeRect(200, 150, 80, 50);
      break;
    case 'blade':
      g.lineWidth = 22; g.strokeStyle = fill; circle(160); g.lineWidth = 3; g.strokeStyle = dark;
      for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2; g.beginPath(); g.moveTo(240 + Math.cos(a) * 171, 240 + Math.sin(a) * 171); g.lineTo(240 + Math.cos(a + 0.05) * 180, 240 + Math.sin(a + 0.05) * 180); g.stroke(); }
      break;
    case 'brush':
      g.fillStyle = fill; g.fillRect(150, 190, 70, 110); g.fillRect(260, 190, 70, 110); g.strokeRect(150, 190, 70, 110); g.strokeRect(260, 190, 70, 110);
      g.strokeStyle = '#b87333'; g.lineWidth = 4; g.beginPath(); g.moveTo(185, 190); g.lineTo(185, 120); g.moveTo(295, 190); g.lineTo(295, 120); g.stroke();
      break;
    case 'screw':
      g.fillStyle = fill; g.fillRect(150, 215, 220, 50); g.strokeRect(150, 215, 220, 50);
      g.fillRect(100, 185, 55, 110); g.strokeRect(100, 185, 55, 110);
      g.strokeStyle = dark; for (let x = 170; x < 370; x += 14) { g.beginPath(); g.moveTo(x, 215); g.lineTo(x + 8, 265); g.stroke(); }
      break;
    default:
      circle(120, fill);
  }
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
}

export async function loadDemo() {
  const machineIds = {};
  for (const m of MACHINES) {
    const { key, ...rest } = m;
    machineIds[key] = (await repo.saveMachine(rest)).id;
  }
  const supplierIds = {};
  for (const s of SUPPLIERS) {
    const { key, ...rest } = s;
    supplierIds[key] = (await repo.saveSupplier(rest)).id;
  }
  // Les exemples se répartissent sur les casiers existants, quelle que soit la forme des étagères.
  const all = repo.casiers();
  const casierFor = (n) => all[Math.floor(((n - 1) * all.length) / 10) % all.length];
  await repo.saveCasier({ id: casierFor(1).id, label: 'Courroies' });
  await repo.saveCasier({ id: casierFor(2).id, label: 'Électricité' });
  await repo.saveCasier({ id: casierFor(3).id, label: 'Roulements' });
  await repo.saveCasier({ id: casierFor(5).id, label: 'Joints' });

  const drawn = new Map();
  for (const [name, category, refs, locs, minQty, machines, color, material, dims, sup, supRef, price, kind] of PARTS) {
    const key = `${kind}:${color}`;
    if (!drawn.has(key)) {
      const blob = await drawPart(kind, color);
      const { full, thumb } = await processImage(blob);
      drawn.set(key, { full, thumb });
    }
    const photoId = await repo.addPhoto(drawn.get(key));
    await repo.savePart({
      id: uid(),
      name,
      category,
      refs,
      description: '',
      notes: '',
      attrs: { color, material, dims },
      locations: locs.map(([n, qty]) => ({ casierId: casierFor(n).id, qty, spot: '' })),
      minQty,
      machineIds: machines.map((k) => machineIds[k]),
      sources: sup ? [{ supplierId: supplierIds[sup], supplierRef: supRef, price, url: '', leadTime: sup === 'roul' ? '48 h' : '' }] : [],
      photoIds: [photoId],
      reorder: name === 'Contacteur moteur'
        ? { state: 'ordered', qty: 1, supplierId: supplierIds.elec, at: new Date(Date.now() - 3 * 86400000).toISOString(), note: 'Cde n° 5512' }
        : null,
    });
  }
  // Quelques mouvements pour peupler l'historique.
  const p = repo.parts().find((x) => x.name === 'Joint torique de vanne');
  await repo.move(p.id, p.locations[0].casierId, -2, { kind: 'sortie', machineId: machineIds.pompe, note: 'Fuite sur la vanne' });
  const f = repo.parts().find((x) => x.name.startsWith('Fusible 6,3'));
  await repo.move(f.id, f.locations[0].casierId, -1, { kind: 'sortie', machineId: machineIds.comp, note: 'Disjonction au démarrage' });
}
